// Single-sided board: one continuous insulated wire. No electrical vias.
function topPlan(board, propose = true) {
  const lines = board.manual.concat(board.auto),
    blocked = new Set(),
    bottom = new Set(),
    plans = [];
  const dist = ([x, y], [u, v]) => Math.abs(x - u) + Math.abs(y - v);
  function span(a, b) {
    const d = dist(a, b);
    if (a[0] !== b[0] && a[1] !== b[1]) throw Error("跨线须沿行列走线");
    return Array.from({ length: d + 1 }, (_, j) =>
      a.map((x, i) => x + j * Math.sign(b[i] - x)),
    );
  }
  for (const p of board.parts) {
    const xs = p.pins.map((a) => a[0] + p.x),
      ys = p.pins.map((a) => a[1] + p.y);
    const dx = p.label === "5631BS" ? 6 : /^BUZZ/.test(p.id) ? 3 : 1,
      dy = /^BUZZ/.test(p.id) ? 3 : 1;
    for (let x = Math.min(...xs) - dx; x <= Math.max(...xs) + dx; x++)
      for (let y = Math.min(...ys) - dy; y <= Math.max(...ys) + dy; y++)
        blocked.add(`${x},${y}`);
    xs.forEach((x, i) => bottom.add(`${x},${ys[i]}`));
  }
  for (const w of lines)
    w.points.forEach((q, i) => {
      bottom.add(String(q));
      if (i && !w.jump)
        span(w.points[i - 1], q).forEach((r) => bottom.add(String(r)));
    });
  const valid = (q) =>
    Array.isArray(q) &&
    q.length === 2 &&
    q.every(
      (n, i) => Number.isInteger(n) && n >= 0 && n < (i ? board.h : board.w),
    );
  function check(w, path, commit) {
    if (
      !w.jump ||
      !Array.isArray(path) ||
      ![2, 3].includes(path.length) ||
      !path.every(valid)
    )
      return false;
    const [a, b] = w.points,
      u = path[0],
      v = path.at(-1);
    if (dist(a, u) !== 2 || dist(b, v) !== 2 || dist(u, v) < 3) return false;
    const tails = [...span(a, u).slice(1), ...span(b, v).slice(1)],
      top = span(u, path[1]);
    if (path.length === 3) top.push(...span(path[1], v).slice(1));
    if (
      new Set(tails.map(String)).size !== 4 ||
      tails.some((q) => bottom.has(String(q))) ||
      top.some((q) => blocked.has(String(q))) ||
      new Set(top.map(String)).size !== top.length
    )
      return false;
    if (commit) {
      tails.forEach((q) => bottom.add(String(q)));
      top.forEach((q) => blocked.add(String(q)));
    }
    return true;
  }
  for (const w of lines)
    if (w.top && !check(w, w.top, true))
      throw Error("正面跨线与孔位冲突，请先恢复背面走线");
  if (!propose) return plans;
  const ends = ([x, y]) =>
    [
      [x + 2, y],
      [x - 2, y],
      [x, y + 2],
      [x, y - 2],
    ].filter(
      (q) => valid(q) && !blocked.has(String(q)) && !bottom.has(String(q)),
    );
  lines.forEach((w, i) => {
    if (!w.jump || w.top) return;
    const [a, b] = w.points,
      d = dist(a, b);
    if (d < 9) return;
    let best,
      cost = Infinity;
    for (const u of ends(a))
      for (const v of ends(b)) {
        const len = dist(u, v);
        if (len + 4 > d + 2) continue;
        const paths =
          u[0] === v[0] || u[1] === v[1]
            ? [[u, v]]
            : [
                [u, [u[0], v[1]], v],
                [u, [v[0], u[1]], v],
              ];
        for (const path of paths) {
          const score = len + path.length * 3;
          if (score < cost && check(w, path, false)) {
            best = path;
            cost = score;
          }
        }
      }
    if (best) {
      check(w, best, true);
      plans.push([i, best]);
    }
  });
  return plans;
}
function routeLabel(w) {
  if(w.via)return `${loc(w.points[0])} → 背面接 ${loc(w.top[0])} → 正面绝缘 ${w.top.map(loc).join(' → ')} → 背面接 ${loc(w.points[1])}（换面孔两面焊）`;
  return w.top
    ? `${loc(w.points[0])} → 穿前 ${w.top.map(loc).join(" → ")} 穿回 → ${loc(w.points[1])}`
    : w.points.map(loc).join(" → ");
}
if (typeof module !== "undefined") module.exports = { topPlan };
