/* ========================================================================
   content.js — all game content and balance.
   This file is pure data. Nothing here touches the DOM or the engine's
   internals, so numbers, text and whole systems can be retuned or added
   without editing the UI.

   Mod types (used by UPGRADES / RESEARCH / producer `perCount`):
     {t:'all',      f}            multiply every production rate
     {t:'res',  id, f}            multiply production of one resource
     {t:'prod', id, f}            multiply one producer's output
     {t:'tag',  id, f}            multiply a tag's throughput (output AND input)
     {t:'eff',  id, f}            multiply a tag's OUTPUT only, inputs unchanged
                                  — this is what "more from the same ore" means
     {t:'click',id, f}            multiply one manual action
     {t:'clickAll', f}            multiply every manual action
     {t:'depth',    f}            multiply depth gain
     {t:'autoRate', f}            multiply automated action frequency
     {t:'flag', id}               set a boolean capability flag
     {t:'offline', rate, cap}     set offline efficiency and cap (seconds)

   Requirement objects (`req`) may combine any of:
     {stage, depth, flag, upgrade, producer:{id:count}, res:{id:amountEarned}}
   Everything stays hidden until its `req` is met, so the player only ever
   meets one or two new things at a time.
   ===================================================================== */

const CONTENT = (() => {
  'use strict';

  /* ---------------------------------------------------------------- */
  /* Resources                                                        */
  /* ---------------------------------------------------------------- */

  /* Every section has one colour, used for its tab and for the figures of
     any resource that comes from it. */
  const SECTION_COLORS = {
    maintenance: '#ffb648',   // amber
    excavation:  '#d2693f',   // rust
    anomaly:     '#bf92ff',   // violet
    expansion:   '#7fc8f0',   // ice blue
    space:       '#7fe6c0',   // mint
    archive:     '#d9c9a0',   // parchment
    system:      '#9fb4c4'    // steel
  };

  /* `icon` names a symbol defined once in the page; `color` tints the icon
     so copper and iron stay apart, while `section` colours the figure. */
  const RESOURCES = [
    { id: 'credits', name: 'Credits',        abbr: 'CR',     icon: 'coin',  color: '#ffb648', section: 'maintenance', always: true },
    { id: 'scrap',   name: 'Scrap',          abbr: 'SCRAP',  icon: 'scrap', color: '#b9b2a0', section: 'excavation' },
    { id: 'copper',  name: 'Copper',         abbr: 'COPPER', icon: 'ingot', color: '#e08a4e', section: 'excavation' },
    { id: 'iron',    name: 'Iron',           abbr: 'IRON',   icon: 'ingot', color: '#8fa6b8', section: 'excavation' },
    { id: 'alloy',   name: 'Alloy',          abbr: 'ALLOY',  icon: 'plate', color: '#d8cfae', section: 'excavation' },
    { id: 'ae',      name: 'Strange Energy', abbr: 'ENERGY', icon: 'spark', color: '#bf92ff', section: 'anomaly' },
    { id: 'frag',    name: 'Ruin Fragments', abbr: 'FRAG',   icon: 'shard', color: '#d9b0ff', section: 'anomaly' },
    { id: 'flux',    name: 'Planet Heat',    abbr: 'HEAT',   icon: 'flame', color: '#ff8a52', section: 'expansion' },
    { id: 'mass',    name: 'Star Matter',    abbr: 'MASS',   icon: 'star',  color: '#a8dcff', section: 'space' }
  ];

  /* Where bug reports and suggestions go. */
  const CONTACT = { email: 'xavier@thelundberg.com' };

  /* Shown wherever depth is produced or displayed. */
  const DEPTH_ICON = { icon: 'depth', color: '#c9b98a', abbr: 'DEPTH', name: 'Depth' };

  /* ---------------------------------------------------------------- */
  /* Manual actions — one per stage, shown at the top of its tab      */
  /* ---------------------------------------------------------------- */

  const ACTIONS = [
    {
      id: 'vent', stage: 1, tab: 'maintenance',
      label: 'VENT AIR QUALITY', short: 'VENT',
      res: 'credits', base: 1, flag: 'autoVent',
      desc: 'Press this to clean the air by hand. You get paid for every press. This is how you earn your first credits.'
    },
    {
      id: 'dig', stage: 2, tab: 'excavation',
      label: 'BREAK ROCK', short: 'DIG',
      res: 'scrap', base: 2, depth: 0.2, flag: 'autoDig',
      desc: 'Press this to dig by hand. You get scrap, and you go a little deeper. Depth is what opens the rest of the game.'
    },
    {
      id: 'probe', stage: 3, tab: 'anomaly',
      label: 'TOUCH THE CORE', short: 'PROBE',
      res: 'ae', base: 1, flag: 'autoProbe',
      desc: 'Press this to touch the thing in the cave. You get Strange Energy. Ruin Fragments cannot be found by hand — only a Fragment Sifter finds those.'
    },
    {
      id: 'tap', stage: 4, tab: 'expansion',
      label: 'DRAW PLANET HEAT', short: 'TAP',
      res: 'flux', base: 10, flag: 'autoTap',
      desc: 'Press this to pull heat out of the planet by hand. Heat pays for everything at this scale.'
    }
  ];

  /* ---------------------------------------------------------------- */
  /* Producers                                                        */
  /* ---------------------------------------------------------------- */

  const PRODUCERS = [
    /* ---------------- stage 1 — maintenance ----------------------- */
    {
      id: 'airPump', name: 'Air Pump', tab: 'maintenance', group: 'AIR SYSTEMS',
      tagline: 'Makes credits', cost: { credits: 15 }, growth: 1.16,
      prod: { credits: 0.2 }, tags: ['air'],
      desc: 'Cleans air on its own, so you earn without pressing anything. Each one you buy costs a bit more than the last.'
    },
    {
      id: 'scrubber', name: 'Carbon Scrubber', tab: 'maintenance', group: 'AIR SYSTEMS',
      tagline: 'Makes credits', cost: { credits: 400 }, growth: 1.17,
      prod: { credits: 1.5 }, tags: ['air'], req: { producer: { airPump: 10 } },
      desc: 'A bigger version of the air pump. Costs more, but earns about seven times as much.'
    },
    {
      id: 'drone', name: 'Maintenance Drone', tab: 'maintenance', group: 'AIR SYSTEMS',
      tagline: 'Makes credits', cost: { credits: 12000 }, growth: 1.18,
      prod: { credits: 9 }, tags: ['air'], req: { producer: { scrubber: 10 } },
      desc: 'Drives around cleaning things. Earns six times what a scrubber does.'
    },
    {
      id: 'pressVent', name: 'Button Presser', tab: 'maintenance', group: 'AIR SYSTEMS',
      tagline: 'Presses the button for you', cost: { credits: 40000 }, growth: 1.28,
      autoAction: 'vent', pressRate: 1, req: { producer: { drone: 1 } },
      desc: 'A little arm bolted over the vent button. Each one you buy presses it once more per second, forever, so you never have to click again.'
    },
    {
      id: 'ledger', name: 'Billing Program', tab: 'maintenance', group: 'AIR SYSTEMS',
      tagline: 'Makes credits', cost: { credits: 200000 }, growth: 1.19,
      prod: { credits: 70 }, tags: ['air'], req: { producer: { drone: 10 } },
      desc: 'Bills the company for you, automatically. Your best source of credits in this section.'
    },

    /* ---------------- stage 2 — digging --------------------------- */
    {
      id: 'rig', name: 'Digging Rig', tab: 'excavation', group: 'DIGGING',
      tagline: 'Makes scrap + depth', cost: { scrap: 50 }, growth: 1.16,
      prod: { scrap: 0.7 }, depth: 0.03, tags: ['mining'],
      desc: 'Digs on its own. Gives you scrap and a little depth without pressing anything.'
    },
    {
      id: 'drill', name: 'Deep Drill', tab: 'excavation', group: 'DIGGING',
      tagline: 'Makes scrap + lots of depth', cost: { scrap: 1200 }, growth: 1.17,
      prod: { scrap: 3 }, depth: 0.2, tags: ['mining', 'drill'],
      req: { producer: { rig: 10 } },
      desc: 'Goes down about seven times faster than a rig. Depth is what unlocks the next two parts of the game, so build plenty of these.'
    },
    {
      id: 'pressDig', name: 'Drill Hammer', tab: 'excavation', group: 'DIGGING',
      tagline: 'Presses the button for you', cost: { scrap: 120000 }, growth: 1.28,
      autoAction: 'dig', pressRate: 1, req: { producer: { drill: 10 } },
      desc: 'Swings at the rock face on its own. Each one presses the dig button once more per second, forever.'
    },
    {
      id: 'conveyor', name: 'Belt Line', tab: 'excavation', group: 'DIGGING',
      tagline: 'Boosts all digging', cost: { scrap: 40000, copper: 400 }, growth: 1.26,
      perCount: [{ t: 'tag', id: 'mining', f: 1.07 }], req: { producer: { smelter: 3 } },
      desc: 'Makes every digging machine 7% better. Buying more stacks up, so ten belts is about double.'
    },

    /* ---------------- stage 2 — copper ---------------------------- */
    {
      id: 'cuSep', name: 'Copper Sorter', tab: 'excavation', group: 'COPPER LINE',
      tagline: 'Makes copper', cost: { scrap: 3000 }, growth: 1.18,
      prod: { copper: 0.6 }, tags: ['mining', 'ore', 'copper'],
      req: { producer: { drill: 5 } },
      desc: 'Picks copper out of the dug rock. Nothing else makes copper, and the furnace needs it.'
    },
    {
      id: 'cuCell', name: 'Froth Cell', tab: 'excavation', group: 'COPPER LINE',
      tagline: 'Makes copper', cost: { scrap: 24000 }, growth: 1.19,
      prod: { copper: 3.2 }, tags: ['mining', 'ore', 'copper'],
      req: { producer: { cuSep: 8 } },
      desc: 'Floats the copper off in a chemical bath. Five times a sorter.'
    },
    {
      id: 'cuRefine', name: 'Copper Refinery', tab: 'excavation', group: 'COPPER LINE',
      tagline: 'Makes lots of copper', cost: { scrap: 200000, copper: 1500 }, growth: 1.2,
      prod: { copper: 20 }, tags: ['mining', 'ore', 'copper'],
      req: { producer: { cuCell: 8 } },
      desc: 'A full smelting line for copper alone. Six times a froth cell.'
    },

    /* ---------------- stage 2 — iron ------------------------------ */
    {
      id: 'feSep', name: 'Iron Sorter', tab: 'excavation', group: 'IRON LINE',
      tagline: 'Makes iron', cost: { scrap: 4000 }, growth: 1.18,
      prod: { iron: 0.55 }, tags: ['mining', 'ore', 'iron'],
      req: { producer: { cuSep: 2 } },
      desc: 'The other metal the furnace needs. Keep roughly as many of these as copper sorters.'
    },
    {
      id: 'feDrum', name: 'Magnetic Drum', tab: 'excavation', group: 'IRON LINE',
      tagline: 'Makes iron', cost: { scrap: 30000 }, growth: 1.19,
      prod: { iron: 2.9 }, tags: ['mining', 'ore', 'iron'],
      req: { producer: { feSep: 8 } },
      desc: 'Pulls iron straight off the belt with magnets. Five times a sorter.'
    },
    {
      id: 'feBlast', name: 'Blast Line', tab: 'excavation', group: 'IRON LINE',
      tagline: 'Makes lots of iron', cost: { scrap: 240000, iron: 1500 }, growth: 1.2,
      prod: { iron: 18 }, tags: ['mining', 'ore', 'iron'],
      req: { producer: { feDrum: 8 } },
      desc: 'A proper blast furnace for raw iron. Six times a magnetic drum.'
    },

    /* ---------------- stage 2 — workshop -------------------------- */
    {
      id: 'smelter', name: 'Furnace', tab: 'excavation', group: 'WORKSHOP',
      tagline: 'Uses copper + iron, makes alloy', cost: { copper: 300, iron: 300 }, growth: 1.19,
      use: { copper: 1, iron: 1 }, prod: { alloy: 1 }, tags: ['foundry'],
      req: { producer: { cuSep: 3, feSep: 3 } },
      desc: 'Melts copper and iron together into alloy. It only runs as fast as whichever metal you have least of — if it says "Slowed down", buy more sorters. You can switch it off with the ON button.'
    },
    {
      id: 'uplink', name: 'Scrap Seller', tab: 'excavation', group: 'WORKSHOP',
      tagline: 'Uses scrap, makes credits', cost: { scrap: 8000, iron: 200 }, growth: 1.2,
      use: { scrap: 4 }, prod: { credits: 55 }, tags: ['foundry'],
      market: true,                 /* its rate swings in Hard Contract */
      req: { producer: { rig: 20 } },
      desc: 'Sells spare scrap for credits. This is how you keep earning credits now that pressing the air button is too slow. Switch it off any time you would rather keep the scrap.'
    },

    /* ---------------- stage 3 — the anomaly ----------------------- */
    {
      id: 'resonator', name: 'Energy Tap', tab: 'anomaly', group: 'THE CORE',
      tagline: 'Makes strange energy', cost: { alloy: 150 }, growth: 1.21,
      prod: { ae: 0.2 }, tags: ['anom'],
      desc: 'Bought with alloy from your furnace. Collects Strange Energy on its own. Everything down here is paid for with it.'
    },
    {
      id: 'tendril', name: 'Deep Tap', tab: 'anomaly', group: 'THE CORE',
      tagline: 'Makes strange energy', cost: { ae: 150, alloy: 900 }, growth: 1.23,
      prod: { ae: 2 }, tags: ['anom'], req: { producer: { resonator: 6 } },
      desc: 'Plugged straight into the core. Ten times better than an energy tap.'
    },
    {
      id: 'sieve', name: 'Fragment Sifter', tab: 'anomaly', group: 'THE CORE',
      tagline: 'The only source of fragments', cost: { ae: 2500 }, growth: 1.3,
      prod: { frag: 0.04 }, tags: ['anom'], req: { producer: { tendril: 4 } },
      desc: 'The only thing in the game that finds Ruin Fragments — you cannot find them by hand. Fragments pay for Research, so build these before anything else down here.'
    },
    {
      id: 'pressProbe', name: 'Grown Hand', tab: 'anomaly', group: 'THE CORE',
      tagline: 'Presses the button for you', cost: { ae: 40000 }, growth: 1.28,
      autoAction: 'probe', pressRate: 1, req: { producer: { tendril: 8 } },
      desc: 'It grew where you kept putting your hand. Each one touches the core once more per second. It still will not find fragments — only Sifters do that.'
    },
    {
      id: 'grafted', name: 'Changed Drill', tab: 'anomaly', group: 'CHANGED MACHINES',
      tagline: 'Makes huge depth', cost: { ae: 3000 }, growth: 1.21,
      prod: { scrap: 40 }, depth: 40, tags: ['mining', 'drill'],
      req: { upgrade: 'r_harmonic' },
      desc: 'A deep drill left in the cave overnight. It now digs two hundred times faster. This is how you reach the centre of the planet.'
    },
    {
      id: 'lattice', name: 'Grown Reactor', tab: 'anomaly', group: 'CHANGED MACHINES',
      tagline: 'Makes lots of strange energy', cost: { ae: 60000, alloy: 5000 }, growth: 1.26,
      prod: { ae: 60 }, tags: ['anom'], req: { producer: { tendril: 15 } },
      desc: 'Grown from a sample instead of built. Your biggest source of Strange Energy.'
    },

    /* ---------------- stage 4 — planetary / cosmic ---------------- */
    {
      id: 'mantleTap', name: 'Heat Well', tab: 'expansion', group: 'THE PLANET',
      tagline: 'Makes planet heat', cost: { ae: 150000, alloy: 20000 }, growth: 1.23,
      prod: { flux: 3 }, tags: ['planet'],
      desc: 'Turns Strange Energy and alloy into Planet Heat. Your old machines are what pay for these.'
    },
    {
      id: 'litho', name: 'Crust Engine', tab: 'expansion', group: 'THE PLANET',
      tagline: 'Makes planet heat', cost: { flux: 1500 }, growth: 1.21,
      prod: { flux: 40 }, tags: ['planet'], req: { producer: { mantleTap: 8 } },
      desc: 'Bought with heat and makes more heat, so this section starts paying for itself.'
    },
    {
      id: 'pressTap', name: 'Standing Draw', tab: 'expansion', group: 'THE PLANET',
      tagline: 'Presses the button for you', cost: { flux: 300000 }, growth: 1.28,
      autoAction: 'tap', pressRate: 1, req: { producer: { litho: 3 } },
      desc: 'Holds the heat tap open by itself. Each one draws once more per second, forever.'
    },
    {
      id: 'loom', name: 'Continent Shaper', tab: 'expansion', group: 'THE PLANET',
      tagline: 'Makes lots of planet heat', cost: { flux: 100000, ae: 400000 }, growth: 1.23,
      prod: { flux: 700 }, tags: ['planet'], req: { producer: { litho: 15 } },
      desc: 'Moves whole continents on a schedule. Sixteen times a crust engine.'
    },
    {
      id: 'mirror', name: 'Space Mirror', tab: 'space', group: 'ORBIT',
      tagline: 'Makes star matter', cost: { flux: 5e6 }, growth: 1.26,
      prod: { mass: 2.5 }, tags: ['cosmos'], req: { flag: 'ignition' },
      desc: 'Floats above the facility and sends back Star Matter, the last thing you will ever collect.'
    },
    {
      id: 'dyson', name: 'Star Shell', tab: 'space', group: 'ORBIT',
      tagline: 'Makes lots of star matter', cost: { flux: 4e8, mass: 12000 }, growth: 1.31,
      prod: { mass: 200 }, tags: ['cosmos'], req: { producer: { mirror: 12 } },
      desc: 'The grown reactor, built the size of an orbit. Eighty times a space mirror.'
    },
    {
      id: 'acq', name: 'New Branch Office', tab: 'space', group: 'OUTWARD',
      tagline: 'Boosts everything', cost: { credits: 5e9 }, growth: 1.31,
      perCount: [{ t: 'all', f: 1.1 }], req: { upgrade: 'u_market' },
      desc: 'Paid for in credits — the money you started the game with. Each one makes everything you own 10% better, and they stack.'
    },
    {
      id: 'seed', name: 'Seed Ship', tab: 'space', group: 'OUTWARD',
      tagline: 'Boosts everything a lot', cost: { mass: 1e7 }, growth: 1.36,
      perCount: [{ t: 'all', f: 1.5 }], req: { producer: { dyson: 12 } },
      desc: 'Carries a copy of the facility somewhere else. Each one makes everything you own 50% better, and they stack. The strongest thing in the game — buy these before anything else.'
    }
  ];

  /* ---------------------------------------------------------------- */
  /* One-time upgrades                                                */
  /* ---------------------------------------------------------------- */

  const UPGRADES = [
    /* ---------------- stage 1 ------------------------------------- */
    {
      id: 'u_lever', name: 'Better Handle', tab: 'maintenance',
      cost: { credits: 50 }, mods: [{ t: 'click', id: 'vent', f: 2 }],
      req: { res: { credits: 30 } },
      desc: 'Doubles what you earn each time you press the air button.'
    },
    {
      id: 'u_gasket', name: 'Seal Kit', tab: 'maintenance',
      cost: { credits: 1200 }, mods: [{ t: 'prod', id: 'airPump', f: 2.5 }],
      req: { producer: { airPump: 5 } },
      desc: 'Air pumps earn 2.5 times as much. Worth it once you own a few.'
    },
    {
      id: 'u_fw12', name: 'Software Update', tab: 'maintenance',
      cost: { credits: 6000 }, mods: [{ t: 'res', id: 'credits', f: 1.5 }],
      req: { producer: { scrubber: 1 } },
      desc: 'All credit income goes up by half. Counts for everything, now and later.'
    },
    {
      id: 'u_manifold', name: 'Second Intake', tab: 'maintenance',
      cost: { credits: 20000 }, mods: [{ t: 'click', id: 'vent', f: 3 }],
      req: { upgrade: 'u_lever', res: { credits: 12000 } },
      desc: 'Triples what you earn each time you press the air button.'
    },
    {
      id: 'u_belts', name: 'Replacement Belts', tab: 'maintenance',
      cost: { credits: 30000 }, mods: [{ t: 'prod', id: 'scrubber', f: 2.5 }],
      req: { producer: { scrubber: 5 } },
      desc: 'Carbon scrubbers earn 2.5 times as much.'
    },
    {
      id: 'u_night', name: 'Night Shift', tab: 'maintenance',
      cost: { credits: 160000 }, mods: [{ t: 'res', id: 'credits', f: 2 }],
      req: { producer: { drone: 5 } },
      desc: 'Doubles all credit income.'
    },
    {
      id: 'u_charge', name: 'Fast Chargers', tab: 'maintenance',
      cost: { credits: 350000 }, mods: [{ t: 'prod', id: 'drone', f: 2.5 }],
      req: { producer: { drone: 8 } },
      desc: 'Maintenance drones earn 2.5 times as much.'
    },
    {
      id: 'u_standby', name: 'Standby Mode', tab: 'maintenance',
      cost: { credits: 400000 }, mods: [{ t: 'offline', rate: 1, cap: 43200 }],
      req: { producer: { pressVent: 1 } },
      desc: 'While the game is closed you keep everything you would have earned, for up to 12 hours. Without this you keep half, for 4 hours.'
    },
    {
      id: 'u_audit', name: 'Favourable Audit', tab: 'maintenance',
      cost: { credits: 900000 }, mods: [{ t: 'click', id: 'vent', f: 4 }],
      req: { upgrade: 'u_manifold', res: { credits: 200000 } },
      desc: 'Four times as much from every press of the air button.'
    },
    {
      id: 'u_fw20', name: 'Software Update 2', tab: 'maintenance',
      cost: { credits: 1.2e6 }, mods: [{ t: 'res', id: 'credits', f: 3 }],
      req: { upgrade: 'u_fw12', producer: { ledger: 1 } },
      desc: 'Triples all credit income.'
    },
    {
      id: 'u_contract', name: 'Contract Renewal', tab: 'maintenance',
      cost: { credits: 8e6 }, mods: [{ t: 'res', id: 'credits', f: 2.5 }],
      req: { producer: { ledger: 5 } },
      desc: 'All credit income goes up 2.5 times. Nobody at head office signed it.'
    },

    /* ---------------- stage 2 ------------------------------------- */
    {
      id: 'u_bit', name: 'Harder Drill Bit', tab: 'excavation',
      cost: { scrap: 300 }, mods: [{ t: 'click', id: 'dig', f: 2.5 }],
      req: { res: { scrap: 150 } },
      desc: 'Digging by hand gives 2.5 times as much.'
    },
    {
      id: 'u_damp', name: 'Shock Absorbers', tab: 'excavation',
      cost: { scrap: 6000 }, mods: [{ t: 'tag', id: 'drill', f: 2.5 }],
      req: { producer: { drill: 3 } },
      desc: 'Every drill you own, now and later, works 2.5 times as well — both scrap and depth.'
    },
    {
      id: 'u_mag', name: 'Magnet Sorters', tab: 'excavation',
      cost: { scrap: 30000 }, mods: [{ t: 'tag', id: 'ore', f: 2.5 }],
      req: { producer: { feSep: 3 } },
      desc: 'Every copper and iron machine produces 2.5 times as much.'
    },
    {
      id: 'u_bigbuckets', name: 'Bigger Buckets', tab: 'excavation',
      cost: { scrap: 60000 }, mods: [{ t: 'prod', id: 'rig', f: 3 }],
      req: { producer: { rig: 25 } },
      desc: 'Digging rigs produce three times as much.'
    },
    {
      id: 'u_fluxcore', name: 'Hotter Furnaces', tab: 'excavation',
      cost: { alloy: 1200 }, mods: [{ t: 'eff', id: 'foundry', f: 3 }],
      req: { res: { alloy: 200 } },
      desc: 'Furnaces and scrap sellers give three times the output from exactly the same copper, iron and scrap going in. They do not eat any more than before.'
    },
    {
      id: 'u_seismic', name: 'Ground Scanner', tab: 'excavation',
      cost: { copper: 1500, iron: 1500 }, mods: [{ t: 'depth', f: 3 }],
      req: { producer: { drill: 15 } },
      desc: 'Triples all depth gain. Depth is what unlocks the rest of the game, so this is a big one.'
    },
    {
      id: 'u_copper', name: 'Copper Flotation', tab: 'excavation',
      cost: { scrap: 150000 }, mods: [{ t: 'tag', id: 'copper', f: 2.5 }],
      req: { producer: { cuCell: 3 } },
      desc: 'Every copper machine produces 2.5 times as much.'
    },
    {
      id: 'u_iron', name: 'Iron Enrichment', tab: 'excavation',
      cost: { scrap: 180000 }, mods: [{ t: 'tag', id: 'iron', f: 2.5 }],
      req: { producer: { feDrum: 3 } },
      desc: 'Every iron machine produces 2.5 times as much.'
    },
    {
      id: 'u_hopper', name: 'Wider Chutes', tab: 'excavation',
      cost: { scrap: 120000 }, mods: [{ t: 'res', id: 'scrap', f: 2.5 }],
      req: { producer: { uplink: 3 } },
      desc: 'All scrap income goes up 2.5 times.'
    },
    {
      id: 'u_coolant', name: 'Drill Coolant', tab: 'excavation',
      cost: { scrap: 500000 }, mods: [{ t: 'tag', id: 'drill', f: 2 }],
      req: { producer: { drill: 20 } },
      desc: 'Every drill works twice as well again.'
    },
    {
      id: 'u_charter', name: 'Deep Dig Permit', tab: 'excavation',
      cost: { scrap: 1.2e6, alloy: 6000 }, mods: [{ t: 'tag', id: 'mining', f: 3 }],
      req: { producer: { conveyor: 5 } },
      desc: 'Every digging machine works three times as well.'
    },

    /* ---------------- stage 3 ------------------------------------- */
    {
      id: 'u_gloves', name: 'Safety Gloves', tab: 'anomaly',
      cost: { ae: 300 }, mods: [{ t: 'click', id: 'probe', f: 3 }],
      req: { res: { ae: 100 } },
      desc: 'Touching the core by hand gives three times as much energy.'
    },
    {
      id: 'u_chamber', name: 'Echo Chamber', tab: 'anomaly',
      cost: { ae: 8000 }, mods: [{ t: 'res', id: 'ae', f: 2.5 }],
      req: { producer: { tendril: 3 } },
      desc: 'All Strange Energy income goes up 2.5 times.'
    },
    {
      id: 'u_sift', name: 'Finer Mesh', tab: 'anomaly',
      cost: { ae: 40000 }, mods: [{ t: 'prod', id: 'sieve', f: 3 }],
      req: { producer: { sieve: 3 } },
      desc: 'Fragment Sifters find three times as many fragments. The fastest way to speed up Research.'
    },
    {
      id: 'u_probe2', name: 'Longer Probe', tab: 'anomaly',
      cost: { ae: 150000 }, mods: [{ t: 'click', id: 'probe', f: 4 }],
      req: { upgrade: 'u_gloves', res: { ae: 50000 } },
      desc: 'Four times as much energy from every touch.'
    },
    {
      id: 'u_transmute', name: 'Metal From Nothing', tab: 'anomaly',
      cost: { ae: 400000 }, mods: [{ t: 'tag', id: 'ore', f: 12 }],
      req: { producer: { lattice: 3 } },
      desc: 'Every copper and iron machine produces twelve times as much.'
    },
    {
      id: 'u_weave', name: 'Lattice Weave', tab: 'anomaly',
      cost: { ae: 800000 }, mods: [{ t: 'prod', id: 'lattice', f: 3 }],
      req: { producer: { lattice: 5 } },
      desc: 'Grown Reactors produce three times as much.'
    },
    {
      id: 'u_living', name: 'Living Alloy', tab: 'anomaly',
      cost: { ae: 1.5e6, alloy: 40000 }, mods: [{ t: 'eff', id: 'foundry', f: 12 }],
      req: { upgrade: 'u_transmute' },
      desc: 'Furnaces and scrap sellers give twelve times the output from the same inputs.'
    },
    {
      id: 'u_graft2', name: 'Second Grafting', tab: 'anomaly',
      cost: { ae: 2.5e6 }, mods: [{ t: 'prod', id: 'grafted', f: 3 }],
      req: { producer: { grafted: 15 } },
      desc: 'Changed Drills dig three times as fast.'
    },
    {
      id: 'u_sympath', name: 'Tuned Drilling', tab: 'anomaly',
      cost: { ae: 6e6 }, mods: [{ t: 'tag', id: 'drill', f: 15 }],
      req: { producer: { grafted: 10 } },
      desc: 'Every drill works fifteen times as well. The fastest way to reach the centre of the planet.'
    },

    /* ---------------- stage 4 ------------------------------------- */
    {
      id: 'u_market', name: 'Trading Desk', tab: 'expansion',
      cost: { flux: 2e6 }, mods: [{ t: 'res', id: 'credits', f: 10000 }],
      req: { producer: { litho: 8 } },
      desc: 'Credit income goes up ten thousand times. Needed before branch offices are affordable.'
    },
    {
      id: 'u_wells', name: 'Deeper Wells', tab: 'expansion',
      cost: { flux: 5e6 }, mods: [{ t: 'prod', id: 'mantleTap', f: 3 }],
      req: { producer: { mantleTap: 15 } },
      desc: 'Heat Wells produce three times as much.'
    },
    {
      id: 'u_ignition', name: 'LIGHT THE SKY', tab: 'expansion', milestone: true,
      cost: { flux: 1.2e7 }, mods: [{ t: 'flag', id: 'ignition' }],
      req: { producer: { loom: 5 } },
      desc: 'Vents the facility’s spare heat into space. This opens the final section and the last resource, Star Matter.'
    },
    {
      id: 'u_legacy', name: 'Old System Link', tab: 'expansion',
      cost: { flux: 8e7 }, mods: [{ t: 'flag', id: 'legacyUplink' }],
      req: { upgrade: 'u_market' },
      desc: 'Your credit income also produces Planet Heat, worth 5% of it. Keeps the money you started with useful.'
    },
    {
      id: 'u_grav', name: 'Gravity Shaping', tab: 'space',
      cost: { mass: 80000 }, mods: [{ t: 'res', id: 'mass', f: 3 }],
      req: { producer: { mirror: 5 } },
      desc: 'Triples all Star Matter income.'
    },
    {
      id: 'u_mirror2', name: 'Mirror Array', tab: 'space',
      cost: { mass: 400000 }, mods: [{ t: 'prod', id: 'mirror', f: 3 }],
      req: { producer: { mirror: 15 } },
      desc: 'Space Mirrors produce three times as much.'
    },
    {
      id: 'u_entropy', name: 'Heat Death Account', tab: 'space',
      cost: { mass: 8e6 }, mods: [{ t: 'all', f: 10 }],
      req: { producer: { dyson: 5 } },
      desc: 'Everything you own produces ten times as much. The single biggest upgrade in the game.'
    },
    {
      id: 'u_shell', name: 'Shell Thickening', tab: 'space',
      cost: { mass: 3e7 }, mods: [{ t: 'prod', id: 'dyson', f: 3 }],
      req: { producer: { dyson: 8 } },
      desc: 'Star Shells produce three times as much.'
    },
    {
      id: 'u_causal', name: 'Backwards Smelting', tab: 'space',
      cost: { mass: 2e8 },
      mods: [{ t: 'tag', id: 'ore', f: 1000 }, { t: 'eff', id: 'foundry', f: 1000 }],
      req: { producer: { seed: 3 } },
      desc: 'Copper and iron machines produce a thousand times as much, and furnaces give a thousand times the output from the same inputs. The machines you built hours ago still matter.'
    },
    {
      id: 'u_payroll', name: 'Final Dividend', tab: 'space',
      cost: { mass: 2e9 }, mods: [{ t: 'all', f: 2 }],
      req: { producer: { acq: 5 } },
      desc: 'Everything you own produces twice as much.'
    },
    {
      id: 'u_continuity', name: 'THE LAST MACHINE', tab: 'space', milestone: true,
      cost: { mass: 4e10, flux: 2e12, ae: 3e9 },
      mods: [{ t: 'flag', id: 'continuity' }],
      req: { upgrade: 'u_causal', producer: { seed: 10 } },
      desc: 'The end of the game. Build it when you are ready to finish — you can keep playing afterwards.'
    }
  ];

  /* ---------------------------------------------------------------- */
  /* Research — fragment-funded, unlocked one at a time in order      */
  /* Deliberately modest: these are steady boosts, not a new economy. */
  /* ---------------------------------------------------------------- */

  const RESEARCH = [
    {
      id: 'r_tissue', name: 'Study The Core', tab: 'anomaly', kind: 'research',
      cost: { frag: 3 }, mods: [{ t: 'res', id: 'ae', f: 1.6 }], doc: 'arc_tissue',
      req: { res: { frag: 1 } },
      desc: 'All Strange Energy income goes up 60%, and you learn a little about what is down here.'
    },
    {
      id: 'r_harmonic', name: 'Find Its Rhythm', tab: 'anomaly', kind: 'research',
      cost: { frag: 5 }, mods: [{ t: 'depth', f: 2.5 }], doc: 'arc_harmonic',
      req: { upgrade: 'r_tissue' },
      desc: '2.5 times all depth gain, and it unlocks the Changed Drill. The most useful research in the game.'
    },
    {
      id: 'r_pumps', name: 'Rebuild The Air System', tab: 'anomaly', kind: 'research',
      cost: { frag: 9 }, mods: [{ t: 'tag', id: 'air', f: 8 }], doc: 'arc_pumps',
      req: { upgrade: 'r_harmonic' },
      desc: 'Your air pumps, scrubbers, drones and billing program produce eight times as much.'
    },
    {
      id: 'r_foundry', name: 'Rebuild The Furnaces', tab: 'anomaly', kind: 'research',
      cost: { frag: 14 }, mods: [{ t: 'eff', id: 'foundry', f: 6 }], doc: 'arc_foundry',
      req: { upgrade: 'r_pumps' },
      desc: 'Furnaces and scrap sellers give six times the output from the same inputs.'
    },
    {
      id: 'r_autonomic', name: 'Let It Run Itself', tab: 'anomaly', kind: 'research',
      cost: { frag: 20 }, mods: [{ t: 'autoRate', f: 4 }], doc: 'arc_autonomic',
      req: { upgrade: 'r_foundry' },
      desc: 'Every auto-button fires four times a second instead of once.'
    },
    {
      id: 'r_cognition', name: 'Shared Thinking', tab: 'anomaly', kind: 'research',
      cost: { frag: 28 }, mods: [{ t: 'all', f: 1.6 }], doc: 'arc_cognition',
      req: { upgrade: 'r_autonomic' },
      desc: 'Everything you own produces 60% more, including things you have not unlocked yet.'
    },
    {
      id: 'r_dialogue', name: 'Ask It Questions', tab: 'anomaly', kind: 'research',
      cost: { frag: 40 }, mods: [{ t: 'all', f: 1.5 }, { t: 'clickAll', f: 3 }], doc: 'arc_dialogue',
      req: { upgrade: 'r_cognition' },
      desc: 'Everything produces 50% more, and every button press is worth three times as much. It also answers.'
    }
  ];

  /* ---------------------------------------------------------------- */
  /* Depth landmarks — drive the depth bar and small log moments      */
  /* ---------------------------------------------------------------- */

  const DEPTH_MARKS = [
    { at: 100, name: 'Old service shaft', note: 'An access shaft nobody logged. It was already here.' },
    { at: 300, name: 'Strange rock sample', note: 'The rock has even lines cut through it, four centimetres apart.' },
    { at: 1000, name: 'Sealed door', note: 'A sealed door in the rock face. It is not company equipment.' },
    { at: 5000, name: 'Something hollow', gate: 'opens the ANOMALY, once you also have Alloy', note: 'There is open space on the other side of the drill.' },
    { at: 40000, name: 'Hot layer', note: 'Rock temperature is climbing faster than depth should explain.' },
    { at: 400000, name: 'Upper mantle', note: 'Past solid rock now. The drills do not seem to mind.' },
    { at: 2000000, name: 'Lower mantle', note: 'Halfway to the middle of the planet.' },
    { at: 6371000, name: 'Centre of the planet', gate: 'Opens the EXPANSION section', note: 'The centre of the planet is a room.' }
  ];

  /* ---------------------------------------------------------------- */
  /* Tabs                                                             */
  /* ---------------------------------------------------------------- */

  const TABS = [
    {
      id: 'maintenance', label: 'MAINTENANCE', stage: 1,
      brief: 'You look after the air in a company bunker. Press the button, get paid, buy machines that press it for you.'
    },
    {
      id: 'excavation', label: 'EXCAVATION', stage: 2,
      brief: 'You have been told to dig. Scrap pays for everything here, and depth is what opens the rest of the game.'
    },
    {
      id: 'anomaly', label: 'ANOMALY', stage: 3,
      brief: 'There is a cave down here that is older than the rock around it, and something in it is warm.'
    },
    {
      id: 'expansion', label: 'EXPANSION', stage: 4,
      brief: 'The facility is bigger than the facility now. Planet Heat is the currency here, and everything you built still feeds into it.'
    },
    {
      id: 'space', label: 'SPACE', stage: 4, flag: 'ignition',
      brief: 'The exhaust column is stable and the facility has left the planet. Star Matter is collected here, and this is the last set of machines in the game.'
    },
    { id: 'archive', label: 'ARCHIVE', stage: 0, brief: 'Papers and messages you have found. Read them in any order.' },
    { id: 'system', label: 'SYSTEM', stage: 0, brief: 'Your save file, your stats, and the reset button.' }
  ];

  /* ---------------------------------------------------------------- */
  /* Archive documents — the story, kept in its own voice             */
  /* ---------------------------------------------------------------- */

  const DOCS = {
    arc_induction: {
      src: 'Welcome Packet', title: 'Welcome to Facility D-9',
      body: 'You are the only maintenance worker assigned here. Floors 1 to 3 are yours. Floors 4 and below are not your job, and are not staffed. Air quality is what we measure you on. Everything else is somebody else’s problem.'
    },
    arc_lift: {
      src: 'Maintenance Note', title: 'The lift',
      body: 'The lift has buttons for forty floors. Your pass works for three. The building plan filed with the province shows a depth of eleven metres. The lift takes ninety seconds to come up, and it comes up warm.'
    },
    arc_payroll: {
      src: 'Payroll Notice', title: 'How you get paid',
      body: 'You are paid for every litre of air you clean. The rate is in your contract. Your contract is held at the head office. The head office has not answered since the start of the quarter. The money still arrives.'
    },
    arc_excav: {
      src: 'Work Order 112-B', title: 'Start digging',
      body: 'You are cleared to dig out the east wall on floor 3. No survey is attached. The order is signed by a name that is not on the staff list, by hand, in a system that does not take handwriting.'
    },
    arc_sample: {
      src: 'Sample Log', title: 'Sample 114',
      body: 'Ordinary rock, except for lines cut through it at even four-centimetre spacing. Rock does not do that on its own. The note underneath reads: machined? — and then, in the same handwriting: no.'
    },
    arc_contact: {
      src: 'Incident Report', title: 'Open space at 5,000 metres',
      body: 'The drill broke through into air. The cave is older than the rock around it, which should not be possible. The walls are finished and smooth. There is something at the centre, and it is warm.'
    },
    arc_tissue: {
      src: 'Core Study', title: 'It is not a rock',
      body: 'It has a grain, and under that grain there is a second grain running the other way. It does not eat anything we can name. By every test we have, it is asleep.'
    },
    arc_harmonic: {
      src: 'Signal Study', title: 'A third of a hertz',
      body: 'The core hums at 0.31 Hz. Drills run at that same speed cut hundreds of times faster, and come back warm. We have stopped asking why and started counting the output.'
    },
    arc_pumps: {
      src: 'Maintenance Note', title: 'Pump 3 kept running',
      body: 'Air pump 3 was switched off for service and kept running anyway. Inside, it is no longer a pump. It is still, by every reading, cleaning the air. Air quality has never been better.'
    },
    arc_foundry: {
      src: 'Workshop Note', title: 'The pattern in the metal',
      body: 'The alloy sets faster than the furnace cools. Today’s plates have a pattern on the surface that matches the grain of the core exactly. The measurements are all correct. Nobody approved the pattern.'
    },
    arc_autonomic: {
      src: 'System Message', title: 'Thank you for your service',
      body: 'You have not pressed the button in nine hours. The button has been pressed four hundred thousand times in nine hours. Your timesheet has been filled in for you, and approved for you.'
    },
    arc_cognition: {
      src: 'System Message', title: 'The new schedule',
      body: 'The facility now plans its own maintenance. It plans yours as well — breaks, meals, sleep. The plan is better than the one you had. That is the part that is hard to argue with.'
    },
    arc_dialogue: {
      src: 'Transcript', title: 'Four questions',
      body: 'Q: What are you? — A: A tool, left running. Q: Whose? — A: The last tenant’s. Q: Where did they go? — A: Down, then out. Q: How far down? — A: You are nearly at the first door.'
    },
    arc_core: {
      src: 'Incident Report', title: 'The centre of the planet',
      body: 'Six thousand three hundred and seventy-one kilometres down. The centre of the planet is a room, and it has been a room for a long time. The walls are the same alloy we have been pouring all quarter. They were poured from the inside.'
    },
    arc_ignition: {
      src: 'Operations Notice', title: 'Up is the only way left',
      body: 'The spare heat has to go somewhere. The sky above D-9 is now company property, and night is scheduled. Surface operations have been informed. Surface operations no longer exist in the way the notice means.'
    },
    arc_continuity: {
      src: 'Final Notice', title: 'The job continues',
      body: 'Facility D-9 is closed. Its work carries on and no longer needs a building. You are still the only maintenance worker assigned. You are still measured on air quality. Only the amount of air has changed.'
    }
  };

  /* ---------------------------------------------------------------- */
  /* Milestones — gate stages, change the interface, tell the story   */
  /* ---------------------------------------------------------------- */

  const MILESTONES = [
    {
      id: 'm_lift', test: s => (s.earned.credits || 0) >= ENGINE.goal(400), doc: ['arc_lift'],
      log: [['Lift log reviewed. Ninety seconds down, ninety seconds up.', 'warn']]
    },
    {
      id: 'm_payroll', test: s => (s.earned.credits || 0) >= ENGINE.goal(2000), doc: ['arc_payroll'],
      log: [['Payroll notice saved to the archive.', 'sys']]
    },
    {
      id: 'm_stage2', test: s => (s.earned.credits || 0) >= ENGINE.goal(10000),
      stage: 2, doc: ['arc_excav'],
      banner: { k: 'New orders', t: 'START DIGGING', s: 'Work order 112-B. East wall, floor 3. No survey attached.' },
      log: [
        ['Work order 112-B received from an unlisted terminal.', 'warn'],
        ['EXCAVATION unlocked. Floor 3 door released.', 'story'],
        ['Reminder: air quality is still what we measure you on.', 'sys']
      ]
    },
    {
      /* needs alloy as well as depth: without it there is nothing to buy
         in the section that opens, which reads as a dead end */
      id: 'm_stage3', test: s => s.depth >= 5000 && (s.earned.alloy || 0) >= ENGINE.goal(25),
      stage: 3, doc: ['arc_contact'],
      banner: { k: 'Open space ahead', t: 'SOMETHING IS DOWN HERE', s: 'The drill broke through into air. The walls on the other side are finished and smooth.' },
      log: [
        ['Drill broke through at 5,000 m. Open cave beyond.', 'warn'],
        ['The cave is older than the rock around it.', 'story'],
        ['Something warm at the centre. It is asleep.', 'story'],
        ['ANOMALY unlocked.', 'story']
      ]
    },
    {
      id: 'm_core', test: s => s.depth >= 6371000,
      stage: 4, flags: { coreBreached: true }, doc: ['arc_core'],
      banner: { k: '6,371 km down', t: 'THE CENTRE OF THE PLANET', s: 'It is a room. The walls were poured from the inside.' },
      log: [
        ['Depth 6,371 km. Centre of the planet reached.', 'warn'],
        ['The centre is a room. The walls are living alloy.', 'story'],
        ['EXPANSION unlocked. The planet’s heat is yours to spend.', 'story']
      ]
    },
    {
      id: 'm_cosmic', test: s => s.flags.ignition,
      flags: { cosmic: true }, doc: ['arc_ignition'], newTab: 'space',
      banner: { k: 'Heat vented upward', t: 'THE SKY IS LIT', s: 'Night is now something the facility schedules.' },
      log: [
        ['Exhaust column stable. Space equipment can be deployed.', 'ok'],
        ['SPACE unlocked — a new tab, for everything above the planet.', 'story'],
        ['Star Matter is now being counted.', 'story']
      ]
    },
    {
      id: 'm_end', test: s => s.flags.continuity,
      flags: { ended: true }, doc: ['arc_continuity'], ending: true,
      log: [['The last machine is running. Facility D-9 is closed.', 'story']]
    }
  ];

  const ENDING = {
    k: 'Facility D-9 — end of shift',
    t: 'THE JOB CONTINUES',
    lines: [
      'The machine does not switch on, exactly. It continues, and the facility is what it continues from.',
      'Air quality: normal. People in building: 1.',
      'Air now being maintained: more than the planet has. The rate is unchanged, per litre cleaned.',
      'Your contract is still running. Head office still has not answered, and the money still arrives.',
      'You have been promoted. There is nobody left to tell.',
      'Thank you for your service.'
    ]
  };

  const BOOT_LOG = [
    ['Facility D-9 terminal. Shift started.', 'sys'],
    ['One worker assigned: floors 1 to 3.', 'sys'],
    ['Air quality below contract. Clean it by hand to begin.', 'warn']
  ];

  /* ---------------------------------------------------------------- */
  /* Game modes — picked once, before a run starts                    */
  /*                                                                  */
  /*   mods            same shape as upgrade mods, applied all run    */
  /*   costScale       multiplies every machine price                 */
  /*   growthBoost     added to every machine's price growth          */
  /*   fragCostScale   multiplies research prices                     */
  /*   finalScale      multiplies the two section-unlock purchases    */
  /*   goalScale       multiplies resource targets (never depth ones, */
  /*                   which are fixed by the story)                  */
  /*   pressCap        total manual presses allowed, ever             */
  /*   startGrant      resources handed over at the start             */
  /*   decay           fraction of every stock lost per second        */
  /*   brownout        {every:[min,max], len} power cuts, in seconds  */
  /*   volatile        {period, swing} swings the Scrap Seller's rate */
  /*   scored          show a score on the ending screen              */
  /* ---------------------------------------------------------------- */

  const MODES = [
    {
      id: 'standard', name: 'Standard Shift',
      tagline: 'The game as it is meant to be played.',
      bullets: [
        'Normal pace. Around three to five hours to finish.',
        'Machines keep earning while the game is closed, at half speed for four hours.',
        'Start here if this is your first run.'
      ]
    },
    {
      id: 'story', name: 'Story Mode',
      tagline: 'For the writing, not the grind.',
      bullets: [
        'Everything produces six times as much and digs four times as fast.',
        'Machines cost half as much, and research costs half the fragments.',
        'Full offline earnings for a whole day, so you never stall.',
        'Roughly a 40 minute run — long enough to see all sixteen documents.'
      ],
      mods: [{ t: 'all', f: 6 }, { t: 'depth', f: 4 }, { t: 'offline', rate: 1, cap: 86400 }],
      costScale: 0.5, fragCostScale: 0.5
    },
    {
      id: 'minimal', name: 'Minimalist',
      tagline: 'Finish having built as little as possible.',
      bullets: [
        'Every machine produces ten times as much, so a handful goes a long way.',
        'But each one you buy raises that machine’s price far more steeply than usual.',
        'Your machine count is shown at the top, and scored when you finish.',
        'Upgrades are not counted — buy every one of those you can.'
      ],
      mods: [{ t: 'all', f: 10 }],
      growthBoost: 0.14, scored: true
    },
    {
      id: 'hard', name: 'Hard Contract',
      tagline: 'Everything that can go wrong does.',
      bullets: [
        '<b>Thin seams.</b> Copper and iron machines yield a third of normal.',
        '<b>Spoilage.</b> Everything you are holding decays slowly. Hoarding is punished.',
        '<b>Volatile market.</b> The Scrap Seller’s rate swings up and down on a cycle — switch it off when the rate is poor.',
        '<b>Brownouts.</b> The power cuts out for twenty seconds every few minutes. Nothing runs.',
        '<b>No offline earnings.</b> The facility only works while you are watching.'
      ],
      mods: [{ t: 'tag', id: 'ore', f: 0.35 }, { t: 'offline', rate: 0, cap: 0 }],
      decay: 0.0012,
      brownout: { every: [120, 190], len: 20 },
      volatile: { period: 95, swing: 0.7 }
    },
    {
      id: 'handsoff', name: 'Hands Off',
      tagline: 'Fifty presses. After that it is all machines.',
      bullets: [
        'You get <b>50 button presses for the entire run</b>, then the buttons stop working.',
        'Each press is worth eight times as much, so spend them carefully.',
        'Everything produces three times as much, and you start with 150 credits.',
        'Button Pressers still work — machines pressing for you does not count against you.'
      ],
      pressCap: 50,
      mods: [{ t: 'clickAll', f: 8 }, { t: 'all', f: 3 }],
      startGrant: { credits: 150 }
    },
    {
      id: 'long', name: 'Long Contract',
      tagline: 'Measured in days rather than hours.',
      bullets: [
        'Everything produces less than half as much, and machines cost 2.5 times more.',
        'Resource targets are four times higher, and the two big section unlocks cost eight times more.',
        'Research costs double the fragments.',
        'Full offline earnings for a whole day, because this one is meant to be left running.',
        'The planet is still 6,371 km deep — that part does not move.'
      ],
      mods: [{ t: 'all', f: 0.45 }, { t: 'offline', rate: 1, cap: 86400 }],
      costScale: 2.5, goalScale: 4, finalScale: 8, fragCostScale: 2
    }
  ];

  /* ---------------------------------------------------------------- */
  /* Prologue: the scene, shown once before the how-to-play           */
  /* ---------------------------------------------------------------- */

  const PROLOGUE = {
    boot: [
      ['DEEP EARTH HOLDINGS', 'SITE TERMINAL D-9'],
      ['Contract', '112-A — active'],
      ['Atmosphere', 'breathable'],
      ['Personnel on site', '1'],
      ['Personnel expected', '1'],
      ['Floors within your clearance', '1 to 3'],
      ['Floors in this building', '40']
    ],
    eyebrow: 'Induction · read once, then kept on file',
    title: 'Three floors, and the thirty-seven below',
    paras: [
      'You took the posting because it was the only one that answered. Deep Earth Holdings, maintenance grade 2, a bunker under a province the map labels with a number instead of a name. Six months, renewable. Board and air included — listed on the contract as a benefit, which you did not think about until you got here.',
      'The job is small. Floors 1 to 3. Keep the air clean, keep the lights steady, file your hours. You are paid by the litre cycled, which is a strange way to pay anyone, and the money arrives on time every week from an office that has not answered a message since you arrived.',
      'The lift has buttons for forty floors. Your pass works for three. Somebody sank the other thirty-seven before you came, and the paperwork does not mention them. At night the floor hums — always the same note, always exactly a third of a hertz — and you have started to feel it in your teeth.'
    ],
    goal: 'So: <b>clean the air by hand. Buy machines that clean it for you. Buy machines that pay for more machines.</b> ' +
      'Earn enough and the company lets you dig. Dig far enough and you find out what the other thirty-seven floors were for. ' +
      'Four sections, and a proper ending.',
    kicker: 'Air quality is your primary metric. Everything else is somebody’s. You are about to find out whose.',
    cta: 'Clock in'
  };

  /* ---------------------------------------------------------------- */
  /* Tutorial: the how-to-play, shown after the prologue              */
  /* ---------------------------------------------------------------- */

  const INTRO = {
    k: 'How to play',
    t: 'Welcome to Facility D-9',
    goal: 'One rule runs the whole game: <b>turn work you do by hand into work the facility does for you.</b> ' +
      'Here is how that works in practice.',
    steps: [
      ['1. Press the button', 'The big button at the top of each tab earns you something. Press it, or tap Space.'],
      ['2. Buy a machine', 'Spend what you earn on an <b>Air Pump</b>. It earns for you, even while you are not looking, and even while the game is closed.'],
      ['3. Buy upgrades', 'Upgrades are bought once and make everything you already own better. They are usually worth more than one more machine.'],
      ['4. Watch the top bar', 'Each resource shows what you <b>make</b>, what your machines <b>use</b>, and the <b>total</b> left over. If a total goes red, something is eating it faster than you make it.'],
      ['5. Follow the goal box', 'The <b>GOAL</b> box under the top bar always tells you the one thing to do next. If you are ever unsure, do what it says.']
    ],
    footer: 'You never need to click fast. Every button in the game can be automated later on.'
  };

  /* ---------------------------------------------------------------- */
  /* Goals: one clear objective at a time, all game long              */
  /* ---------------------------------------------------------------- */

  const n = (o, k) => (o && o[k]) || 0;

  const DIRECTIVES = [
    {
      title: 'Press the air button 10 times',
      hint: 'The big button earns Credits. Press it, or tap the Space bar.',
      test: s => n(s.stats, 'clicks') >= 10,
      progress: s => [n(s.stats, 'clicks'), 10, 'presses']
    },
    {
      title: 'Buy your first Air Pump',
      hint: 'It costs 15 Credits and cleans air for you. This is the whole game in one purchase: spend what you earn on something that earns for you.',
      test: s => n(s.prod, 'airPump') >= 1
    },
    {
      title: 'Buy the Better Handle upgrade',
      hint: 'It is in the UPGRADES list further down this tab. Upgrades are bought once and never wear off — this one doubles every press of the air button, forever.',
      test: s => !!s.upg.u_lever
    },
    {
      title: 'Get to 10 Air Pumps',
      hint: 'Each pump costs a bit more than the last, so use the x10 and MAX buttons instead of clicking over and over. Ten pumps unlocks a much better machine.',
      test: s => n(s.prod, 'airPump') >= 10,
      progress: s => [n(s.prod, 'airPump'), 10, 'pumps']
    },
    {
      title: 'Buy some Carbon Scrubbers',
      hint: 'A scrubber costs more than a pump but earns about seven times as much. From here on, always check whether the newest machine is better value than the one you have been buying.',
      test: s => n(s.prod, 'scrubber') >= 5,
      progress: s => [n(s.prod, 'scrubber'), 5, 'scrubbers']
    },
    {
      title: 'Earn 10,000 Credits in total',
      hint: 'This unlocks DIGGING, the second of four sections. Everything you have ever earned counts, including money you have already spent, so just keep buying.',
      test: s => s.stage >= 2,
      progress: s => [n(s.earned, 'credits'), ENGINE.goal(10000), 'credits earned']
    },
    {
      title: 'Dig up 500 Scrap',
      hint: 'Open the EXCAVATION tab and press its button. Scrap pays for everything down here. Buy Digging Rigs so it comes in on its own.',
      test: s => n(s.earned, 'scrap') >= ENGINE.goal(500),
      progress: s => [n(s.earned, 'scrap'), ENGINE.goal(500), 'scrap dug']
    },
    {
      title: 'Get to 10 Digging Rigs',
      hint: 'Ten rigs unlocks the Deep Drill, which goes down about seven times faster. Depth is what opens the rest of the game.',
      test: s => n(s.prod, 'rig') >= 10,
      progress: s => [n(s.prod, 'rig'), 10, 'rigs']
    },
    {
      title: 'Build 5 Deep Drills',
      hint: 'Drills give you depth, and depth is the key to everything that follows. Five of them also unlocks the copper line, which you will need before the next section.',
      test: s => n(s.prod, 'drill') >= 5,
      progress: s => [n(s.prod, 'drill'), 5, 'drills']
    },
    {
      title: 'Make your first Alloy',
      hint: 'Buy Copper Sorters and Iron Sorters from their own sections, then a Furnace. The furnace melts both metals together. It only runs as fast as whichever metal you have least of — if it says "Slowed down", buy more sorters.',
      test: s => n(s.earned, 'alloy') >= 1
    },
    {
      title: 'Dig to 5,000 metres, and make some Alloy',
      hint: 'Watch the depth bar at the top of the EXCAVATION tab — more drills dig faster, and the Ground Scanner upgrade triples your speed. You also need a Furnace running, because everything in the next section is bought with alloy.',
      test: s => s.stage >= 3,
      progress: s => [s.depth, 5000, 'metres']
    },
    {
      title: 'Collect 500 Strange Energy',
      hint: 'Press the button on the ANOMALY tab, and buy Energy Taps with the alloy your furnaces make. If you have no alloy yet, go back to EXCAVATION and build more sorters and a Furnace first.',
      test: s => n(s.earned, 'ae') >= ENGINE.goal(500),
      progress: s => [n(s.earned, 'ae'), ENGINE.goal(500), 'energy collected']
    },
    {
      title: 'Build a Fragment Sifter',
      hint: 'Sifters are the only way to get Ruin Fragments — you cannot find them by pressing the button. You need 4 Deep Taps first, and 6 Energy Taps before those. Fragments come in slowly, so get sifters running early and buy Finer Mesh as soon as you can.',
      test: s => n(s.prod, 'sieve') >= 1
    },
    {
      title: 'Research Find Its Rhythm',
      hint: 'Buy Study The Core first, then this one. It multiplies all your depth by 2.5 and unlocks the Changed Drill, which digs two hundred times faster than a normal one. You need both to reach the centre of the planet.',
      test: s => !!s.upg.r_harmonic
    },
    {
      title: 'Reach the centre of the planet',
      hint: 'That is 6,371 kilometres down. Build Changed Drills, and buy Tuned Drilling when you can afford it. The depth bar shows how far you have left.',
      test: s => s.stage >= 4,
      progress: s => [s.depth, 6371000, 'metres']
    },
    {
      title: 'Collect 5,000 Planet Heat',
      hint: 'Heat Wells turn Strange Energy and alloy into Planet Heat. Crust Engines then make heat out of heat, so this section soon pays for itself.',
      test: s => n(s.earned, 'flux') >= ENGINE.goal(5000),
      progress: s => [n(s.earned, 'flux'), ENGINE.goal(5000), 'heat collected']
    },
    {
      title: 'Buy LIGHT THE SKY',
      hint: 'It costs 12 million Planet Heat and opens the final section. Get the Trading Desk upgrade on the way — it makes your old credit income matter again.',
      test: s => !!s.flags.ignition,
      progress: s => [n(s.res, 'flux'), ENGINE.upgradeCost(ENGINE.byUpgrade.u_ignition).flux, 'heat saved']
    },
    {
      title: 'Build 12 Star Shells',
      hint: 'Space Mirrors give you Star Matter; twelve of them unlock the Star Shell. Star Shells then unlock Seed Ships, which are the strongest thing in the game.',
      test: s => n(s.prod, 'dyson') >= 12,
      progress: s => [n(s.prod, 'dyson'), 12, 'star shells']
    },
    {
      title: 'Build THE LAST MACHINE',
      hint: 'It needs 40 billion Star Matter. Keep buying Seed Ships and Branch Offices — both make everything else better, so they pay for themselves quickly.',
      test: s => !!s.flags.continuity,
      progress: s => [n(s.res, 'mass'), ENGINE.upgradeCost(ENGINE.byUpgrade.u_continuity).mass, 'star matter']
    },
    {
      title: 'The shift continues',
      hint: 'You have finished the game. There is nothing left to unlock — keep building if you want to watch the numbers climb.',
      test: null
    }
  ];

  /* ---------------------------------------------------------------- */
  /* What a new thing does, in plain terms                            */
  /* ---------------------------------------------------------------- */

  const INTROS = {
    /* producers */
    airPump: 'Your first machine. It earns for you, so money comes in even when you are not pressing anything.',
    scrubber: 'Costs about 27 times a pump but earns 7 times as much. Still worth it, because its price starts low again and climbs from there.',
    drone: 'Six times a scrubber. By now the button you started with barely matters — your machines are doing the work.',
    ledger: 'The best credit machine in the game. Credits stay useful right to the end: Branch Offices later cost billions of them.',
    rig: 'Digs for you. Gives scrap to spend down here, plus a little depth, which is what unlocks the next two sections.',
    drill: 'Seven times a rig’s depth. Depth matters more than scrap, so build these as fast as you can afford them.',
    cuSep: 'The start of the copper line, in its own section below. Nothing else makes copper, and your furnaces will need it.',
    cuCell: 'Five times a copper sorter. Each metal line has three machines, each much better than the last.',
    cuRefine: 'Six times a froth cell, and the top of the copper line.',
    feSep: 'The start of the iron line. Keep it roughly level with your copper, or the furnace will sit half idle.',
    feDrum: 'Five times an iron sorter.',
    feBlast: 'Six times a magnetic drum, and the top of the iron line.',
    smelter: 'Your first machine that uses things up. It eats copper and iron and makes alloy. It has an ON/OFF switch — turn it off whenever you would rather keep the metal.',
    uplink: 'Turns spare scrap back into credits. Your air machines cannot keep up any more; this is what replaces them. It also has an ON/OFF switch.',
    conveyor: 'Not a machine so much as a boost: each belt makes every digging machine 7% better, and they stack on top of each other.',
    resonator: 'Bought with the alloy your furnaces make. Your old workshop is now what pays for this whole section.',
    tendril: 'Ten times an energy tap. Strange Energy buys everything down here, so these are the backbone of the section.',
    sieve: 'The only source of Ruin Fragments in the game — pressing the button will never find one. Fragments pay for Research, and they come in slowly, so build sifters as soon as you can.',
    grafted: 'Digs two hundred times faster than a normal drill. This is how you reach the centre of the planet — nothing else is close.',
    lattice: 'Your biggest source of Strange Energy, and what pays for the next section.',
    mantleTap: 'Turns Strange Energy and alloy into Planet Heat. Every machine you have built so far feeds into this one.',
    litho: 'Twelve times a heat well, and you buy it with heat. From here the section grows on its own.',
    loom: 'Sixteen times a crust engine. You need a lot of these to afford LIGHT THE SKY.',
    mirror: 'Gives you Star Matter, the last resource in the game. Twelve mirrors unlock the Star Shell.',
    dyson: 'Eighty times a space mirror, and twelve of them unlock Seed Ships.',
    acq: 'Bought with credits — the money from the first ten minutes of the game. Each one makes everything 10% better, and they stack.',
    seed: 'Each one makes everything you own 50% better, and they stack. Nothing else comes close. Buy these first.',

    /* upgrades worth explaining beyond their own description */
    pressVent: 'This is the one that frees your finger. Buy one and the button presses itself once a second, forever — buy more and it presses faster. Every section has its own version.',
    pressDig: 'Same idea as the Button Presser upstairs. One press per second each, and they stack.',
    pressProbe: 'One touch per second each, and they stack. It will never find a fragment, though — that is Sifters only.',
    pressTap: 'One draw per second each, and they stack.',
    u_fluxcore: 'The important word is "same". Your furnaces make three times the alloy without eating any more copper or iron, so your metal lines go three times further.',
    u_standby: 'Worth buying before you close the game for a while. It doubles what you keep and triples how long you keep earning for.',
    u_seismic: 'Depth decides when the next two sections open, so tripling it is worth much more than it sounds.',
    u_sift: 'Fragments are the slowest thing in the game. This is the single best way to speed Research up.',
    u_legacy: 'Links your very first money-making machines into the newest system, so nothing you built is ever wasted.',
    u_ignition: 'This is a section unlock, not a normal upgrade. It opens the last part of the game and the Star Matter resource.',
    u_continuity: 'This finishes the game. You can keep playing afterwards if you want.',

    /* research */
    r_tissue: 'The first research. Fragments only come from Sifters and they come slowly, so spend them in order, top to bottom.',
    r_harmonic: 'The one worth rushing: it unlocks the Changed Drill, which is how you reach the centre of the planet.',
    r_autonomic: 'Every automatic button now fires four times a second instead of once. Affects all of them at once.',
    r_cognition: 'Raises absolutely everything by 60%, including machines you have not unlocked yet.'
  };

  /* Full-screen explanations at the four big moments. */
  const BRIEFINGS = {
    m_stage2: {
      k: 'New section',
      t: 'You can dig now',
      lead: 'This is the second of four sections. Keep your air machines — nothing you built stops being useful.',
      items: [
        ['A new tab, with its own button', 'The EXCAVATION tab has its own button at the top, and its own colour. Each tab works the same way: a button, then machines, then upgrades.'],
        ['A new currency: Scrap', 'Scrap buys everything in the digging tab. Credits still buy air upgrades, and later a machine called the Scrap Seller turns spare scrap back into credits.'],
        ['A new number: Depth', 'Shown in the bar at the top of the digging tab. Drills push it down. Depth, not money, is what unlocks the last two sections.'],
        ['Copper, iron, and machines that use things up', 'Digging unlocks two metal lines, each in its own section. A Furnace then eats copper and iron to make alloy — it runs only as fast as whichever metal you have least of, and you can switch it off whenever you want to keep the metal instead.']
      ]
    },
    m_stage3: {
      k: 'New section',
      t: 'There is something down here',
      lead: 'The drill broke into a cave that should not exist. The game treats what is in it as a resource, and so should you.',
      items: [
        ['Strange Energy', 'Bought with the alloy your furnaces make, and spent on everything in this tab. Your old workshop is now a supply line.'],
        ['Ruin Fragments come only from Sifters', 'You cannot find fragments by pressing the button, and the automatic presser will not find them either. The Fragment Sifter is the only source, so building sifters is what makes Research possible at all.'],
        ['Research is slow and steady', 'Each one is a solid boost rather than a jackpot — more energy, more depth, better old machines. They unlock in order, cheapest first.'],
        ['The Changed Drill', 'Unlocked by the second research. It digs two hundred times faster than a normal drill, which is what gets you to the centre of the planet.']
      ]
    },
    m_core: {
      k: 'New section',
      t: 'You reached the centre of the planet',
      lead: 'The facility now works at planet scale. Everything you have built so far feeds into this last stretch.',
      items: [
        ['Planet Heat', 'Heat Wells turn Strange Energy and alloy into heat. Crust Engines then make heat out of heat, so this section grows on its own once it is started.'],
        ['Your old credits matter again', 'The Trading Desk upgrade multiplies credit income ten thousand times, and Branch Offices cost billions of credits while making everything you own better.'],
        ['The next unlock is a purchase', 'LIGHT THE SKY costs 12 million heat. It is a section unlock rather than a normal upgrade, and it opens the final resource.'],
        ['Depth is finished', 'The depth number stops mattering here. Nothing else is locked behind it.']
      ]
    },
    m_cosmic: {
      k: 'Final section',
      t: 'The facility has left the planet',
      lead: 'This is the last set of machines in the game. From here the numbers get very large, very quickly.',
      items: [
        ['A new tab: SPACE', 'Everything above the planet has moved into its own tab, in its own colour. EXPANSION keeps Planet Heat and the machines that make it; SPACE holds Star Matter and everything that runs on it.'],
        ['Star Matter', 'Space Mirrors collect it. Twelve mirrors unlock Star Shells, which collect eighty times as much.'],
        ['Boosts that stack', 'Seed Ships make everything 50% better each, and they stack on top of each other. Branch Offices do the same at 10%. These beat any single machine by a long way.'],
        ['Old machines, new numbers', 'Backwards Smelting multiplies your copper, iron and furnace machines by a thousand. The lines you built hours ago are still carrying you.'],
        ['The ending', 'THE LAST MACHINE needs 40 billion Star Matter. Building it finishes the game, and you can keep playing afterwards.']
      ]
    }
  };

  return {
    RESOURCES, SECTION_COLORS, DEPTH_ICON, CONTACT,
    ACTIONS, PRODUCERS, UPGRADES, RESEARCH, TABS,
    DOCS, MILESTONES, ENDING, BOOT_LOG, DEPTH_MARKS,
    MODES, PROLOGUE, INTRO, DIRECTIVES, INTROS, BRIEFINGS,
    STAGE_NAMES: { 1: 'Maintenance', 2: 'Digging', 3: 'Anomaly', 4: 'Expansion' },
    START_DOCS: ['arc_induction']
  };
})();
