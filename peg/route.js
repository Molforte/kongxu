// Independent pads. Grid indices are internal; all public coordinates are zero-based.
(() => {
  'use strict';
  globalThis.routeBoard = function routeBoard({w, h, parts, manual = []}) {
    const n = w * h;
    if (![w,h].every(v => Number.isInteger(v) && v > 0) || n > 1000000)
      throw Error('洞洞板尺寸无效或过大');
    const owner = new Array(n), groups = new Map(), isolated = Symbol();
    const xy = k => [k % w, Math.floor(k / w)];
    function pad(x, y, net) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= w || y < 0 || y >= h)
        throw Error(`孔位越界 (${x}, ${y})`);
      const k = y*w+x;
      if (owner[k] !== undefined && (owner[k] !== net || net === isolated))
        throw Error(`孔位冲突 (${x}, ${y})`);
      owner[k] = net;
      if (net !== isolated && !groups.has(k)) groups.set(k, new Set([k]));
      return k;
    }
    function join(a, b) {
      let A = groups.get(a), B = groups.get(b);
      if (A === B) return;
      if (A.size < B.size) [A,B] = [B,A];
      for (const k of B) { A.add(k); groups.set(k,A); }
    }
    for (const p of parts) p.pins.forEach(([dx,dy],i) =>
      pad(p.x+dx, p.y+dy, p.nets[i] || isolated));
    for (const {net,points,jump} of manual) {
      if (!net || points.length < 2) throw Error('手工线缺少网络或端点');
      let [x,y] = points[0];
      const start = pad(x,y,net);
      if (jump) { join(start,pad(...points.at(-1),net)); continue; }
      for (const [u,v] of points.slice(1)) {
        pad(u,v,net);
        if (u !== x && v !== y) throw Error('裸线必须水平或垂直');
        while (x !== u || y !== v) {
          x += Math.sign(u-x); y += Math.sign(v-y);
          join(start,pad(x,y,net));
        }
      }
    }
    const byNet = new Map();
    for (const [k,g] of groups) {
      if (!byNet.has(owner[k])) byNet.set(owner[k],new Set());
      byNet.get(owner[k]).add(g);
    }
    const tasks = [...byNet].filter(([,gs]) => gs.size > 1);
    if (!tasks.length) return [];
    const queue = new Int32Array(n), prev = new Int32Array(n);
    // Lee wavefront from every already connected pad to the nearest other island.
    // On failure repeat through obstacles, but use only the two ends for insulation.
    function search(tree, occ, net, jump) {
      prev.fill(-1);
      let end = 0;
      for (const k of tree) { queue[end++] = k; prev[k] = k; }
      for (let i = 0; i < end; i++) {
        const k = queue[i];
        if (occ[k] === net && !tree.has(k)) {
          const path = [k];
          let a = k;
          while (prev[a] !== a) { a = prev[a]; path.push(a); }
          return jump ? [a,k] : path.reverse();
        }
        const x = k % w;
        for (const j of [x ? k-1 : -1, x+1 < w ? k+1 : -1, k-w, k+w]) {
          if (j < 0 || j >= n || prev[j] !== -1 || (!jump && occ[j] !== undefined && occ[j] !== net)) continue;
          prev[j] = k; queue[end++] = j;
        }
      }
    }
    function solve(order) {
      const occ = owner.slice(), wires = [];
      let jumps = 0, cost = 0;
      for (const [net, islands] of order) {
        const tree = new Set(islands.values().next().value);
        for (let left = islands.size-1; left; left--) {
          let path = search(tree,occ,net,false);
          const jump = !path;
          if (jump) { path = search(tree,occ,net,true); jumps++; }
          for (const k of groups.get(path.at(-1))) tree.add(k);
          for (const k of path) { tree.add(k); occ[k] = net; }
          const points = path.filter((k,i) => !i || i === path.length-1 ||
            k-path[i-1] !== path[i+1]-k).map(xy);
          for (let i=1; i<points.length; i++) cost += Math.hypot(
            points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]);
          cost += points.length-2;
          wires.push({net,points,jump});
        }
      }
      return {wires,jumps,cost};
    }
    // Compare deterministic orderings, preferring fewer jumpers before length + bends.
    tasks.sort((a,b) => b[1].size-a[1].size);
    let best = solve(tasks);
    if (tasks.length > 1) {
      const reverse = solve([...tasks].reverse());
      if (reverse.jumps < best.jumps || (reverse.jumps === best.jumps && reverse.cost < best.cost)) best = reverse;
    }
    return best.wires;
  };
})();
