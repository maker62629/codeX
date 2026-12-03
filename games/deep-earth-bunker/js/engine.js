/* ========================================================================
   engine.js — state, simulation, purchasing and persistence.
   Knows nothing about the DOM. Emits events the UI subscribes to.
   ===================================================================== */

const ENGINE = (() => {
  'use strict';

  const C = CONTENT;
  const SAVE_KEY = 'deepEarthBunker.save.v1';
  const SAVE_VERSION = 1;
  const BASE_OFFLINE = { rate: 0.5, cap: 4 * 3600 };

  const byId = list => list.reduce((m, x) => (m[x.id] = x, m), {});
  const P = byId(C.PRODUCERS);
  const A = byId(C.ACTIONS);
  const U = byId(C.UPGRADES.concat(C.RESEARCH));
  const CONVERTERS = C.PRODUCERS.filter(p => p.use);

  /* ---------------------------------------------------------------- */
  /* Event bus                                                        */
  /* ---------------------------------------------------------------- */

  const handlers = {};
  function on(ev, fn) { (handlers[ev] || (handlers[ev] = [])).push(fn); }
  function emit(ev, payload) { (handlers[ev] || []).forEach(fn => fn(payload)); }

  /* ---------------------------------------------------------------- */
  /* State                                                            */
  /* ---------------------------------------------------------------- */

  let s = null;                 // live state
  let m = null;                 // derived multipliers
  let rates = {};               // gross per-second production, non-converter
  let uses = {};                // per-second consumption at full operation
  let convOut = {};             // converter output at full operation
  let ratio = {};               // last tick's throughput ratio per converter
  let depthRate = 0;
  let structureDirty = true;

  function freshState(modeId) {
    return {
      v: SAVE_VERSION,
      mode: MODE_BY_ID[modeId] ? modeId : 'standard',
      power: 0, powerT: 0, powerNext: 0, market: 1, marketT: 0,
      res: {}, earned: {}, prod: {}, upg: {}, flags: {},
      depth: 0,
      stage: 1,
      action: 'vent',
      tab: 'maintenance',
      docs: C.START_DOCS.slice(),
      milestones: {},
      seenTabs: { maintenance: true, system: true },
      seen: {},            // entries already announced
      fresh: {},           // entries unlocked but not yet acted on
      off: {},             // recipe buildings the player has switched off
      directive: 0,        // index into CONTENT.DIRECTIVES
      depthMark: 0,        // index into CONTENT.DEPTH_MARKS
      introDone: false,    // opening tutorial dismissed
      /* `time` counts everything the facility has run, banked offline hours
         included. `active` counts only time you were actually here, which
         is what the shift timer shows. */
      stats: { clicks: 0, time: 0, active: 0, started: Date.now(), purchases: 0 },
      lastSeen: Date.now()
    };
  }

  /* ---------------------------------------------------------------- */
  /* Game modes                                                       */
  /* ---------------------------------------------------------------- */

  const MODE_BY_ID = {};
  C.MODES.forEach(m => { MODE_BY_ID[m.id] = m; });
  const STANDARD = MODE_BY_ID.standard;

  function mode() { return (s && MODE_BY_ID[s.mode]) || STANDARD; }

  /** Resource targets scale with the mode; depth targets never do. */
  function goal(n) { return n * (mode().goalScale || 1); }

  /** A machine's price list, after the mode's cost scaling. */
  function scaledCost(cost) {
    const k = mode().costScale || 1;
    if (k === 1) return cost;
    const out = {};
    for (const r in cost) out[r] = cost[r] * k;
    return out;
  }

  /** An upgrade's price: research scales separately, and the two
      section-unlock purchases scale separately again. */
  function upgradeCost(u) {
    if (!u) return {};
    const md = mode();
    let k = 1;
    if (u.kind === 'research') k = md.fragCostScale || 1;
    else k = (md.costScale || 1) * (u.milestone ? (md.finalScale || 1) : 1);
    if (k === 1) return u.cost;
    const out = {};
    for (const r in u.cost) out[r] = u.cost[r] * k;
    return out;
  }

  function pressesLeft() {
    const cap = mode().pressCap;
    if (!cap) return Infinity;
    return Math.max(0, cap - (s.stats.clicks || 0));
  }

  const state = () => s;
  const mult = () => m;
  const flag = id => !!(s.flags[id] || (m && m.flags[id]));

  function res(id) { return s.res[id] || 0; }
  function earned(id) { return s.earned[id] || 0; }
  function count(id) { return s.prod[id] || 0; }
  function owned(id) { return !!s.upg[id]; }

  /* ---------------------------------------------------------------- */
  /* Requirements                                                     */
  /* ---------------------------------------------------------------- */

  function meets(req) {
    if (!req) return true;
    if (req.stage != null && s.stage < req.stage) return false;
    if (req.depth != null && s.depth < req.depth) return false;
    if (req.flag && !flag(req.flag)) return false;
    if (req.upgrade && !owned(req.upgrade)) return false;
    if (req.producer) for (const k in req.producer) if (count(k) < req.producer[k]) return false;
    if (req.res) for (const k in req.res) if (earned(k) < req.res[k]) return false;
    return true;
  }

  /** A producer, upgrade or research node is visible once the section it
      belongs to is open and its own requirement is met. */
  function visible(entry) {
    const tab = C.TABS.find(t => t.id === entry.tab);
    if (tab && tab.stage && s.stage < tab.stage) return false;
    return meets(entry.req);
  }

  /** The manual action belonging to a tab, if that tab has one yet. */
  function actionForTab(tabId) {
    return C.ACTIONS.find(a => a.tab === tabId && s.stage >= a.stage) || null;
  }

  /** The newest action the player has access to. */
  function latestAction() {
    const list = C.ACTIONS.filter(a => s.stage >= a.stage);
    return list[list.length - 1] || C.ACTIONS[0];
  }

  function resourceVisible(r) {
    return r.always || earned(r.id) > 0 || (rates[r.id] || 0) > 0;
  }

  /* ---------------------------------------------------------------- */
  /* Multipliers                                                      */
  /* ---------------------------------------------------------------- */

  function recompute() {
    const n = {
      all: 1, res: {}, prod: {}, tag: {}, eff: {}, click: {}, clickAll: 1,
      depth: 1, autoRate: 1, flags: {},
      offRate: BASE_OFFLINE.rate, offCap: BASE_OFFLINE.cap
    };

    const apply = (mods, times) => {
      for (const mod of mods) {
        const f = times == null ? (mod.f || 1) : Math.pow(mod.f || 1, times);
        switch (mod.t) {
          case 'all': n.all *= f; break;
          case 'res': n.res[mod.id] = (n.res[mod.id] || 1) * f; break;
          case 'prod': n.prod[mod.id] = (n.prod[mod.id] || 1) * f; break;
          case 'tag': n.tag[mod.id] = (n.tag[mod.id] || 1) * f; break;
          case 'eff': n.eff[mod.id] = (n.eff[mod.id] || 1) * f; break;
          case 'click': n.click[mod.id] = (n.click[mod.id] || 1) * f; break;
          case 'clickAll': n.clickAll *= f; break;
          case 'depth': n.depth *= f; break;
          case 'autoRate': n.autoRate *= f; break;
          case 'flag': n.flags[mod.id] = true; break;
          case 'offline': n.offRate = mod.rate; n.offCap = mod.cap; break;
        }
      }
    };

    if (mode().mods) apply(mode().mods);
    for (const id in s.upg) if (s.upg[id] && U[id] && U[id].mods) apply(U[id].mods);
    for (const p of C.PRODUCERS) {
      const c = count(p.id);
      if (c > 0 && p.perCount) apply(p.perCount, c);
    }

    m = n;
    /* Capability flags granted by upgrades are mirrored into persistent
       state so milestone tests and saves only ever read one place. */
    Object.assign(s.flags, n.flags);
    computeRates();
  }

  /** Throughput multiplier: scales what a machine takes in AND puts out. */
  function pMult(p) {
    let f = m.prod[p.id] || 1;
    if (p.tags) for (const t of p.tags) f *= (m.tag[t] || 1);
    return f;
  }

  /** Efficiency multiplier: scales only what comes out, so a recipe yields
      more from exactly the same inputs. */
  function effMult(p) {
    let f = 1;
    if (p.tags) for (const t of p.tags) f *= (m.eff[t] || 1);
    return f;
  }

  function computeRates() {
    const r = {}, u = {}, co = {};

    for (const p of C.PRODUCERS) {
      const c = count(p.id);
      if (!c) continue;
      if (p.use && s.off[p.id]) continue;   // switched off: consumes nothing, makes nothing
      const f = c * pMult(p) * m.all;
      if (p.use) {
        const eff = effMult(p);
        for (const k in p.use) u[k] = (u[k] || 0) + p.use[k] * f;
        const mk = p.market ? marketFactor() : 1;
        if (p.prod) for (const k in p.prod) {
          co[p.id] = co[p.id] || {};
          co[p.id][k] = p.prod[k] * f * eff * (m.res[k] || 1) * mk;
        }
      } else if (p.prod) {
        for (const k in p.prod) r[k] = (r[k] || 0) + p.prod[k] * f * (m.res[k] || 1);
      }
    }

    /* machines that press a button for you contribute as a smooth rate */
    for (const a of C.ACTIONS) {
      const presses = pressRate(a);
      if (presses > 0) r[a.res] = (r[a.res] || 0) + clickGain(a) * presses;
    }

    /* depth */
    let d = 0;
    for (const p of C.PRODUCERS) {
      const c = count(p.id);
      if (c && p.depth) d += c * p.depth * pMult(p) * m.all;
    }
    for (const a of C.ACTIONS) {
      if (a.depth) d += clickDepth(a) * pressRate(a);
    }
    depthRate = d * m.depth;

    if (flag('legacyUplink')) {
      const creditFlow = (r.credits || 0) + Object.keys(co).reduce(
        (t, id) => t + (co[id].credits || 0), 0);
      r.flux = (r.flux || 0) + creditFlow * 0.05;
    }

    rates = r; uses = u; convOut = co;
  }

  /** Everything being made per second: ordinary machines, automated button
      presses, and any recipe output at its measured throughput. */
  function grossRate(id) {
    let v = rates[id] || 0;
    for (const p of CONVERTERS) {
      if (s.off[p.id]) continue;
      const rt = ratio[p.id] == null ? 1 : ratio[p.id];
      if (convOut[p.id] && convOut[p.id][id]) v += convOut[p.id][id] * rt;
    }
    return v;
  }

  /** Everything being consumed per second by recipes, as a positive number. */
  function drainRate(id) {
    let v = 0;
    for (const p of CONVERTERS) {
      if (s.off[p.id] || !p.use[id]) continue;
      const rt = ratio[p.id] == null ? 1 : ratio[p.id];
      v += p.use[id] * count(p.id) * pMult(p) * m.all * rt;
    }
    return v;
  }

  /** What actually lands in the bank each second. */
  function netRate(id) { return grossRate(id) - drainRate(id); }

  function fullRate(id) {
    let v = rates[id] || 0;
    for (const pid in convOut) if (convOut[pid][id]) v += convOut[pid][id];
    return v;
  }

  /* ---------------------------------------------------------------- */
  /* Manual actions                                                   */
  /* ---------------------------------------------------------------- */

  /* Machines that press a button on your behalf. Each one is worth
     `pressRate` presses a second, and research multiplies all of them. */
  const PRESSERS = C.PRODUCERS.filter(p => p.autoAction);

  function pressCount(a) {
    let n = 0;
    for (const p of PRESSERS) if (p.autoAction === a.id) n += count(p.id) * (p.pressRate || 1);
    return n;
  }

  function pressRate(a) {
    const n = pressCount(a);
    return n > 0 ? n * m.autoRate : 0;
  }

  function clickGain(a) {
    return a.base * (m.click[a.id] || 1) * m.clickAll * (m.res[a.res] || 1) * m.all;
  }
  function clickDepth(a) {
    return (a.depth || 0) * (m.click[a.id] || 1) * m.clickAll;
  }

  function doAction(id) {
    const a = A[id];
    if (!a || s.stage < a.stage) return null;
    if (pressesLeft() <= 0) return null;        // Hands Off: out of presses
    const gains = {};
    const g = clickGain(a);
    add(a.res, g);
    gains[a.res] = g;
    if (a.depth) s.depth += clickDepth(a) * m.depth;
    if (a.manual) for (const k in a.manual) {
      add(k, a.manual[k]);
      gains[k] = (gains[k] || 0) + a.manual[k];
    }
    s.stats.clicks++;
    emit('action', { action: a, gains: gains, depth: a.depth ? clickDepth(a) * m.depth : 0 });
    checkDirectives();
    return gains;
  }

  function add(id, v) {
    if (!(v > 0)) return;
    s.res[id] = (s.res[id] || 0) + v;
    s.earned[id] = (s.earned[id] || 0) + v;
  }

  /* ---------------------------------------------------------------- */
  /* Costs and purchasing                                             */
  /* ---------------------------------------------------------------- */

  /** Total cost of buying `n` more of a producer, given what is already owned. */
  function producerCost(p, n) {
    const have = count(p.id);
    const g = p.growth + (mode().growthBoost || 0);
    const base = scaledCost(p.cost);
    const out = {};
    const factor = g === 1 ? n : Math.pow(g, have) * (Math.pow(g, n) - 1) / (g - 1);
    for (const k in base) out[k] = base[k] * factor;
    return out;
  }

  function canAfford(cost) {
    for (const k in cost) if (res(k) < cost[k] - 1e-9) return false;
    return true;
  }

  function maxAffordable(p) {
    if (!canAfford(producerCost(p, 1))) return 0;
    let lo = 1, hi = 2;
    while (hi < 1e6 && canAfford(producerCost(p, hi))) { lo = hi; hi *= 2; }
    while (lo < hi - 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (canAfford(producerCost(p, mid))) lo = mid; else hi = mid;
    }
    return lo;
  }

  function buyProducer(id, amount) {
    const p = P[id];
    if (!p || !visible(p)) return 0;
    let n = amount === 'max' ? maxAffordable(p) : amount;
    while (n > 0 && !canAfford(producerCost(p, n))) n--;
    if (n <= 0) return 0;
    const cost = producerCost(p, n);
    for (const k in cost) s.res[k] -= cost[k];
    const first = count(p.id) === 0;
    s.prod[id] = count(id) + n;
    s.stats.purchases += n;
    delete s.fresh[id];
    structureDirty = true;
    recompute();
    emit('buy', { entry: p, amount: n, first: first });
    if (first) emit('log', { text: p.name + ' online. ' + describeOutput(p) + '.', kind: 'ok' });
    checkMilestones();
    return n;
  }

  function buyUpgrade(id) {
    const u = U[id];
    if (!u || s.upg[id]) return false;
    const cost = upgradeCost(u);
    if (!canAfford(cost)) return false;
    for (const k in cost) s.res[k] -= cost[k];
    s.upg[id] = true;
    s.stats.purchases++;
    delete s.fresh[id];
    structureDirty = true;
    recompute();
    if (u.doc) unlockDoc(u.doc);
    emit('buy', { entry: u, amount: 1, upgrade: true });
    emit('log', {
      text: (u.milestone ? u.name : 'Installed: ' + u.name) + '.',
      kind: u.milestone ? 'story' : 'ok'
    });
    checkMilestones();
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* Switching recipe buildings on and off                            */
  /* ---------------------------------------------------------------- */

  function isOff(id) { return !!s.off[id]; }

  /** Only buildings that consume a resource can be switched off; the rest
      cost nothing to run, so a switch would be noise. */
  function canToggle(p) { return !!(p && p.use); }

  function toggleProducer(id) {
    const p = P[id];
    if (!canToggle(p)) return false;
    if (s.off[id]) delete s.off[id]; else s.off[id] = true;
    /* the throttle ratio is measured during tick; set it now so the card
       and the resource bar read correctly before the next one runs */
    ratio[id] = s.off[id] ? 0 : 1;
    recompute();
    emit('toggle', { entry: p, off: !!s.off[id] });
    return true;
  }

  function describeOutput(p) {
    const bits = [];
    if (p.prod) for (const k in p.prod) bits.push('+' + FMT.n(p.prod[k] * pMult(p) * m.all) + ' ' + abbr(k) + '/s');
    if (p.depth) bits.push('+' + FMT.n(p.depth * pMult(p) * m.all * m.depth) + ' m/s');
    if (p.perCount) bits.push('compounding multiplier');
    return bits.join(', ') || 'running';
  }

  function abbr(id) {
    const r = C.RESOURCES.find(x => x.id === id);
    return r ? r.abbr : id;
  }

  /* ---------------------------------------------------------------- */
  /* Simulation                                                       */
  /* ---------------------------------------------------------------- */

  /** `live` marks a tick you were present for, as opposed to offline
      catch-up, which the shift timer must not count. */
  function tick(dt, live) {
    if (live) s.stats.active += dt;

    /* Hard Contract: the power cuts out periodically and nothing runs.
       Time still passes, and stocks still spoil. */
    const out = updatePower(dt);
    if (out) { decayStocks(dt); s.depth += 0; s.stats.time += dt; return; }

    for (const k in rates) add(k, rates[k] * dt);

    for (const p of CONVERTERS) {
      const c = count(p.id);
      if (!c) { ratio[p.id] = 1; continue; }
      if (s.off[p.id]) { ratio[p.id] = 0; continue; }
      const f = c * pMult(p) * m.all;
      let rt = 1;
      for (const k in p.use) {
        const need = p.use[k] * f * dt;
        if (need > 0) rt = Math.min(rt, (s.res[k] || 0) / need);
      }
      rt = Math.max(0, Math.min(1, rt));
      if (rt > 0) {
        for (const k in p.use) s.res[k] = Math.max(0, (s.res[k] || 0) - p.use[k] * f * dt * rt);
        const out = convOut[p.id] || {};
        for (const k in out) add(k, out[k] * dt * rt);
      }
      ratio[p.id] = rt;
    }

    s.depth += depthRate * dt;
    s.stats.time += dt;
    decayStocks(dt);
    updateMarket(dt);
  }

  /* ---------------------------------------------------------------- */
  /* Mode mechanics: spoilage, brownouts, a swinging market           */
  /* ---------------------------------------------------------------- */

  /** Hard Contract: everything you are holding slowly goes off. */
  function decayStocks(dt) {
    const rate = mode().decay;
    if (!rate) return;
    const keep = Math.max(0, 1 - rate * dt);
    for (const k in s.res) if (s.res[k] > 0) s.res[k] *= keep;
  }

  /** Returns true while the power is out. */
  function updatePower(dt) {
    const b = mode().brownout;
    if (!b) { s.power = 0; return false; }
    s.powerT = (s.powerT || 0) + dt;
    if (!s.powerNext) s.powerNext = b.every[0] + Math.random() * (b.every[1] - b.every[0]);

    if (s.power > 0) {                       // currently out
      s.power -= dt;
      if (s.power <= 0) {
        s.power = 0;
        s.powerT = 0;
        s.powerNext = b.every[0] + Math.random() * (b.every[1] - b.every[0]);
        emit('power', { out: false });
      }
      return s.power > 0;
    }
    if (s.powerT >= s.powerNext) {
      s.power = b.len;
      emit('power', { out: true, len: b.len });
      return true;
    }
    return false;
  }

  /** Hard Contract: the Scrap Seller's rate rides a slow wave. The rate
      table is only rebuilt when the factor has moved enough to matter. */
  function updateMarket(dt) {
    const v = mode().volatile;
    if (!v) { if (s.market !== 1) { s.market = 1; } return; }
    s.marketT = (s.marketT || 0) + dt;
    const f = 1 + Math.sin(s.marketT * 2 * Math.PI / v.period) * v.swing;
    if (Math.abs(f - (s.market == null ? 1 : s.market)) > 0.03) {
      s.market = f;
      recompute();
    }
  }

  function marketFactor() {
    return mode().volatile ? (s.market == null ? 1 : s.market) : 1;
  }

  /** Offline / background catch-up, sliced so recipes throttle realistically. */
  function simulate(seconds, slices) {
    const n = Math.max(1, Math.min(slices || 60, 240));
    const step = seconds / n;
    for (let i = 0; i < n; i++) tick(step);
  }

  /* ---------------------------------------------------------------- */
  /* Milestones                                                       */
  /* ---------------------------------------------------------------- */

  function unlockDoc(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    let any = false;
    for (const id of list) {
      if (!C.DOCS[id] || s.docs.indexOf(id) !== -1) continue;
      s.docs.push(id);
      any = true;
      emit('log', { text: 'Archive: ' + C.DOCS[id].src + ' — ' + C.DOCS[id].title + '.', kind: 'story' });
    }
    if (any) { structureDirty = true; emit('docs'); }
  }

  function checkMilestones(quiet) {
    for (const ms of C.MILESTONES) {
      if (s.milestones[ms.id]) continue;
      if (!ms.test(s)) continue;
      s.milestones[ms.id] = true;
      structureDirty = true;

      if (ms.flags) Object.assign(s.flags, ms.flags);
      if (ms.stage && ms.stage > s.stage) {
        s.stage = ms.stage;
        const tab = C.TABS.find(t => t.stage === ms.stage && !t.flag);
        if (tab) emit('newtab', tab.id);
      }
      if (ms.newTab) emit('newtab', ms.newTab);
      if (ms.doc) unlockDoc(ms.doc);
      if (!quiet) {
        if (ms.log) ms.log.forEach(l => emit('log', { text: l[0], kind: l[1] }));
        if (ms.banner) emit('banner', ms.banner);
        if (C.BRIEFINGS[ms.id]) emit('briefing', C.BRIEFINGS[ms.id]);
        if (ms.ending) emit('ending');
      }
      recompute();
      emit('milestone', ms);
    }
    checkDepthMarks(quiet);
    scanUnlocks(quiet);
    checkDirectives(quiet);
  }

  /* ---------------------------------------------------------------- */
  /* Depth landmarks                                                  */
  /* ---------------------------------------------------------------- */

  function checkDepthMarks(quiet) {
    const marks = C.DEPTH_MARKS;
    while (s.depthMark < marks.length && s.depth >= marks[s.depthMark].at) {
      const mk = marks[s.depthMark];
      s.depthMark++;
      structureDirty = true;
      if (!quiet) emit('depthmark', mk);
    }
  }

  /** Where the player is between the last landmark and the next one. */
  function depthTarget() {
    const marks = C.DEPTH_MARKS;
    const i = Math.min(s.depthMark, marks.length);
    if (i >= marks.length) return null;
    const next = marks[i];
    const from = i > 0 ? marks[i - 1].at : 0;
    const span = Math.max(1, next.at - from);
    const remaining = Math.max(0, next.at - s.depth);
    return {
      mark: next,
      from: from,
      pct: Math.max(0, Math.min(1, (s.depth - from) / span)),
      remaining: remaining,
      eta: depthRate > 0 ? remaining / depthRate : Infinity
    };
  }

  /* ---------------------------------------------------------------- */
  /* Unlock announcements and directives                              */
  /* ---------------------------------------------------------------- */

  const ALL_ENTRIES = C.PRODUCERS.concat(C.UPGRADES, C.RESEARCH);

  /** Announce anything that has just become available for the first time.
      A handful at once is explained individually; a whole section opening
      at a stage gate is summarised, because the stage briefing and the NEW
      badges on the cards already carry the detail. */
  function scanUnlocks(quiet) {
    const batch = [];
    for (const e of ALL_ENTRIES) {
      if (s.seen[e.id] || !visible(e)) continue;
      s.seen[e.id] = true;
      structureDirty = true;
      if (quiet) continue;
      s.fresh[e.id] = true;
      batch.push(e);
    }
    if (!batch.length) return;
    if (batch.length <= 3) batch.forEach(e => emit('unlock', e));
    else emit('unlockBatch', batch);
  }

  function introFor(entry) {
    return C.INTROS[entry.id] || entry.desc;
  }

  function isFresh(id) { return !!s.fresh[id]; }

  function clearFresh(tabId) {
    let changed = false;
    for (const e of ALL_ENTRIES) {
      if (!s.fresh[e.id]) continue;
      const tab = e.tab || 'anomaly';           // research lives on the anomaly tab
      if (tabId && tab !== tabId) continue;
      delete s.fresh[e.id];
      changed = true;
    }
    if (changed) structureDirty = true;
    return changed;
  }

  function directive() { return C.DIRECTIVES[s.directive] || null; }

  function directiveProgress() {
    const d = directive();
    if (!d || !d.progress) return null;
    const [cur, max, unit] = d.progress(s);
    return { cur: Math.min(cur, max), max: max, unit: unit, pct: Math.max(0, Math.min(1, cur / max)) };
  }

  function checkDirectives(quiet) {
    let d;
    while ((d = C.DIRECTIVES[s.directive]) && d.test && d.test(s)) {
      s.directive++;
      structureDirty = true;
      if (!quiet) emit('directive', { done: d, next: C.DIRECTIVES[s.directive] || null });
    }
    /* If a later goal is already satisfied, every goal before it is moot.
       Without this a player who gets ahead of the list stays stuck on a
       goal they have long since passed. */
    for (let i = C.DIRECTIVES.length - 1; i > s.directive; i--) {
      const later = C.DIRECTIVES[i];
      if (!later.test || !later.test(s)) continue;
      const skipped = C.DIRECTIVES[s.directive];
      s.directive = i + 1;
      structureDirty = true;
      if (!quiet) emit('directive', { done: skipped, next: C.DIRECTIVES[s.directive] || null });
      break;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Persistence                                                      */
  /* ---------------------------------------------------------------- */

  function serialize() {
    s.lastSeen = Date.now();
    return JSON.stringify(s);
  }

  /* Set once the save has been deliberately wiped. Without this, the
     page-unload handler writes the state straight back before the reload
     and the reset appears to do nothing. */
  let saveBlocked = false;

  function save() {
    if (saveBlocked) return false;
    try { localStorage.setItem(SAVE_KEY, serialize()); return true; }
    catch (e) { return false; }
  }

  function readSave() {
    try { return localStorage.getItem(SAVE_KEY); }
    catch (e) { return null; }
  }

  function hydrate(raw) {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') throw new Error('bad save');
    const base = freshState();
    s = Object.assign(base, data);
    /* defensive merge: a save written by an older content set must not
       lose the shapes the engine expects */
    s.res = Object.assign({}, data.res);
    s.earned = Object.assign({}, data.earned);
    s.prod = Object.assign({}, data.prod);
    s.upg = Object.assign({}, data.upg);
    s.flags = Object.assign({}, data.flags);
    s.milestones = Object.assign({}, data.milestones);
    s.seenTabs = Object.assign({ maintenance: true, system: true }, data.seenTabs);
    s.seen = Object.assign({}, data.seen);
    s.fresh = Object.assign({}, data.fresh);
    s.off = Object.assign({}, data.off);
    s.mode = MODE_BY_ID[data.mode] ? data.mode : 'standard';
    s.power = data.power || 0;
    s.powerT = data.powerT || 0;
    s.powerNext = data.powerNext || 0;
    s.market = typeof data.market === 'number' ? data.market : 1;
    s.marketT = data.marketT || 0;
    s.directive = typeof data.directive === 'number' ? data.directive : 0;
    s.depthMark = typeof data.depthMark === 'number' ? data.depthMark : 0;
    s.introDone = data.introDone !== false;
    s.stats = Object.assign(base.stats, data.stats);
    /* saves from before the shift timer existed: fall back to total time */
    if (typeof s.stats.active !== 'number') s.stats.active = s.stats.time || 0;
    s.docs = Array.isArray(data.docs) && data.docs.length ? data.docs.slice() : C.START_DOCS.slice();
    for (const k in s.res) if (!isFinite(s.res[k])) s.res[k] = 0;
    if (!isFinite(s.depth)) s.depth = 0;
    migrate();
    return true;
  }

  /** Automation used to be four one-off upgrades; it is now a machine you
      can buy more of. Anyone who already owned an upgrade keeps the
      automation as one free machine. */
  const DAEMON_TO_PRESSER = {
    u_daemon1: 'pressVent', u_daemon2: 'pressDig',
    u_daemon3: 'pressProbe', u_daemon4: 'pressTap'
  };

  function migrate() {
    for (const old in DAEMON_TO_PRESSER) {
      if (!s.upg[old]) continue;
      const pid = DAEMON_TO_PRESSER[old];
      if (!count(pid)) s.prod[pid] = 1;
      delete s.upg[old];
      delete s.seen[old];
      delete s.fresh[old];
    }
    /* flags the old upgrades set are no longer meaningful */
    ['autoVent', 'autoDig', 'autoProbe', 'autoTap'].forEach(f => delete s.flags[f]);
  }

  /** Throw the current run away and begin again, without a page reload. */
  function newGame(modeId) {
    s = freshState(modeId);
    saveBlocked = false;
    ratio = {};
    const grant = mode().startGrant;
    if (grant) for (const k in grant) { s.res[k] = grant[k]; s.earned[k] = grant[k]; }
    recompute();
    scanUnlocks(true);
    checkDirectives(true);
    save();
    emit('newgame');
    return s;
  }

  /** Is there a run worth offering to continue? */
  function hasProgress() {
    return !!(s && (s.stats.clicks > 0 || s.stats.time > 1 ||
      (s.earned.credits || 0) > 0 || s.stats.purchases > 0));
  }

  function wipe() {
    saveBlocked = true;
    try {
      localStorage.removeItem(SAVE_KEY);
      return localStorage.getItem(SAVE_KEY) === null;
    } catch (e) { return false; }
  }

  function exportSave() {
    try { return btoa(unescape(encodeURIComponent(serialize()))); }
    catch (e) { return serialize(); }
  }

  function importSave(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return 'Nothing to import.';
    let raw = trimmed;
    if (trimmed[0] !== '{') {
      try { raw = decodeURIComponent(escape(atob(trimmed))); }
      catch (e) { return 'That code is not a Deep Earth save.'; }
    }
    try {
      hydrate(raw);
      recompute();
      checkMilestones(true);
      structureDirty = true;
      save();
      return null;
    } catch (e) { return 'That code is not a Deep Earth save.'; }
  }

  /* ---------------------------------------------------------------- */
  /* Boot                                                             */
  /* ---------------------------------------------------------------- */

  function start() {
    const raw = readSave();
    let report = null;

    if (raw) {
      try {
        hydrate(raw);
        recompute();
        checkMilestones(true);
        report = catchUp();
      } catch (e) {
        s = freshState();
        recompute();
        emit('log', { text: 'Save state unreadable. A new session has been opened.', kind: 'warn' });
      }
    } else {
      s = freshState();
      recompute();
      /* the opening systems are introduced by the tutorial, not the log */
      scanUnlocks(true);
      checkDirectives(true);
      C.BOOT_LOG.forEach(l => emit('log', { text: l[0], kind: l[1] }));
    }
    recompute();
    return report;
  }

  function catchUp() {
    const elapsed = Math.max(0, (Date.now() - (s.lastSeen || Date.now())) / 1000);
    if (elapsed < 30) return null;

    const capped = Math.min(elapsed, m.offCap);
    const before = Object.assign({}, s.res);
    const depthBefore = s.depth;

    simulate(capped * m.offRate, 120);
    checkMilestones(true);

    const gains = {};
    for (const k in s.res) {
      const d = (s.res[k] || 0) - (before[k] || 0);
      if (d > 0.0001) gains[k] = d;
    }
    return {
      elapsed: elapsed,
      counted: capped,
      capped: elapsed > m.offCap,
      rate: m.offRate,
      gains: gains,
      depth: s.depth - depthBefore
    };
  }

  /* ---------------------------------------------------------------- */

  return {
    on, emit,
    start, save, wipe, newGame, hasProgress, exportSave, importSave, serialize,
    state, mult, flag, res, earned, count, owned,
    meets, visible, resourceVisible, actionForTab, latestAction, depthTarget,
    mode, modes: () => C.MODES, goal, upgradeCost, pressesLeft, marketFactor,
    powerOut: () => (s.power || 0) > 0,
    machinesOwned: () => C.PRODUCERS.reduce((t, p) => t + count(p.id), 0),
    recompute, tick, simulate, checkMilestones,
    directive, directiveProgress, isFresh, clearFresh, introFor,
    introDone: () => !!s.introDone,
    markIntroDone: () => { s.introDone = true; save(); },
    doAction, clickGain, clickDepth,
    buyProducer, buyUpgrade, producerCost, canAfford, maxAffordable,
    netRate, grossRate, drainRate, fullRate, pMult, effMult, abbr,
    pressCount, pressRate, isPresser: p => !!(p && p.autoAction),
    isOff, canToggle, toggleProducer,
    ratioOf: id => (ratio[id] == null ? 1 : ratio[id]),
    depthRate: () => depthRate,
    isConverter: p => !!p.use,
    convOutput: id => convOut[id] || {},
    byProducer: P, byAction: A, byUpgrade: U,
    takeStructureDirty: () => { const d = structureDirty; structureDirty = false; return d; },
    markStructureDirty: () => { structureDirty = true; }
  };
})();
