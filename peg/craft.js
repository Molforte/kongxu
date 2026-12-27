const boards = ["单面独立焊盘", "双面金属化孔", "双面非金属化孔"],
  permissions = ["仅背面", "允许正面绝缘跨线", "双面走线 · 金属化孔换面"],
  goals = ["易焊优先", "少飞线", "正面整洁", "短线优先"];
function policy(q) {
  return (
    q.rules ?? {
      board: 0,
      side: q.manual.concat(q.auto).some((w) => w.top) ? 1 : 0,
      goal: 0,
      tin: true,
    }
  );
}
function checkRules(q) {
  const r = policy(q);
  if (
    ![r.board, r.side, r.goal].every(Number.isInteger) ||
    !boards[r.board] ||
    !permissions[r.side] ||
    !goals[r.goal] ||
    typeof r.tin !== "boolean" ||
    (r.side === 2 && r.board !== 1)
  )
    throw Error("板材与走线许可不匹配");
  for (const w of q.manual.concat(q.auto)) {
    if ((w.top && !r.side) || (w.via && (!w.top || r.side !== 2)))
      throw Error("请先恢复背面走线");
  }
}
const spanMM = (w) =>
  w.points
    .slice(1)
    .reduce(
      (d, p, i) => d + Math.hypot(p[0] - w.points[i][0], p[1] - w.points[i][1]),
      0,
    );
function tinLink(w) {
  return !w.jump && w.points.length === 2 && spanMM(w) === 1;
}
function stats(q) {
  const lines = q.manual.concat(q.auto),
    counts = new Map();
  let tin = 0,
    front = 0,
    jump = 0,
    long = 0,
    length = 0;
  for (const w of lines) {
    const d = spanMM(w);
    if (tinLink(w) && policy(q).tin) tin++;
    if (w.top) front++;
    if (w.jump) jump++;
    else if (d > 5 || w.points.length > 2) long++;
    length += d;
    for (const p of [w.points[0], w.points.at(-1)])
      counts.set(String(p), (counts.get(String(p)) || 0) + 1);
  }
  return {
    tin,
    jump,
    front,
    long,
    length: Math.round(length * 2.54),
    crowd: [...counts]
      .filter(([k, n]) => n > 2)
      .map(([k]) => k.split(",").map(Number)),
  };
}
function report(q) {
  const s = stats(q);
  return `锡桥候选 ${s.tin} · 绝缘 ${s.jump} · 正面 ${s.front} · 长或折弯裸线 ${s.long} · 三线以上共孔 ${s.crowd.length} · 平面跨度 ${s.length} mm`;
}
// Grow a tree on physical pins, not intermediate pads. Keep bare spans straight and short.
function craft(q) {
  const r = policy(q),
    lines = [],
    groups = new Map(),
    used = new Set(),
    degree = new Map();
  for (const p of q.parts)
    p.pins.forEach(([x, y], i) => {
      const pt = [x + p.x, y + p.y],
        n = p.nets[i];
      used.add(String(pt));
      if (!n) return;
      if (!groups.has(n)) groups.set(n, []);
      groups.get(n).push(pt);
    });
  const easy = r.goal === 0,
    limit = [5, 8, 5, 5][r.goal],
    discount = [3, 16, 2, 0][r.goal];
  const sorted = [...groups].sort((a, b) => a[1].length - b[1].length);
  for (const [net, pins] of sorted) {
    if (pins.length > 400) throw Error("单网络超过 400 脚，请拆分工程");
    const tree = [pins[0]],
      rest = pins.slice(1);
    while (rest.length) {
      let best = null;
      for (const a of tree)
        for (const c of rest) {
          const dx = c[0] - a[0],
            dy = c[1] - a[1],
            d = Math.hypot(dx, dy),
            load = degree.get(a) || 0;
          let bare = (!dx || !dy) && d <= limit;
          if (bare)
            for (let j = 1; j < d; j++)
              if (
                used.has(
                  `${a[0] + j * Math.sign(dx)},${a[1] + j * Math.sign(dy)}`,
                )
              ) {
                bare = false;
                break;
              }
          const score =
            d -
            (bare ? discount : 0) -
            (bare && d === 1 && r.tin && r.goal !== 3 ? 3 : 0) +
            (easy && load >= 2 ? 20 * (load - 1) : 0);
          if (!best || score < best.score)
            best = { a, c, score, bare, dx, dy, d };
        }
      const { a, c, bare, dx, dy, d } = best;
      lines.push({ net, points: [a, c], jump: !bare });
      if (bare)
        for (let j = 1; j < d; j++)
          used.add(`${a[0] + j * Math.sign(dx)},${a[1] + j * Math.sign(dy)}`);
      degree.set(a, (degree.get(a) || 0) + 1);
      degree.set(c, 1);
      tree.push(c);
      rest.splice(rest.indexOf(c), 1);
    }
  }
  return lines;
}
function planCraft(q) {
  const lines = craft(q),
    trial = { ...q, manual: [], auto: lines },
    r = policy(q);
  if (r.side && r.goal === 0) {
    const cross = (a, c, p) =>
      (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
    for (const [i, path] of topPlan(trial)) {
      const w = lines[i],
        [a, c] = w.points;
      const hits = lines.filter((v) => {
        const [u, t] = v.points;
        return (
          !v.top &&
          cross(a, c, u) * cross(a, c, t) < 0 &&
          cross(u, t, a) * cross(u, t, c) < 0
        );
      }).length;
      if (hits >= (r.side === 2 ? 6 : 4)) {
        w.top = path;
        if (r.side === 2) w.via = true;
      }
    }
  }
  if (routeBoard({ ...q, manual: lines }).length)
    throw Error("试排连通性检查失败");
  return lines;
}
function ordered() {
  return wires()
    .map((w, i) => ({ w, i }))
    .sort((a, b) => rank(a.w) - rank(b.w) || spanMM(a.w) - spanMM(b.w));
}
function rank(w) {
  return tinLink(w) ? 0 : !w.jump ? 1 : w.top ? 3 : 2;
}
function setup() {
  const r = policy(b);
  $("material").value = r.board;
  $("permit").value = r.side;
  $("priority").value = r.goal;
  $("tin").checked = r.tin;
  $("material").onchange();
  $("settings").showModal();
}
if (typeof module !== "undefined")
  module.exports = { planCraft, checkRules, stats };
function initCraft() {
  for (const [id, labels] of [
    ["material", boards],
    ["permit", permissions],
    ["priority", goals],
  ])
    labels.forEach((s, i) => $(id).add(new Option(s, i)));
  $("material").onchange = () => {
    const el = $("permit");
    el.options[2].disabled = $("material").value !== "1";
    if (el.options[2].disabled && el.value === "2") el.value = "1";
  };
  actions.settingsOpen = setup;
  actions.settingsClose = () => $("settings").close();
  actions.applyRules = () => {
    const rules = {
      board: +$("material").value,
      side: +$("permit").value,
      goal: +$("priority").value,
      tin: $("tin").checked,
    };
    const conflict = wires().some(
      (w) => w.top && (!rules.side || (w.via && rules.side !== 2)),
    );
    if (conflict && !confirm("新许可不支持当前跨线，恢复至背面再保存？"))
      return;
    if (
      change(
        () => {
          b.rules = rules;
          if (conflict)
            for (const w of wires()) {
              delete w.top;
              delete w.via;
            }
        },
        "设置已保存，现有线路不会自动重排",
        false,
      )
    )
      $("settings").close();
  };
  actions.replan = () => {
    try {
      const auto = planCraft(b),
        q = { ...b, auto, manual: [] };
      if (!auto.length) return msg("请先指定至少两个同网引脚");
      if (
        !confirm(
          `${goals[policy(b).goal]} · 保留元件孔位\n原图：${report(b)}\n试排：${report(q)}\n将替换全部接线，包括手工线。已焊板不要套用。继续？`,
        )
      )
        return;
      if (
        change(
          () => {
            b = q;
          },
          "试排已应用，可撤销",
          false,
        )
      ) {
        tab = 2;
        flip = true;
        render();
      }
    } catch (e) {
      msg(e.message);
    }
  };
}
