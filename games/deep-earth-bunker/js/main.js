/* ========================================================================
   main.js — boot sequence, simulation loop and autosave.
   ===================================================================== */

(() => {
  'use strict';

  const E = ENGINE;

  const TICK_MS = 125;        // simulation / refresh cadence
  const AUTOSAVE_MS = 10000;

  let uiReady = false;
  const buffered = [];

  /* --- boot ------------------------------------------------------- */

  E.on('log', e => { if (!uiReady) buffered.push(e); });

  const report = E.start();

  const mount = document.getElementById('app');
  UI.boot(mount);
  uiReady = true;
  buffered.forEach(e => UI.pushLog(e.text, e.kind));

  E.checkMilestones();
  UI.render(true);

  /* Every load opens on the title screen. Continuing shows the standby
     report; starting fresh runs the opening instead. */
  UI.showMenu({ report: report });

  /* --- simulation loop -------------------------------------------- */

  let last = Date.now();

  setInterval(() => {
    const now = Date.now();
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) return;

    if (dt > 2) {
      /* the tab was throttled or asleep: catch up in slices so that
         recipes throttle on real input availability. Not counted as time
         spent on the shift, because you were not here for it. */
      E.simulate(Math.min(dt, E.mult().offCap), Math.min(120, Math.ceil(dt)));
    } else {
      E.tick(dt, true);
    }
    E.checkMilestones();
    UI.render();
  }, TICK_MS);

  /* --- autosave --------------------------------------------------- */

  setInterval(() => { E.save(); }, AUTOSAVE_MS);

  const flush = () => { E.save(); };
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  /* The message panel only reports things that actually happened —
     purchases, unlocks, goals, depth landmarks and story beats. Nothing
     is posted on a timer. */
})();
