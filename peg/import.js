// Offline import. Coordinates are in 2.54 mm holes, viewed from the component side.
(() => {
  'use strict';
  const fail = message => { throw new Error(message); };
  const record = obj => obj && typeof obj === 'object' && !Array.isArray(obj);
  const series = (n, fn) => Array.from({length:n}, (_, i) => fn(i));
  function holes(mm, id) {
    const n = Math.round(Number(mm) / 2.54);
    if (!(n >= 1 && n <= 100 && Math.abs(2.54*n - Number(mm)) < 0.0001))
      fail(`${id}：${mm} mm 不是支持的 2.54 mm 整孔间距`);
    return n;
  }
  function footprint(name, id) {
    const s = name.trim().toUpperCase();
    if (/^PINS:\d{1,2},\d{1,2}(;\d{1,2},\d{1,2}){0,99}$/.test(s)) {
      const points = s.slice(5).split(';').map(p => p.split(',').map(Number));
      if (new Set(points.map(String)).size !== points.length) fail(`${id}：封装有重叠孔`);
      return points;
    }
    let m = /^P?DIP[- ]?(\d{1,2})(?:_L[\d.]+-W[\d.]+)?(?:[_-]P2\.54)?(?:[_-](?:LS|W)(\d+(?:\.\d+)?)(?:MM)?)?$/.exec(s);
    if (m) {
      const n = +m[1], half = n/2;
      const width = m[2] ? holes(m[2], id) : [4,6,8,14,16,18,20].includes(n) ? 3 : n === 40 ? 6 : 0;
      if (!width || n < 4 || n%2 || (s.includes('_L') && !m[2])) fail(`${id}：请确认脚数和排距，如 DIP-28_LS15.24`);
      return series(n, i => i < half ? [0,i] : [width,n-1-i]);
    }
    m = /^(?:HDR|PINHEADER)(?:-TH)?[_-]1X(\d{1,2})[_-]P2\.54(?:MM)?$/.exec(s);
    if (m && +m[1]) return series(+m[1], i => [i,0]);
    m = /^(?:AXIAL|RADIAL|R|RES|C|CAP|D|DIODE|LED)(?:-TH)?(?:_BD[\d.]+|_L[\d.]+-(?:W|D)[\d.]+)?[_-]P(\d+(?:\.\d+)?)(?:MM)?$/.exec(s);
    if (m) return [[0,0],[holes(m[1], id),0]];
    fail(`${id}：无法确认封装「${s.slice(0,80) || '空'}」，请核对通孔尺寸后使用标准名或 PINS:0,0;3,0 等脚位定义`);
  }
  function csv(text) {
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    for (let i=0; i<=text.length; i++) {
      const c = text[i] ?? '\n';
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i+1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === ',' || c === '\n' || c === '\r') {
        row.push(field.trim()); field = ''; closed = false;
        if (c !== ',') {
          if (row.some(Boolean)) rows.push(row);
          row = [];
        }
      } else if (closed) {
        if (!/\s/.test(c)) fail('CSV 引号后缺少逗号');
      } else if (c === '"') {
        if (field.trim()) fail('CSV 引号位置错误');
        quoted = true; field = '';
      } else field += c;
    }
    if (quoted) fail('CSV 双引号未闭合');
    return rows;
  }
  globalThis.parseEDA = (text, filename='') => {
    if (typeof text !== 'string' || text.length > 8_000_000 || /[\u0000\ufffd]/.test(text)) fail('请使用 UTF-8 文本，最多 800 万字符');
    text = text.trim();
    const parts = [], seen = new Set();
    let totalPins = 0;
    function add(ref, value, pkg, map, source) {
      const id = typeof ref === 'string' ? ref.trim() : '';
      if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(id) || Object.hasOwn(Object.prototype,id)) fail(`${source}：位号应为英文字母开头的字母、数字或下划线`);
      if (seen.has(id.toUpperCase())) fail(`重复位号 ${id}`);
      seen.add(id.toUpperCase());
      const pins = footprint(typeof pkg === 'string' ? pkg : '',id);
      if (parts.length >= 500 || (totalPins += pins.length) > 2000) fail('导入上限：500 个元件、2000 个引脚');
      const nets = pins.map(() => '');
      if (map !== null) {
        if (!record(map) || Object.keys(map).length !== pins.length) fail(`${id}：引脚数量与封装不符或缺少 pinInfoMap`);
        for (const [key,p] of Object.entries(map)) {
          if (!record(p) || !/^[1-9]\d*$/.test(key) || +key > pins.length || String(p.number) !== key) fail(`${id}：请核对物理脚号 ${key}，须从 1 连续编号`);
          if (typeof p.net !== 'string' || p.net.length > 128 || p.net.trim() !== p.net || /[\x00-\x1f<>]/.test(p.net) || Object.hasOwn(Object.prototype,p.net)) fail(`${id}.${key}：网络名称缺失或不支持`);
          nets[+key-1] = p.net;
        }
      }
      const label = String(value || pkg).trim();
      if (label.length > 160 || /[<>]/.test(label)) fail(`${id}：名称过长或含尖括号`);
      parts.push({id,label,pins,nets});
    }
    if (/\.enet$/i.test(filename) || text.startsWith('{')) {
      let doc;
      try { doc = JSON.parse(text); } catch { fail('无法解析 .enet，请从专业版导出 JSON 网表'); }
      if (doc?.version !== '2.0.0' || !record(doc.components)) fail('仅支持嘉立创 EDA 专业版 .enet 2.0.0');
      for (const [key,c] of Object.entries(doc.components)) {
        const p = c?.props;
        if (!record(p)) fail(`${key}：缺少 props`);
        if (p['Convert to PCB'] === 'no') continue;
        add(p.Designator,p.Value || p.DeviceName,p.FootprintName,c.pinInfoMap ?? undefined,key);
      }
    } else {
      const [header=[],...rows] = csv(text);
      const names = header.map(x => x.toLowerCase().replace(/\s/g,''));
      const col = (...aliases) => aliases.map(a => names.indexOf(a)).find(i => i>=0);
      const ref = col('designator','位号','ref','reference'), pkg = col('footprintname','封装名称','footprint','封装','package');
      const val = col('value','值','参数','comment','name','名称','型号');
      if (ref === undefined || pkg === undefined) fail('请导入 .enet 或包含位号和封装列的逗号分隔 CSV');
      rows.forEach((r,i) => {
        if (r.length !== header.length) fail(`CSV 第 ${i+2} 条列数不符，多位号请用双引号包围`);
        for (const id of r[ref].split(/[,，;；、\s]+/)) add(id,r[val],r[pkg],null,`CSV 第 ${i+2} 条`);
      });
    }
    if (!parts.length) fail('没有可导入的元件');
    return parts;
  };
})();
