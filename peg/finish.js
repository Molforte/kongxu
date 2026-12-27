// Retrofit existing jumpers without changing endpoint assignments or wire order.
function shortBridges(board, limit = 5) {
  const lines = board.manual.concat(board.auto),
    occupied = new Set(),
    result = [];
  board.parts.forEach((p) =>
    p.pins.forEach(([x, y]) => occupied.add(`${x + p.x},${y + p.y}`)),
  );
  function middle(a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    return Array.from(
      { length: Math.max(Math.abs(dx), Math.abs(dy)) - 1 },
      (_, i) => [
        a[0] + Math.sign(dx) * (i + 1),
        a[1] + Math.sign(dy) * (i + 1),
      ],
    );
  }
  lines.forEach((w) =>
    w.points.forEach((pt, i) => {
      occupied.add(String(pt));
      if (i && !w.jump)
        middle(w.points[i - 1], pt).forEach((q) => occupied.add(String(q)));
    }),
  );
  lines.forEach((w, i) => {
    if (!w.jump || w.top || w.points.length !== 2) return;
    const [a, b] = w.points,
      dx = Math.abs(a[0] - b[0]),
      dy = Math.abs(a[1] - b[1]);
    if (dx * dy || dx + dy > limit || dx + dy === 0) return;
    const holes = middle(a, b);
    if (holes.some((q) => occupied.has(String(q)))) return;
    holes.forEach((q) => occupied.add(String(q)));
    result.push(i);
  });
  return result;
}
if (typeof module !== "undefined") module.exports = { shortBridges };
function wireInk(w) {
  return color(w.net);
}
let focused = null;
function choosePart(i) {
  sel = i;
  focused = b.parts[i]?.id ?? null;
  net = "";
  step = -1;
  msg(focused ? `${focused} · ${b.parts[i].label}` : "点引脚高亮网络");
}
function lineOpacity(w, i) {
  if (step >= 0) return i === step ? 1 : 0.12;
  if (net) return w.net === net ? 1 : 0.15;
  if (focused) return b.parts[sel]?.nets.includes(w.net) ? 1 : 0.15;
  return 1;
}
function wireType(w) {
  if (w.via) return "金属化换面";
  if (tinLink(w)) return policy(b).tin ? "相邻锡桥" : "余脚短桥";
  if (w.top) return "正面跨线";
  if (w.jump) return "绝缘";
  if (w.points.length !== 2) return "裸线";
  const [[x, y], [u, v]] = w.points;
  const d = Math.abs(x - u) + Math.abs(y - v);
  return d === 1 ? "短桥" : d <= 5 ? `贴板跨 ${d} 格` : "裸线";
}
function wireCurve(w, i) {
  const [a, b] = w.points;
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = Math.hypot(dx, dy) || 1;
  let bend = Math.min(0.65, l * 0.085) * (i % 2 ? 1 : -1);
  if (/^DIG[123]$/.test(w.net) && l > 6)
    bend = [0, 2.9, 1.35, -0.8][+w.net.slice(-1)];
  if (w.net === "VCC" && a[1] === 19 && b[1] === 19) bend = 0.65;
  if (w.net === "P1.3" && a[1] === 18 && b[1] === 18) bend = -0.65;
  if (w.net === "GND" && a[0] === 0 && b[0] === 0) bend = -0.28;
  if (w.net === "GND" && a[1] === 36 && b[1] === 36) bend = -0.62;
  if (w.net === "GND" && a[1] === 22 && b[1] === 22) bend = -0.65;
  const c1 = [
    a[0] + dx * 0.16 - (bend * dy) / l,
    a[1] + dy * 0.16 + (bend * dx) / l,
  ];
  const c2 = [
    b[0] - dx * 0.16 - (bend * dy) / l,
    b[1] - dy * 0.16 + (bend * dx) / l,
  ];
  return [[a[0], a[1]], c1, c2, [b[0], b[1]]];
}
