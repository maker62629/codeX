/* ========================================================================
   format.js — readable formatting for very large numbers, depths and time.
   ===================================================================== */

const FMT = (() => {
  'use strict';

  const SUFFIX = [
    '', 'K', 'M', 'B', 'T',
    'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No',
    'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid', 'Sxd', 'Spd', 'Ocd', 'Nod',
    'Vg'
  ];

  function trim(str) {
    return str.indexOf('.') === -1 ? str : str.replace(/\.?0+$/, '');
  }

  /** Compact number: 942 · 1.42K · 3.07M · 1.20e34 */
  function n(v) {
    if (v == null || !isFinite(v)) return v > 0 ? '∞' : '0';
    if (v < 0) return '-' + n(-v);
    if (v === 0) return '0';
    if (v < 0.01) return trim(v.toPrecision(2));
    if (v < 1) return trim(v.toFixed(2));
    if (v < 1000) {
      if (v < 10) return trim(v.toFixed(2));
      if (v < 100) return trim(v.toFixed(1));
      return String(Math.floor(v));
    }
    const tier = Math.floor(Math.log10(v) / 3);
    if (tier >= SUFFIX.length) {
      const exp = v.toExponential(2).split('e');
      return exp[0] + '×10' + sup(parseInt(exp[1], 10));
    }
    const scaled = v / Math.pow(1000, tier);
    const digits = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
    return scaled.toFixed(digits) + SUFFIX[tier];
  }

  const SUPS = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sup(num) {
    return String(num).split('').map(ch => SUPS[ch] || ch).join('');
  }

  /** Whole-number count with thousands separators. */
  function int(v) {
    if (!isFinite(v)) return '∞';
    if (v >= 1e15) return n(v);
    return Math.floor(v).toLocaleString('en-US');
  }

  /** Per-second rate, signed. */
  function rate(v) {
    if (Math.abs(v) < 1e-9) return '0/s';
    return (v > 0 ? '+' : '−') + n(Math.abs(v)) + '/s';
  }

  /** Depth in metres, switching to kilometres past a kilometre. */
  function depth(metres) {
    if (metres < 1000) return Math.floor(metres) + ' m';
    const km = metres / 1000;
    if (km < 1e9) return int(km) + ' km';
    return n(km) + ' km';
  }

  /** Durations: 41s · 12m 04s · 3h 22m · 2d 06h */
  function time(seconds) {
    const t = Math.max(0, Math.floor(seconds));
    const d = Math.floor(t / 86400);
    const h = Math.floor(t % 86400 / 3600);
    const mn = Math.floor(t % 3600 / 60);
    const sc = t % 60;
    if (d) return d + 'd ' + pad(h) + 'h';
    if (h) return h + 'h ' + pad(mn) + 'm';
    if (mn) return mn + 'm ' + pad(sc) + 's';
    return sc + 's';
  }

  function pad(v) { return v < 10 ? '0' + v : String(v); }

  /** Running shift timer: HH:MM:SS, fixed width so it does not jitter. */
  function clock(seconds) {
    const t = Math.max(0, Math.floor(seconds));
    return pad(Math.floor(t / 3600)) + ':' + pad(Math.floor(t % 3600 / 60)) + ':' + pad(t % 60);
  }

  /** Terminal clock stamp for log entries. */
  function stamp(date) {
    const d = date || new Date();
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  /** Multiplier badge: ×2 · ×2.5 · ×10,000 */
  function x(v) {
    if (v >= 1000) return '×' + int(v);
    return '×' + trim(v.toFixed(2));
  }

  return { n, int, rate, depth, time, clock, stamp, x, sup };
})();
