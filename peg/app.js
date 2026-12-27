"use strict";
const $ = (id) => document.getElementById(id),
  svg = $("board"),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const seq = (n) => Array.from({ length: n }, (_, i) => i),
  dip = (n, d) => seq(n).map((i) => (i < n / 2 ? [0, i] : [d, n - i - 1]));
const part = (id, label, x, y, pins, nets) => ({
  id,
  label,
  x,
  y,
  pins,
  nets,
  locked: false,
  group: "",
});
let b = {
  w: 26,
  h: 16,
  manual: [],
  auto: [],
  parts: [
    part("U1", "NE555", 10, 6, dip(8, 3), [
      "GND",
      "T",
      "OUT",
      "VCC",
      "CTRL",
      "T",
      "DIS",
      "VCC",
    ]),
    part(
      "J1",
      "5V",
      2,
      3,
      [
        [0, 0],
        [0, 1],
      ],
      ["VCC", "GND"],
    ),
    part(
      "R1",
      "10k",
      7,
      2,
      [
        [0, 0],
        [4, 0],
      ],
      ["VCC", "DIS"],
    ),
    part(
      "R2",
      "47k",
      15,
      2,
      [
        [0, 0],
        [4, 0],
      ],
      ["DIS", "T"],
    ),
    part(
      "C1",
      "10µF",
      18,
      7,
      [
        [0, 0],
        [0, 2],
      ],
      ["T", "GND"],
    ),
    part(
      "C2",
      "10nF",
      13,
      13,
      [
        [0, 0],
        [2, 0],
      ],
      ["CTRL", "GND"],
    ),
    part(
      "R3",
      "1k",
      4,
      9,
      [
        [0, 0],
        [0, 4],
      ],
      ["OUT", "LED"],
    ),
    part(
      "D1",
      "LED",
      8,
      13,
      [
        [0, 0],
        [1, 0],
      ],
      ["LED", "GND"],
    ),
  ],
};
let sel = 0,
  tab = 0,
  net = "",
  flip = false,
  z = 1,
  pan = [0, 0],
  mode = "",
  start = null,
  stack = [],
  cursor = null,
  step = -1;
const wires = () => b.manual.concat(b.auto),
  nets = () => [...new Set(b.parts.flatMap((p) => p.nets).filter(Boolean))],
  color = (n) =>
    n === "VCC"
      ? "#ff766d"
      : n === "GND"
        ? "#d4e1ec"
        : ["#ffb961", "#69e8ee", "#ff8eae", "#b5a4ff", "#bef280", "#f5ef91"][
            nets().indexOf(n) % 6
          ] || "#fff";
const loc = (pt) => pt.map((v) => String(v + 1).padStart(2, "0")).join("-"),
  X = (x) => (flip ? b.w - 1 - x : x),
  msg = (t) => ($("status").textContent = t);
function validate() {
  if (
    ![b.w, b.h].every((n) => Number.isInteger(n) && n >= 2 && n <= 150) ||
    !Array.isArray(b.parts) ||
    !Array.isArray(b.manual) ||
    !Array.isArray(b.auto)
  )
    throw Error("工程格式错误或尺寸不在 2–150 孔");
  const ids = new Set();
  for (const p of b.parts) {
    if (
      !p.id ||
      ids.has(p.id) ||
      !Array.isArray(p.pins) ||
      !p.pins.length ||
      !Array.isArray(p.nets) ||
      p.nets.length !== p.pins.length ||
      ![p.id, p.label, ...p.nets].every((s) => typeof s === "string") ||
      !p.pins.every(
        (a) =>
          Array.isArray(a) &&
          a.length === 2 &&
          a.every((n) => Number.isInteger(n) && n >= 0),
      ) ||
      new Set(p.pins.map(String)).size !== p.pins.length
    )
      throw Error("请检查位号、脚位和网络");
    ids.add(p.id);
  }
  const problem = checkLayout(b);
  if (problem) throw Error(problem);
  for (const w of wires())
    if (
      !nets().includes(w.net) ||
      typeof w.jump !== "boolean" ||
      !Array.isArray(w.points) ||
      !w.points.every(
        (a) => Array.isArray(a) && a.length === 2 && a.every(Number.isInteger),
      )
    )
      throw Error("接线格式或网络无效");
  if (wires().some((w) => w.jump && w.points.length !== 2))
    throw Error("绝缘跳线只能指定两个端点");
  if (wires().length) routeBoard({ ...b, manual: wires() });
  checkRules(b);
  if (wires().some((w) => w.top)) topPlan(b, false);
}
function change(fn, info = "已更新", reset = true) {
  const old = JSON.stringify(b),
    prev = sel;
  try {
    if (reset) b.auto = [];
    fn();
    validate();
    stack.push(old);
    if (stack.length > 50) stack.shift();
    focused = null;
    mode = net = "";
    start = null;
    step = -1;
    render();
    msg(info);
    return true;
  } catch (e) {
    b = JSON.parse(old);
    sel = prev;
    render();
    msg(e.message);
    return false;
  }
}
function view() {
  svg.dataset.zoomed = z > 1 ? "yes" : "no";
  svg.setAttribute(
    "viewBox",
    `${(b.w - 1) / 2 + pan[0] - (b.w + 3) / 2 / z} ${(b.h - 1) / 2 + pan[1] - (b.h + 3) / 2 / z} ${(b.w + 3) / z} ${(b.h + 3) / z}`,
  );
}
function draw() {
  view();
  let s = `<defs><pattern id="holes" x="-.5" y="-.5" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".233" fill="${flip ? "#d4a66b" : "#779da1"}"/><circle cx=".5" cy=".5" r=".15" fill="#102a35"/></pattern><linearGradient id="pcb" x2=".8" y2="1"><stop stop-color="#306669"/><stop offset="1" stop-color="#163b49"/></linearGradient></defs><rect x="-1.35" y="-1.35" width="${b.w + 1.7}" height="${b.h + 1.7}" rx=".65" fill="url(#pcb)" stroke="#102f40" stroke-width=".1"/><rect x="-.5" y="-.5" width="${b.w}" height="${b.h}" fill="url(#holes)"/>`;
  const text = (x, y, t, f = 0.46) =>
    `<text x="${x}" y="${y}" text-anchor="middle" fill="white" font-family="Consolas,monospace" font-size="${f}">${esc(t)}</text>`;
  for (let i = 0; i < b.w; i++)
    if (!i || (i + 1) % 5 === 0) s += text(X(i), -0.78, i + 1);
  for (let i = 0; i < b.h; i++)
    if (!i || (i + 1) % 5 === 0) s += text(-0.9, i + 0.15, i + 1);
  b.parts.forEach((p, j) => {
    const xs = p.pins.map(([x]) => X(p.x + x)),
      ys = p.pins.map((a) => p.y + a[1]),
      x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    s += `<g data-component="${j}" opacity="${flip ? 0.24 : net && !p.nets.includes(net) ? 0.38 : 1}"><rect x="${x - 0.4}" y="${y - 0.4}" width="${w + 0.8}" height="${h + 0.8}" rx=".32" fill="${flip ? "none" : p.pins.length > 2 ? "#202733" : p.id.startsWith("R") ? "#8c5631" : p.id.startsWith("D") ? "#b3345c" : "#3356a0"}" stroke="${j === sel ? "#f5e37a" : "#b5ccd0"}" stroke-width="${j === sel ? 0.1 : 0.045}"/>`;
    if (!flip) {
      if (p.pins.length > 2)
        s += text(
          x + w / 2,
          y + h / 2 + 0.2,
          p.label,
          Math.min(0.58, Math.max(0.2, w / (p.label.length * 0.65))),
        );
      s += text(x + w / 2, y - 0.56, p.id, 0.53);
    }
    s += "</g>";
  });
  wires().forEach(({ net: n, points, jump }, i) => {
    const w = wires()[i];
    if (w.top) {
      const u = w.top[0],
        v = w.top.at(-1);
      const segments = flip
        ? [
            [points[0], u],
            [v, points[1]],
          ]
        : [w.top];
      s += `<g opacity="${lineOpacity(w, i)}">`;
      for (const path of segments)
        s += `<polyline data-wire="${i}" points="${path.map(([x, y]) => [X(x), y].join(",")).join(" ")}" stroke="${wireInk(w)}" fill="none" stroke-width=".23" stroke-linejoin="round"/>`;
      for (const q of [u, v])
        s += `<circle data-wire="${i}" cx="${X(q[0])}" cy="${q[1]}" r=".34" fill="${w.via ? "#dedddd" : "#163b49"}" stroke="${wireInk(w)}" stroke-width=".13"><title>${w.via ? "换面孔 · 两面焊" : "穿线孔 · 不焊"} ${loc(q)}</title></circle>`;
      s += "</g>";
      return;
    }
    const style = `fill="none" stroke="${wireInk(w)}" stroke-width="${i === step ? 0.32 : 0.17}" stroke-linejoin="round" stroke-linecap="round" ${jump ? 'stroke-dasharray=".28 .23"' : ""} opacity="${lineOpacity(w, i) * (flip || net || focused || step >= 0 ? 1 : 0.48)}"`;
    if (jump) {
      const [a, c1, c2, b] = wireCurve(w, i).map(([x, y]) => [X(x), y]);
      s += `<path data-wire="${i}" d="M ${a[0]} ${a[1]} C ${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${b[0]} ${b[1]}" ${style}/>`;
    } else {
      const pts = points.map(([x, y]) => [X(x), y].join(",")).join(" ");
      s += `<polyline data-wire="${i}" points="${pts}" ${style}/>`;
    }
  });
  b.parts.forEach((p) =>
    p.pins.forEach(([dx, dy], i) => {
      const x = X(p.x + dx),
        y = p.y + dy,
        n = p.nets[i];
      s += `<circle cx="${x}" cy="${y}" r="${net && net === n ? 0.36 : 0.23}" fill="${n ? color(n) : "#acbabe"}" stroke="${!i ? "white" : "#172d3e"}" stroke-width=".075" opacity="${net && n !== net ? 0.28 : 1}"><title>${esc(p.id)}.${esc(p.pinNumbers?.[i] ?? i + 1)} ${esc(p.functions?.[i] ?? "")} · ${esc(n || "未接")} · ${loc([p.x + dx, y])}</title></circle>`;
    }),
  );
  for (const pt of [start, cursor])
    if (pt)
      s += `<circle cx="${X(pt[0])}" cy="${pt[1]}" r=".47" stroke="white" stroke-width=".1" fill="none"/>`;
  svg.innerHTML = s;
}
const btn = (a, t, c = "") =>
  `<button data-a="${a}" class="${c}">${t}</button>`;
function render() {
  draw();
  $("size").textContent = `${b.w} × ${b.h}  /  2.54 mm`;
  $("face").className = flip ? "" : "on";
  $("back").className = flip ? "on" : "";
  $("tabs").innerHTML = ["元件", "接线", "焊接"]
    .map((t, i) => btn("tab" + i, t, i === tab ? "on" : ""))
    .join("");
  const p = b.parts[sel];
  let s = "";
  if (tab === 0) {
    s = btn("add", "＋ 添加封装", "wide primary");
    if (p)
      s += `<h2>${esc(p.id)}　${esc(p.label)}</h2><p>${p.pins.length} 脚 · 原点 ${loc([p.x, p.y])} · ${esc(p.group || "未分组")}</p><div class="row">${btn("move", "移动")}${btn("rotate", "旋转")}${btn("lock", p.locked ? "解锁" : "锁定")}</div><div class="row">${btn("group", "相对分组")}${btn("edit", "脚位网络")}${btn("del", "移除")}</div>`;
    s +=
      `<h2>板上元件 · ${b.parts.length}</h2>` +
      b.parts
        .map((q, i) =>
          btn(
            "part" + i,
            `<b>${esc(q.id)}</b>${esc(q.label)}<small>${q.locked ? "◆ " : ""}${loc([q.x, q.y])}</small>`,
            "item " + (sel === i ? "on" : ""),
          ),
        )
        .join("") +
      btn("resize", "调整板子尺寸", "wide");
  }
  if (tab === 1) {
    s =
      `<h2>手工接线</h2><div class="row">${btn("bare", "裸线")}${btn("jump", "绝缘跳线")}</div><p>依次点两个引脚。裸线走直角，虚线为绝缘跳线。切换栏目可取消。</p><h2>网络 · ${nets().length}</h2>` +
      btn("all", "显示全部", "wide") +
      nets()
        .map((n, i) =>
          btn(
            "net" + i,
            `<span><i class="dot" style="background:${color(n)}"></i>${esc(n)}</span>${b.parts.flatMap((q) => q.nets).filter((k) => k === n).length} 脚`,
            "item " + (net === n ? "on" : ""),
          ),
        )
        .join("") +
      b.manual
        .map((w, i) =>
          btn("rm" + i, `移除手工线 ${i + 1} · ${esc(w.net)}`, "wide"),
        )
        .join("");
  }
  if (tab === 2) {
    s =
      `<h2>焊接顺序 · ${wires().length} 条</h2><p>${report(b)}</p><p>先相邻桥，再裸线，最后绝缘线。保留原线号，孔号按正面列-行。${stats(b).crowd.length ? "复查拥挤焊点：" + stats(b).crowd.map(loc).join("、") : ""}</p>` +
      btn("list", "导出焊接清单", "wide on") +
      ordered()
        .map(({ w, i }) =>
          btn(
            "wire" + i,
            `<span><i class="dot" style="background:${wireInk(w)}"></i>${i + 1}　${esc(w.net)} · ${wireType(w)} <br><small>${routeLabel(w)}</small></span>`,
            "item " + (step === i ? "on" : ""),
          ),
        )
        .join("");
  }
  const candidates = shortBridges(b);
  $("panel").innerHTML =
    btn(
      "settingsOpen",
      `${boards[policy(b).board]} · ${goals[policy(b).goal]} ⚙`,
      "wide on",
    ) +
    (tab
      ? `<p>线色按网络分配。点元件突出相关网络，点空白恢复。</p>` +
        btn("replan", "按偏好重新试排", "wide primary") +
        btn("shorten", `贴板直连 · ${candidates.length} 条可替换`, "wide on") +
        btn(
          "topside",
          wires().some((w) => w.top)
            ? "恢复背面走线"
            : policy(b).side === 2
              ? "尝试金属化孔换面"
              : policy(b).side
                ? "尝试正面跨线"
                : "仅背面 · 更改许可",
          "wide",
        ) +
        (wires().some((w) => w.top)
          ? "<p>空心圈只穿线不焊；实心换面孔两面焊。正面走绝缘线。</p>"
          : "")
      : "") +
    s;
}
function pick(pt, wire) {
  const [x, y] = pt;
  cursor = null;
  let j = -1,
    i = -1;
  b.parts.some((p, k) => {
    i = p.pins.findIndex(([u, v]) => p.x + u === x && p.y + v === y);
    if (i >= 0) j = k;
    return i >= 0;
  });
  if (mode === "move") {
    change(() => {
      const p = b.parts[sel],
        dx = x - p.x,
        dy = y - p.y;
      for (const q of b.parts)
        if (q === p || (p.group && q.group === p.group)) {
          if (q.locked) throw Error("请先解锁组内元件");
          q.x += dx;
          q.y += dy;
        }
    }, "已移动，请重新布线");
    return;
  }
  if (mode) {
    if (j < 0) return msg("请点选元件引脚");
    if (!start) {
      start = pt;
      draw();
      return msg("请选择终点引脚");
    }
    if (String(start) === String(pt)) return;
    change(() => {
      let a, k;
      for (const q of b.parts)
        q.pins.forEach(([u, v], l) => {
          if (q.x + u === start[0] && q.y + v === start[1]) {
            a = q;
            k = l;
          }
        });
      const p = b.parts[j],
        n = a.nets[k] || p.nets[i] || "N_" + a.id + "_" + (k + 1);
      if (p.nets[i] && p.nets[i] !== n) throw Error("不同网络不能短接");
      p.nets[i] = a.nets[k] = n;
      const points =
        mode === "jump" || x === start[0] || y === start[1]
          ? [start, pt]
          : [start, [x, start[1]], pt];
      b.manual.push({ net: n, points, jump: mode === "jump" });
    }, "已接线，请重新自动布线");
    return;
  }
  focused = null;
  step = -1;
  if (j >= 0) {
    sel = j;
    net = b.parts[j].nets[i];
    msg(
      `${b.parts[j].id}.${b.parts[j].pinNumbers?.[i] ?? i + 1} ${b.parts[j].functions?.[i] ?? ""} · ${net || "未接"} · ${loc(pt)}`,
    );
  } else if (wire !== undefined) {
    net = wires()[wire].net;
    msg(net);
  } else {
    net = "";
    const k = b.parts.findIndex(
      (p) =>
        x >= p.x &&
        y >= p.y &&
        x <= p.x + Math.max(...p.pins.map((a) => a[0])) &&
        y <= p.y + Math.max(...p.pins.map((a) => a[1])),
    );
    if (k >= 0) choosePart(k);
    else msg("点引脚高亮网络");
  }
  render();
}
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function fit() {
  z = 1;
  pan = [0, 0];
  view();
}
function zoom(k) {
  z = Math.max(1, Math.min(12, z * k));
  if (z === 1) fit();
  view();
}
function size(clear) {
  const input = prompt("列 × 行（各 2–150 孔）", `${b.w}x${b.h}`);
  if (!input) return;
  const [w, h] = input.split(/[x×,， ]+/).map(Number);
  if (
    change(() => {
      if (clear) {
        b = { parts: [], manual: [], auto: [], rules: policy(b) };
        sel = -1;
        tab = 0;
      }
      Object.assign(b, { w, h });
    })
  ) {
    fit();
    if (clear) setup();
  }
}
function movable() {
  if (b.manual.length) throw Error("请先移除手工线，再移动或旋转");
}
const actions = {
  fresh: () => size(true),
  resize: () => size(false),
  face: () => {
    flip = false;
    render();
  },
  back: () => {
    flip = true;
    render();
  },
  fit,
  minus: () => zoom(0.8),
  plus: () => zoom(1.25),
  full: () => {
    const big = document.body.classList.toggle("big");
    $("full").textContent = big ? "退出" : "全屏";
    if (big) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  },
  undo: () => {
    if (stack.length) {
      b = JSON.parse(stack.pop());
      sel = 0;
      focused = null;
      mode = net = "";
      step = -1;
      start = null;
      fit();
      render();
      msg("已撤销");
    }
  },
  save: () =>
    download("孔序.json", JSON.stringify({ ...b, rules: policy(b) }, null, 2)),
  open: () => $("file").click(),
  list: () =>
    !wires().length || routeBoard({ ...b, manual: wires() }).length
      ? msg("没有接线或仍有未连网络，请先自动布线")
      : download(
          "焊接.txt",
          `板 ${b.w} × ${b.h}，正面列-行，背面左右镜像\n` +
            `${boards[policy(b).board]} / ${permissions[policy(b).side]} / ${goals[policy(b).goal]}\n${report(b)}\n按焊接顺序排列，编号为原线号。锡桥仅限相邻孔，不能成桥时用余脚。\n` +
            ordered()
              .map(
                ({ w, i }) =>
                  `${i + 1}. ${w.net} ${wireType(w)} ${wireInk(w)} ${routeLabel(w)}`,
              )
              .join("\n"),
        ),
  run: () => {
    if (
      change(() => {
        b.auto = b.manual.length ? routeBoard(b) : planCraft(b);
      }, "布线完成")
    ) {
      flip = true;
      tab = 2;
      render();
      msg(
        `共 ${wires().length} 条 · 绝缘 ${wires().filter((w) => w.jump).length} 条`,
      );
    }
  },
  topside: () => {
    if (!policy(b).side) return setup();
    const list = wires(),
      restore = list.some((w) => w.top),
      plans = restore ? [] : topPlan(b);
    if (!restore && !plans.length) return msg("没有找到空闲的穿线路径");
    if (
      !restore &&
      !confirm(
        `第 ${plans.map(([i]) => i + 1).join("、")} 条可移到正面。${policy(b).side === 2 ? "换面孔须两面焊接，先测上下导通。" : "保持原焊点，两孔穿线，中间全程绝缘。"}请实测孔径、弯折空间和外壳间隙。继续？`,
      )
    )
      return;
    if (
      change(
        () => {
          if (restore)
            list.forEach((w) => {
              delete w.top;
              delete w.via;
            });
          else
            plans.forEach(([i, path]) => {
              list[i].top = path;
              if (policy(b).side === 2) list[i].via = true;
            });
        },
        restore ? "已恢复背面" : `正面跨线 ${plans.length} 条`,
        false,
      )
    ) {
      flip = restore;
      tab = 2;
      render();
    }
  },
  shorten: () => {
    const ids = shortBridges(b);
    if (!ids.length) return msg("没有可直接替换的短飞线");
    if (
      !confirm(
        `将第 ${ids.map((i) => i + 1).join("、")} 条绝缘线改为背面贴板直连（含手工线）。只走同排或同列，最多 5 格，中间无占用。用裸导线或元件余脚连接，独立孔本身不导通。可撤销。继续？`,
      )
    )
      return;
    if (
      change(
        () => {
          const list = wires();
          ids.forEach((i) => (list[i].jump = false));
        },
        `已替换 ${ids.length} 条`,
        false,
      )
    ) {
      flip = true;
      tab = 2;
      render();
    }
  },
  opt: () =>
    change(() => {
      movable();
      optimizeLayout(b);
    }, "布局已优化，请重新布线"),
  add: () => {
    $("ref").value = "U" + (b.parts.length + 1);
    $("name").value = "AT89C51";
    $("err").textContent = "";
    $("dlg").showModal();
  },
  cancel: () => $("dlg").close(),
  lock: (p) => change(() => (p.locked = !p.locked), "已更新锁定", false),
  group: (p) => {
    const g = prompt("同组保持相对位置，留空解除", p.group || "");
    if (g !== null) change(() => (p.group = g.trim()), "分组已更新", false);
  },
  edit: (p) => {
    const v = prompt(
      "依脚号填写网络，用逗号分隔，未接留空。相同名称自动相连。",
      p.nets.join(","),
    );
    if (v !== null)
      change(() => {
        movable();
        p.nets = v.split(/[,，]/).map((s) => s.trim());
      }, "已更新网络，请重新布线");
  },
  del: () =>
    change(() => {
      movable();
      b.parts.splice(sel, 1);
      sel = 0;
    }),
  rotate: (p) =>
    change(() => {
      movable();
      if (p.locked || p.group) throw Error("请先解除锁定和分组");
      const h = Math.max(...p.pins.map((a) => a[1]));
      p.pins = p.pins.map(([x, y]) => [h - y, x]);
    }, "已旋转，请重新布线"),
  move: () => {
    if (b.manual.length) return msg("请先移除手工线");
    mode = "move";
    msg("点击目标外框左上孔");
  },
  bare: () => begin("bare"),
  jump: () => begin("jump"),
  all: () => {
    focused = null;
    net = "";
    step = -1;
    render();
  },
};
function begin(m) {
  mode = m;
  start = null;
  net = "";
  step = -1;
  draw();
  msg("请选择起点引脚");
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  const a = el.dataset.a || el.id;
  if (!a) return;
  mode = "";
  start = null;
  if (Object.hasOwn(actions, a)) return actions[a](b.parts[sel]);
  const [, k, v] = a.match(/^(\D+)(\d+)$/),
    i = +v;
  step = -1;
  net = "";
  if (k === "tab") {
    tab = i;
    if (i === 2) flip = true;
  }
  if (k !== "tab") focused = null;
  if (k === "part") choosePart(i);
  if (k === "net") net = nets()[i];
  if (k === "wire") {
    step = i;
    net = wires()[i].net;
    flip = !wires()[i].top;
  }
  if (k === "rm")
    return change(() => b.manual.splice(i, 1), "导线已移除，脚位网络保留");
  render();
  msg(net || focused || "点引脚高亮网络");
});
$("form").onsubmit = (e) => {
  e.preventDefault();
  const n = +$("count").value,
    d = +$("pitch").value,
    k = $("kind").selectedIndex;
  if (!k && n % 2) return ($("err").textContent = "DIP 脚数必须为偶数");
  const pins = [
    () => dip(n, d),
    () => seq(n).map((i) => [i, 0]),
    () => [
      [0, 0],
      [d, 0],
    ],
    () =>
      $("custom")
        .value.trim()
        .split(/\s+/)
        .map((t) => t.split(",").map(Number)),
  ][k]();
  if (
    change(() => {
      sel = b.parts.length;
      b.parts.push(
        part(
          $("ref").value.trim(),
          $("name").value,
          null,
          null,
          pins,
          pins.map(() => ""),
        ),
      );
      placeParts(b);
    }, "已添加，点击脚位网络设置连接")
  )
    $("dlg").close();
  else $("err").textContent = $("status").textContent;
};
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const t = await f.text();
    if (
      change(
        () => {
          if (/\.json$/i.test(f.name)) b = JSON.parse(t);
          else {
            const parts = parseEDA(t, f.name);
            b = {
              w: b.w,
              h: b.h,
              manual: [],
              auto: [],
              rules: policy(b),
              parts: parts.map((p) => ({
                ...p,
                x: null,
                y: null,
                group: "",
                locked: false,
              })),
            };
            placeParts(b);
          }
          sel = tab = 0;
        },
        "已导入，请核对脚位",
        false,
      )
    )
      fit();
  } catch (e) {
    msg(e.message);
  }
};
const point = (e) => {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
    svg.getScreenCTM().inverse(),
  );
  return [X(Math.round(p.x)), Math.round(p.y)];
};
let drag;
svg.onpointerdown = (e) => {
  svg.setPointerCapture(e.pointerId);
  drag = [
    e.clientX,
    e.clientY,
    ...pan,
    e.target.dataset.wire,
    e.target.closest("[data-component]")?.dataset.component,
  ];
};
svg.onpointermove = (e) => {
  const pt = point(e);
  $("coord").textContent = loc(pt);
  if (drag && z > 1) {
    const scale = Math.hypot(svg.getScreenCTM().a, svg.getScreenCTM().b);
    const [dx, dy] = axes(drag[0] - e.clientX, drag[1] - e.clientY);
    pan = [drag[2] + dx / scale, drag[3] + dy / scale];
    view();
  }
};
svg.onpointercancel = () => (drag = null);
svg.onpointerup = (e) => {
  if (drag && Math.hypot(drag[0] - e.clientX, drag[1] - e.clientY) < 5) {
    if (!mode && drag[5] !== undefined) {
      choosePart(+drag[5]);
      render();
    } else pick(point(e), drag[4]);
  }
  drag = null;
};
svg.onwheel = (e) => {
  e.preventDefault();
  zoom(e.deltaY > 0 ? 0.8 : 1.25);
};
svg.onkeydown = (e) => {
  if (!cursor) cursor = [0, 0];
  if (e.key === "Enter") return pick(cursor);
  if (!e.key.startsWith("Arrow")) return;
  e.preventDefault();
  const [x, y] = cursor;
  cursor = [
    Math.min(
      b.w - 1,
      Math.max(
        0,
        x +
          (flip ? -1 : 1) *
            ((e.key === "ArrowRight") - (e.key === "ArrowLeft")),
      ),
    ),
    Math.min(
      b.h - 1,
      Math.max(0, y + (e.key === "ArrowDown") - (e.key === "ArrowUp")),
    ),
  ];
  draw();
  msg(loc(cursor));
};
document.onfullscreenchange = () => {
  if (!document.fullscreenElement) {
    document.body.classList.remove("big");
    $("full").textContent = "全屏";
  }
};
initCraft();
b.auto = routeBoard(b);
render();
msg("点引脚高亮网络");
