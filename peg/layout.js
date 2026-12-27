// Rectangular footprints use inclusive pin extents on a zero-based grid.
(() => {
  'use strict';
  const integer = Number.isSafeInteger;
  function rectangles(b, allowNew = false) {
    if (!b || !integer(b.w) || !integer(b.h) || b.w < 1 || b.h < 1 || !Array.isArray(b.parts))
      throw Error('请检查板尺寸和元件列表');
    const seen = new Set();
    return b.parts.map(part => {
      const { id, x, y, pins } = part;
      if (!id || seen.has(id)) throw Error(`位号缺失或重复：${id || '空'}`);
      seen.add(id);
      if (!Array.isArray(pins) || !pins.length) throw Error(`${id} 缺少引脚`);
      let w = 0, h = 0;
      const holes = new Set();
      for (const pin of pins) {
        if (!Array.isArray(pin) || pin.length !== 2 || !pin.every(n => integer(n) && n >= 0))
          throw Error(`${id} 引脚坐标无效`);
        if (holes.has(pin.join())) throw Error(`${id} 引脚重叠`);
        holes.add(pin.join());
        w = Math.max(w, pin[0] + 1);
        h = Math.max(h, pin[1] + 1);
      }
      if (!(allowNew && x === null) && (!integer(x) || !integer(y) || x < 0 || y < 0 || x + w > b.w || y + h > b.h))
        throw Error(`${id} 未放置或超出板边界`);
      return { part, x, y, w, h };
    });
  }

  function overlaps(r, s, dx = 0, dy = 0) {
    return r.x + dx < s.x + s.w && r.x + dx + r.w > s.x &&
           r.y + dy < s.y + s.h && r.y + dy + r.h > s.y;
  }
  function validate(rs) {
    for (let i = 0; i < rs.length; i++) for (let j = 0; j < i; j++) {
      if (overlaps(rs[i], rs[j])) throw Error(`${rs[i].part.id} 与 ${rs[j].part.id} 重叠`);
    }
  }
  function commit(b, rs) {
    for (const r of rs) { r.part.x = r.x; r.part.y = r.y; }
    return b;
  }
  globalThis.checkLayout = b => {
    try { validate(rectangles(b)); return ''; }
    catch (err) { return err.message; }
  };

  globalThis.placeParts = b => {
    const rs = rectangles(b, true);
    const fixed = rs.filter(r => r.x !== null);
    validate(fixed);
    const todo = rs.filter(r => r.x === null).sort((a, c) => c.w * c.h - a.w * a.h);
    // Prefer a spare hole for access, but retry densely before reporting failure.
    for (const gap of [1, 0]) {
      const placed = fixed.slice();
      next: for (const r of todo) {
        if (r.w > b.w || r.h > b.h) throw Error(`${r.part.id} 封装大于洞洞板`);
        for (r.y = 0; r.y <= b.h - r.h; r.y++) {
          for (r.x = 0; r.x <= b.w - r.w;) {
            const hit = placed.find(s => r.x < s.x + s.w + gap && r.x + r.w + gap > s.x &&
              r.y < s.y + s.h + gap && r.y + r.h + gap > s.y);
            if (!hit) { placed.push(r); continue next; }
            r.x = hit.x + hit.w + gap;
          }
        }
        if (!gap) throw Error(`未找到 ${r.part.id} 的空位，请移动已有元件或扩大板面`);
        break;
      }
      if (placed.length === rs.length) return commit(b, todo);
    }
  };

  // Split each net into moving and stationary bounding boxes. Only nets
  // crossing the group boundary affect the cost of a rigid translation.
  function bounds(rs) {
    const nets = new Map();
    for (const r of rs) r.part.pins.forEach(([dx, dy], i) => {
      const name = r.part.nets?.[i];
      if (!name) return;
      const x = r.x + dx, y = r.y + dy;
      const box = nets.get(name) || [x, y, x, y];
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
      nets.set(name, box);
    });
    return nets;
  }
  function improve(b, group, others) {
    const moving = bounds(group), stationary = bounds(others);
    const pairs = [];
    for (const [name, box] of moving) if (stationary.has(name)) pairs.push([box, stationary.get(name)]);
    if (!pairs.length) return false;
    function cost(axis, shift) {
      let n = 0;
      for (const [a, f] of pairs) n += Math.max(a[axis+2] + shift, f[axis+2]) - Math.min(a[axis] + shift, f[axis]);
      return n;
    }
    let left = -b.w, top = -b.h, right = b.w, bottom = b.h;
    for (const r of group) {
      left = Math.max(left, -r.x); right = Math.min(right, b.w - r.x - r.w);
      top = Math.max(top, -r.y); bottom = Math.min(bottom, b.h - r.y - r.h);
    }
    let best = cost(0, 0) + cost(1, 0), dx = 0, dy = 0;
    const xs = [];
    for (let x = left; x <= right; x++) xs.push(cost(0, x));
    for (let y = top; y <= bottom; y++) {
      const cy = cost(1, y);
      for (let x = left; x <= right; x++) {
        const score = xs[x - left] + cy;
        if (score >= best || group.some(r => others.some(s => overlaps(r, s, x, y)))) continue;
        best = score; dx = x; dy = y;
      }
    }
    for (const r of group) { r.x += dx; r.y += dy; }
    return !!(dx || dy);
  }
  globalThis.optimizeLayout = b => {
    if (b.manual?.length) throw Error('请先移除手工线再优化布局');
    const rs = rectangles(b);
    validate(rs);
    const groups = new Map();
    for (const r of rs) {
      const key = r.part.group || r;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    for (let pass = 0; pass < 5; pass++) {
      let changed = false;
      for (const group of groups.values()) {
        if (group.some(r => r.part.locked)) continue;
        if (improve(b, group, rs.filter(r => !group.includes(r)))) changed = true;
      }
      if (!changed) break;
    }
    validate(rs);
    return commit(b, rs);
  };
})();
