// Alert feed and game log. k: '' amber, 'r' red, 'g' green, 'b' blue
export function alert(st, k, txt, sub = '', o = {}) {
  const a = { id: ++st.nextAlert, t: st.time, k, txt, sub, ...o };
  st.alerts.push(a);
  if (st.alerts.length > 40) st.alerts.splice(0, st.alerts.length - 40);
  logLine(st, k, txt + (sub ? ' — ' + sub : ''));
  return a;
}
export function logLine(st, k, txt) {
  st.log.push({ t: st.time, k, txt });
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
}
export function fx(st, f) { st.fx.push(f); if (st.fx.length > 600) st.fx.splice(0, st.fx.length - 600); }
export function sfx(st, k, x, y, arena = 'base', vol = 1) { if (st.sfx.length < 80) st.sfx.push({ k, x, y, arena, vol }); }
