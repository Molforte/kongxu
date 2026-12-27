(() => {
  const T = window.THREE,
    canvas = $("world"),
    host = $("stage");
  let renderer,
    scene,
    root,
    cam,
    enabled = false,
    cache = "",
    angle = -0.39,
    yaw = 0.16,
    offset = [0, 0],
    scale = 1,
    last = false,
    drag;
  const wgroups = [],
    cgroups = [],
    meshes = [];
  function build() {
    if (scene)
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    wgroups.length = cgroups.length = meshes.length = 0;
    const W = b.w,
      H = b.h,
      cx = (W + 1) / 2,
      cy = (H + 1) / 2,
      res = Math.min(52, Math.floor(4096 / Math.max(W, H)));
    const pins = (c) =>
      c.pins.map(([x, y], i) => ({
        x: x + c.x + 1,
        y: y + c.y + 1,
        net: c.nets[i],
      }));
    const parts = b.parts.map((c) => {
      let k = "generic";
      const id = c.id,
        n = c.pins.length;
      if (n === 40 && c.pins[0][1] === 6 && /89C52/i.test(c.label)) k = "cpu";
      else if (n === 11 && c.pins[0][1] === 6 && c.label === "5631BS")
        k = "disp";
      else if (/^R\d/.test(id) && n === 2) k = "R";
      else if (/^SW/.test(id)) k = "key";
      else if (/^Q/.test(id) && n === 3) k = "tr";
      else if (c.label === "DS18B20") k = "sensor";
      else if (/^BUZZER/.test(id)) k = "bz";
      else if (/^C/.test(id) && n === 2) k = c.label === "10µF" ? "el" : "cap";
      else if (/^X/.test(id)) k = "xtal";
      else if (id === "J1" && n === 4 && c.pins.every((a) => !a[1])) k = "head";
      else if (/^(LED|D)\d/.test(id) && n === 2)
        k = id === "LED1" ? "green" : "red";
      return { ...c, k, v: c.label };
    });
    const point = ([x, y]) => ({ x: x + 1, y: y + 1 });
    const wires = allWires().map((w) => ({
      ...w,
      a: point(w.points[0]),
      b: point(w.points.at(-1)),
      bridge: !w.jump,
    }));
    function path(w, i) {
      let a = w.a,
        b = w.b,
        dx = b.x - a.x,
        dy = b.y - a.y,
        l = Math.hypot(dx, dy),
        s = w.bridge ? 0 : Math.min(0.65, l * 0.085) * (i % 2 ? 1 : -1);
      if (/^DIG[123]$/.test(w.net) && l > 6)
        s = [0, 2.9, 1.35, -0.8][+w.net.slice(-1)];
      if (w.net === "VCC" && a.y === 20 && b.y === 20) s = 0.65;
      if (w.net === "P1.3" && a.y === 19 && b.y === 19) s = -0.65;
      if (w.net === "GND" && a.x === 1 && b.x === 1) s = -0.28;
      if (w.net === "GND" && a.y === 37 && b.y === 37) s = -0.62;
      if (w.net === "GND" && a.y === 23 && b.y === 23) s = -0.65;
      return [
        [a.x, a.y],
        [a.x + 0.16 * dx - (s * dy) / l, a.y + 0.16 * dy + (s * dx) / l],
        [b.x - 0.16 * dx - (s * dy) / l, b.y - 0.16 * dy + (s * dx) / l],
        [b.x, b.y],
      ];
    }
    scene = new T.Scene();
    root = new T.Group();
    scene.add(root);
    cam = new T.OrthographicCamera(-20, 20, 20, -20, 0.1, 600);
    cam.position.z = 260;
    scene.add(new T.HemisphereLight(0xffffff, 0xbccddb, 1.8));
    for (let [x, y, z, h] of [
      [-20, 33, 40, 2.05],
      [23, -13, -25, 2.05],
      [30, 0, 12, 0.65],
    ]) {
      let l = new T.DirectionalLight(0xffffff, h);
      l.position.set(x, y, z);
      scene.add(l);
    }
    let g = root,
      mats = {},
      steel = 0xbec8d1,
      black = 0x222934,
      rubber = 0x121a21,
      white = 0xe9ebed;
    function m(c) {
      if (c.isMaterial) return c;
      return (mats[c] ??= new T.MeshStandardMaterial({
        color: c,
        roughness: c === steel ? 0.64 : 0.88,
        metalness: c === steel ? 0.45 : 0.04,
      }));
    }
    function put(geo, c, x, y, z) {
      let a = new T.Mesh(geo, m(c));
      a.position.set(x - cx, cy - y, z);
      g.add(a);
      if (g !== root) meshes.push(a);
      return a;
    }
    function box(x, y, z, w, h, d, c) {
      return put(new T.BoxGeometry(w, h, d), c, x, y, z);
    }
    function cyl(x, y, z, r, h, c, n = 32) {
      let a = put(new T.CylinderGeometry(r, r, h, n), c, x, y, z);
      a.rotation.x = Math.PI / 2;
      return a;
    }
    function ball(x, y, z, r, c) {
      return put(new T.SphereGeometry(r, 18, 12), c, x, y, z);
    }
    function tube(pts, r, c, n = 10) {
      let curve = new T.CatmullRomCurve3(
        pts.map(([x, y, z]) => new T.Vector3(x - cx, cy - y, z)),
      );
      return put(new T.TubeGeometry(curve, n, r, 8, false), c, cx, cy, 0);
    }
    function texture(w, h, draw, trans = false) {
      let el = document.createElement("canvas");
      el.width = w;
      el.height = h;
      let ctx = el.getContext("2d");
      draw(ctx);
      let tex = new T.CanvasTexture(el);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 8;
      return new T.MeshBasicMaterial({
        map: tex,
        transparent: trans,
        depthWrite: !trans,
      });
    }
    function label(x, y, z, w, h, s, col = "#ffffff", angle = 0) {
      let a = put(
        new T.PlaneGeometry(w, h),
        texture(
          512,
          96,
          (c) => {
            c.fillStyle = col;
            c.textAlign = "center";
            c.font = "bold 76px Consolas,Microsoft YaHei";
            c.translate(256, 0);
            c.scale(Math.min(480 / c.measureText(s).width, (6.1 * h) / w), 1);
            c.fillText(s, 0, 74);
          },
          true,
        ),
        x,
        y,
        z,
      );
      a.rotation.z = angle;
    }
    box(cx, cy, -0.31, W, H, 0.6, 0x163b49);
    for (let back of [false, true]) {
      let mat = texture(W * res, H * res, (c) => {
        c.scale(res, res);
        const gradient = c.createLinearGradient(0, 0, W * 0.8, H);
        gradient.addColorStop(0, "#306669");
        gradient.addColorStop(1, "#163b49");
        c.fillStyle = gradient;
        c.fillRect(0, 0, W, H);
        c.strokeStyle = "#a6c9a3";
        c.lineWidth = 0.034;
        c.strokeRect(0.12, 0.12, W - 0.24, H - 0.24);
        for (let x = 0.5; x < W; x++)
          for (let y = 0.5; y < H; y++) {
            for (let [r, col] of [
              [0.255, back ? "#d4a66b" : "#779da1"],
              [0.154, "#102a35"],
            ]) {
              c.fillStyle = col;
              c.beginPath();
              c.arc(x, y, r, 0, 7);
              c.fill();
            }
          }
        c.strokeStyle = "#bcdfcf7a";
        c.lineWidth = 0.04;
        c.setLineDash([0.24, 0.2]);
        for (let xx = 5; xx < W; xx += 5) {
          c.beginPath();
          c.moveTo(back ? W - xx : xx, 0);
          c.lineTo(back ? W - xx : xx, H);
          c.stroke();
        }
        for (let yy = 5; yy < H; yy += 5) {
          c.beginPath();
          c.moveTo(0, yy);
          c.lineTo(W, yy);
          c.stroke();
        }
        c.setLineDash([]);
        c.fillStyle = "#ffb55b";
        c.beginPath();
        c.arc(back ? W - 0.24 : 0.24, 0.24, 0.17, 0, 7);
        c.fill();
        if (!back)
          for (let a of parts) {
            let ps = pins(a),
              x = ps.reduce((t, p) => t + p.x, 0) / ps.length - 0.47,
              y = ps.reduce((t, p) => t + p.y, 0) / ps.length - 0.38;
            c.save();
            c.shadowColor = "#00190f";
            c.shadowBlur = 39;
            c.fillStyle = "#07271f88";
            c.fillRect(
              x - (a.k === "cpu" ? 10 : a.k === "disp" ? 7.3 : 0.6),
              y - (a.k === "cpu" || a.k === "disp" ? 3.45 : 0.55),
              a.k === "cpu" ? 20 : a.k === "disp" ? 14.6 : 1.2,
              a.k === "cpu" || a.k === "disp" ? 6.9 : 1.1,
            );
            c.restore();
          }
      });
      let a = put(new T.PlaneGeometry(W, H), mat, cx, cy, back ? -0.62 : 0);
      if (back) a.rotation.y = Math.PI;
    }
    for (let c of parts) {
      g = new T.Group();
      g.userData.id = c.id;
      cgroups.push(g);
      root.add(g);
      let ps = pins(c),
        [a, b] = ps,
        x = ps.reduce((t, p) => t + p.x, 0) / ps.length,
        y = ps.reduce((t, p) => t + p.y, 0) / ps.length,
        k = c.k;
      for (let p of ps) {
        cyl(p.x, p.y, -0.36, 0.102, 1.15, steel, 12);
        if (
          k === "key" ||
          wires.some((w) => p.net) ||
          c.k === "cpu" ||
          c.k === "disp"
        ) {
          let solder = ball(p.x, p.y, -0.67, 0.307, steel);
          solder.scale.z = 1.12;
          cyl(p.x, p.y, -0.94, 0.095, 0.22, steel, 10);
        }
      }
      if (k === "cpu") {
        box(x, y, 0.76, 20.18, 6.95, 1.4, rubber);
        box(x, y, 1.63, 19.85, 5.73, 0.65, black);
        box(x, y, 2.48, 19.76, 5.52, 1.22, 0x1c222a);
        for (let p of ps) {
          let d = p.y < y ? 1 : -1;
          box(p.x, p.y, 1.02, 0.45, 0.33, 1.72, steel);
          box(p.x, p.y + d * 0.31, 1.92, 0.45, 0.81, 0.16, steel);
        }
        cyl(x - 9.75, y, 3.1, 0.67, 0.03, rubber);
        cyl(x - 9.01, y + 2.02, 3.1, 0.216, 0.045, 0x667077);
        label(x, y - 0.36, 3.105, 11, 1.22, "STC89C52RC", "#d6d8d3");
        label(x, y + 0.81, 3.105, 9, 0.64, "DIP–40    12 MHz", "#aeb8b7");
      } else if (k === "disp") {
        x = c.x + 3.5;
        y = c.y + 4;
        for (let p of ps) cyl(p.x, p.y, 0.14, 0.1, 0.34, steel);
        box(x, y, 1.27, 14.8, 7.47, 2.37, 0xedece4);
        box(x, y, 2.49, 14.64, 7.34, 0.13, 0x201b22);
        let lit = new T.MeshBasicMaterial({ color: 0x9bd4da }),
          off = 0x402b30;
        for (let i = 0; i < 3; i++) {
          let xx = x + (i - 1) * 4.91;
          for (let [j, [u, v, vertical]] of [
            [0, -2.55, 0],
            [1.48, -1.28, 1],
            [1.48, 1.28, 1],
            [0, 2.55, 0],
            [-1.48, 1.28, 1],
            [-1.48, -1.28, 1],
            [0, 0, 0],
          ].entries()) {
            let l = vertical ? 1.18 : 1.4,
              shape = new T.Shape(),
              pts = [
                [-l, 0],
                [-l + 0.24, 0.229],
                [l - 0.24, 0.229],
                [l, 0],
                [l - 0.24, -0.229],
                [-l + 0.24, -0.229],
              ];
            pts.forEach(([a, b], idx) =>
              idx ? shape.lineTo(a, b) : shape.moveTo(a, b),
            );
            shape.closePath();
            let o = put(
              new T.ExtrudeGeometry(shape, {
                bevelEnabled: false,
                depth: 0.024,
              }),
              [0x5b, 0x6d, 0x7d][i] & (1 << j) ? lit : off,
              xx + u - v * 0.066,
              y + v,
              2.566,
            );
            if (vertical) o.rotation.z = 1.505;
          }
          cyl(xx + 1.98, y + 2.57, 2.575, 0.24, 0.06, i === 1 ? lit : off);
        }
      } else if (k === "R") {
        let up = Math.hypot(a.x - b.x, a.y - b.y) < 3.9,
          col = 0x78b7d6;
        if (up)
          tube(
            [
              [a.x, a.y, 0],
              [a.x, a.y, 3.02],
              [x, y, 3.27],
              [b.x, b.y, 3],
              [b.x, b.y, 0.02],
            ],
            0.095,
            steel,
            24,
          );
        else
          tube(
            [
              [a.x, a.y, 0],
              [a.x, a.y, 0.45],
              [x, y, 0.49],
              [b.x, b.y, 0.45],
              [b.x, b.y, 0],
            ],
            0.085,
            steel,
          );
        function band(off, r, h, t) {
          let hor = a.y === b.y,
            o = cyl(hor ? x + off : x, hor ? y : y + off, 0.54, r, h, t, 20);
          o.rotation.x = 0;
          if (hor) o.rotation.z = 1.570796;
        }
        band(0, 0.422, 2.27, col);
        for (let d of [-1, 1]) band(d, 0.45, 0.34, col);
        let digits = {
          "100Ω": [1, 0, 0, 0, 1],
          "220Ω": [2, 2, 0, 0, 1],
          "1k": [1, 0, 0, 1, 1],
          "4.7k": [4, 7, 0, 1, 1],
          "10k": [1, 0, 0, 2, 1],
        };
        digits[c.v]?.forEach((d, i) =>
          band(
            [-0.91, -0.55, -0.19, 0.18, 0.85][i],
            0.465,
            0.135,
            [0x1d202c, 0x672b1e, 0xd83229, 0xf28015, 0xffc200, 0, 0, 0x7a3395][
              d
            ],
          ),
        );
      } else if (k === "sensor" || k === "tr") {
        box(x, y, 1.05, 3, 0.98, 2.1, rubber);
        ps.forEach((p) => {
          cyl(p.x, p.y, 2.1, 0.315, 0.09, steel);
          tube(
            [
              [p.x, p.y, 2.11],
              [p.x, p.y, 2.5],
              [x + (p.x - x) * 0.5, y, 3.16],
            ],
            0.09,
            steel,
          );
        });
        let sh = new T.Shape();
        sh.absarc(0, 0, 0.96, -0.48, Math.PI + 0.48, false);
        sh.closePath();
        put(
          new T.ExtrudeGeometry(sh, { depth: 1.88, bevelEnabled: false }),
          black,
          x,
          y,
          3.1,
        );
        label(x, y - 0.22, 5.03, 1.56, 0.54, k === "sensor" ? "18B20" : c.id);
      } else if (k === "key") {
        ps.forEach((p) =>
          tube(
            [
              [p.x, p.y, 0],
              [p.x, p.y, 0.35],
              [x + (p.x - x) * 0.72, p.y, 0.39],
            ],
            0.09,
            steel,
          ),
        );
        box(x, y, 0.49, 2.55, 2.21, 0.96, black);
        box(x, y, 1.02, 2.39, 2.1, 0.19, steel);
        for (let i of [-1, 1])
          for (let j of [-1, 1])
            cyl(x + i * 0.89, y + j * 0.72, 1.14, 0.145, 0.15, black);
        cyl(x, y, 1.51, 0.69, 0.92, rubber);
        label(
          x,
          y,
          1.99,
          1.19,
          0.71,
          ["R", "M", "+", "−"][+c.id.slice(-1) - 1],
        );
      } else if (k === "bz") {
        cyl(x, y, 1.96, 2.36, 3.87, black, 56);
        cyl(x, y, 3.93, 2.21, 0.12, 0x171f29, 56);
        cyl(x, y, 4, 0.65, 0.055, 0x060a0d);
        cyl(x, y, 4.04, 0.45, 0.035, 0x3a3930);
        label(x, y - 1.29, 4.01, 2.87, 0.6, "5V ACTIVE");
        label(x - 1.35, y, 4.01, 1.41, 0.83, "+");
      } else if (k === "el") {
        cyl(x, y, 1.94, 0.91, 3.85, 0x15314d);
        cyl(x, y, 3.87, 0.8, 0.08, steel);
        box(x + Math.sign(b.x - a.x) * 0.9, y, 2, 0.063, 0.46, 3.58, 0xc9d6d7);
        label(x, y, 3.924, 1.48, 0.46, "10µF", "#143047");
      } else if (k === "cap") {
        ps.forEach((p) => cyl(p.x, p.y, 0.56, 0.084, 1.16, steel));
        let disc = ball(x, y, 1.45, 0.84, 0xde7932);
        disc.scale[a.x === b.x ? "x" : "y"] = 0.46;
      } else if (k === "xtal") {
        for (let [z, l, w, t] of [
          [0.16, 0.23, 0.98, 0x99a6ab],
          [0.99, 1.53, 0.84, steel],
        ]) {
          box(x, y, z, 2.59, 2 * w, l, t);
          for (let e of [-1, 1]) cyl(x + e * 1.29, y, z, w, l, t);
        }
        label(x, y, 1.77, 3.13, 0.61, "12.000", "#253844");
      } else if (k === "head") {
        box(x, y, 0.52, 4, 0.98, 1, black);
        for (let p of ps) box(p.x, y, 1.92, 0.265, 0.265, 3.59, 0xe3b854);
      } else if (k === "generic") {
        const width =
            Math.max(...ps.map((p) => p.x)) -
            Math.min(...ps.map((p) => p.x)) +
            0.76,
          height =
            Math.max(...ps.map((p) => p.y)) -
            Math.min(...ps.map((p) => p.y)) +
            0.76;
        box(x, y, 0.54, width, height, 1, black);
        label(x, y, 1.05, width * 0.95, 0.54, c.id);
      } else {
        let color = k === "red" ? 0xc61e30 : 0x31d580;
        ps.forEach((p) => cyl(p.x, p.y, 0.58, 0.108, 1.2, steel));
        cyl(x, y, 0.95, 1.02, 0.26, color);
        cyl(x, y, 1.75, 0.91, 1.46, color);
        ball(x, y, 2.45, 0.91, color);
      }
    }
    const tinAllowed = policy(b).tin;
    wires.forEach((w, i) => {
      g = new T.Group();
      g.userData.w = i;
      root.add(g);
      wgroups.push(g);
      if (w.top) {
        const [a, b] = w.points,
          u = w.top[0],
          v = w.top.at(-1),
          ink = new T.MeshBasicMaterial({ color: wireInk(w) });
        const pt = ([x, y], z) => [x + 1, y + 1, z];
        const path = [
          pt(a, -0.94),
          pt(u, -0.94),
          ...w.top.map((q) => pt(q, 0.31)),
          pt(v, -0.94),
          pt(b, -0.94),
        ];
        if (w.via)
          for (const q of [u, v]) {
            ball(...pt(q, 0.17), 0.29, steel);
            ball(...pt(q, -0.83), 0.29, steel);
          }
        path.forEach((p, j) => {
          if (j) tube([path[j - 1], p], 0.113, ink, 2);
          ball(...p, 0.114, ink);
        });
        return;
      }
      if (w.bridge) {
        if (tinAllowed && tinLink(w)) {
          const [[x, y], [u, v]] = w.points;
          const bead = ball(
            1 + (x + u) / 2,
            1 + (y + v) / 2,
            -0.79,
            0.26,
            steel,
          );
          bead.scale[x === u ? "y" : "x"] = 2.6;
          return;
        }
        w.points.forEach(([x, y], j) => {
          ball(x + 1, y + 1, -0.8, 0.218, steel);
          if (j) {
            const [u, v] = w.points[j - 1];
            tube(
              [
                [u + 1, v + 1, -0.805],
                [x + 1, y + 1, -0.805],
              ],
              0.151,
              new T.MeshBasicMaterial({ color: wireInk(w) }),
              2,
            );
          }
        });
        return;
      }
      if (w.a.x === w.b.x && w.a.y === w.b.y) return;
      const [a, b, c, d] = path(w, i),
        z = -1.32 - (i % 5) * 0.22,
        blend = (p, q) => p.map((v, j) => v * 0.68 + q[j] * 0.32);
      const ink = new T.MeshBasicMaterial({ color: wireInk(w) });
      tube(
        [
          [...a, -0.83],
          [...blend(a, b), z + 0.1],
          [...b, z],
          [...c, z],
          [...blend(d, c), z + 0.1],
          [...d, -0.83],
        ],
        0.123,
        ink,
        36,
      );
      for (const p of [a, d]) ball(...p, -0.82, 0.274, steel);
    });
  }
  function allWires() {
    return wires();
  }
  function paint() {
    if (!enabled) return;
    canvas.dataset.zoomed = scale > 1 ? "yes" : "no";
    let k = JSON.stringify(b);
    if (k !== cache) {
      build();
      cache = k;
    }
    if (last !== flip) home();
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const u = Math.max((b.w + 6) / w, (b.h + 6) / h) / scale;
    Object.assign(cam, {
      left: (-u * w) / 2,
      right: (u * w) / 2,
      top: (u * h) / 2,
      bottom: (-u * h) / 2,
    });
    cam.updateProjectionMatrix();
    root.rotation.set(angle, yaw, 0, "XYZ");
    root.position.set(offset[0] * u, -offset[1] * u, 0);
    const lines = allWires();
    wgroups.forEach((o, i) => {
      const opacity = lineOpacity(lines[i], i);
      if (o.userData.opacity === opacity) return;
      o.userData.opacity = opacity;
      o.traverse((m) => {
        if (!m.material) return;
        if (!m.userData.unique) {
          m.material = m.material.clone();
          m.userData.unique = true;
        }
        m.material.transparent = opacity < 1;
        m.material.opacity = opacity;
        m.material.depthWrite = opacity === 1;
        m.material.needsUpdate = true;
      });
    });
    cgroups.forEach((o, i) =>
      o.traverse((m) => {
        if (m.material?.emissive) {
          if (!m.userData.own) {
            m.material = m.material.clone();
            m.userData.own = true;
          }
          m.material.emissive.setHex(
            net
              ? b.parts[i].nets.includes(net)
                ? 0x39502d
                : 0
              : sel === i
                ? 0x152035
                : 0,
          );
        }
      }),
    );
    renderer.render(scene, cam);
  }
  function home() {
    last = flip;
    angle = flip ? 0.28 : -0.39;
    yaw = flip ? Math.PI - 0.14 : 0.16;
    offset = [0, 0];
    scale = 1;
  }
  function toggle() {
    if (!enabled && !renderer) {
      try {
        renderer = new T.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        });
        renderer.setPixelRatio(Math.min(2, devicePixelRatio * 1.3));
      } catch {
        msg("WebGL 不可用，请开启浏览器硬件加速");
        return;
      }
    }
    enabled = !enabled;
    canvas.hidden = !enabled;
    svg.style.display = enabled ? "none" : "";
    $("model").textContent = enabled ? "2D" : "3D";
    home();
    if (enabled) {
      paint();
      msg(
        navigator.maxTouchPoints
          ? "单指旋转 · 双指缩放和平移"
          : "拖动旋转 · 右拖平移 · 滚轮缩放",
      );
    } else {
      view();
      msg("点引脚高亮网络");
    }
  }
  actions.model = toggle;
  for (const key of [
    "face",
    "back",
    "fit",
    "plus",
    "minus",
    "move",
    "bare",
    "jump",
  ]) {
    const fn = actions[key];
    actions[key] = (...args) => {
      if (!enabled) return fn(...args);
      if (["move", "bare", "jump"].includes(key)) {
        toggle();
        return fn(...args);
      }
      if (key === "face" || key === "back") fn(...args);
      if (key === "plus" || key === "minus")
        scale = Math.min(
          12,
          Math.max(0.35, scale * (key === "plus" ? 1.25 : 0.8)),
        );
      else home();
      paint();
    };
  }
  new ResizeObserver(paint).observe(host);
  new MutationObserver(paint).observe(svg, { childList: true });
  pinch(
    canvas,
    () => {
      drag = null;
      return [scale, ...offset];
    },
    (s, x, y) => {
      scale = Math.max(0.35, Math.min(12, s));
      offset = [x, y];
      paint();
    },
  );
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onwheel = (e) => {
    e.preventDefault();
    actions[e.deltaY < 0 ? "plus" : "minus"]();
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      a: angle,
      r: yaw,
      o: offset,
      move: e.button !== 0 || e.shiftKey,
    };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const [dx, dy] = axes(e.clientX - drag.x, e.clientY - drag.y);
    if (drag.move) offset = [drag.o[0] + dx, drag.o[1] + dy];
    else {
      yaw = drag.r + dx * 0.009;
      angle = drag.a + dy * 0.009;
    }
    paint();
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const click = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4;
    drag = null;
    if (!click) return;
    const r = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      {
        x: turned()
          ? ((e.clientY - r.top) * 2) / r.height - 1
          : ((e.clientX - r.left) * 2) / r.width - 1,
        y: turned()
          ? ((e.clientX - r.left) * 2) / r.width - 1
          : 1 - ((e.clientY - r.top) * 2) / r.height,
      },
      cam,
    );
    const hit = ray
      .intersectObjects(root.children, true)
      .find((h) => h.object.parent.visible);
    let d = hit?.object.parent.userData;
    focused = null;
    step = -1;
    net = "";
    if (d?.w != null) {
      step = d.w;
      net = allWires()[step].net;
      msg(`${step + 1} · ${net}`);
    } else if (d?.id) {
      choosePart(b.parts.findIndex((p) => p.id === d.id));
      tab = 0;
      msg(d.id);
    } else msg("拖动旋转 · 点击选取");
    render();
  };
})();
