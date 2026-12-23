(function (global) {
  'use strict';

  // ── 圖面批次操作 (不碰 DOM)：智慧接口、批次連線、陣列、合併、插入、拓樸排版 ──
  const D = global.HF_EQUIP;
  const TRIM = global.HF_TRIM;
  const GRID = 10;
  const snap = v => Math.round(v / GRID) * GRID;
  let seq = 0;
  const uid = p => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const byId = (st, id) => st.nodes.find(n => n.id === id);
  const defOf = n => D.EQUIP_DEFS[n.type] || D.EQUIP_DEFS.AHU;
  const box = n => ({ id: n.id, x: n.x, y: n.y, ...D.getSize(n) });

  // 編號拆成 前綴 + 起訖號：CH-01~04 → { pre:'CH-', a:1, b:4, w:2 }
  function parseTag(tag) {
    const m = String(tag || '').match(/^(.*?)(\d+)(?:\s*[~～]\s*(\d+))?$/);
    if (!m) return null;
    const a = parseInt(m[2], 10), b = m[3] ? parseInt(m[3], 10) : a;
    return b >= a && b - a < 200 ? { pre: m[1], a, b, w: m[2].length, range: Boolean(m[3]) } : null;
  }
  const fmtTag = (t, a, b) => t.pre + String(a).padStart(t.w, '0') + (b > a ? '~' + String(b).padStart(t.w, '0') : '');

  // 依原編號續編：CRAH-08 → CRAH-09；CH-01~04 → CH-05~08；中文尾碼則補 -02
  function nextTag(st, tag, abbr) {
    const r = parseTag(tag);
    const t = r || { pre: tag ? `${tag}-` : `${abbr}-`, w: 2 };
    const span = r ? r.b - r.a : 0;
    const used = new Set();
    st.nodes.forEach(n => { const q = parseTag(n.tag); if (q && q.pre === t.pre) for (let k = q.a; k <= q.b; k++) used.add(k); });
    let i = r ? r.b + 1 : (tag ? 2 : 1);
    const busy = s => { for (let k = s; k <= s + span; k++) if (used.has(k)) return true; return false; };
    while (busy(i)) i++;
    return fmtTag(t, i, i + span);
  }

  const usedPorts = (st, id) => {
    const s = {};
    st.pipes.forEach(p => {
      if (p.fromId === id) s[p.fromPortId] = (s[p.fromPortId] || 0) + 1;
      if (p.toId === id) s[p.toPortId] = (s[p.toPortId] || 0) + 1;
    });
    return s;
  };

  // 泵浦、集管等直通設備只能走一種流體：已接冷卻水就不能再接冰水
  function carriedLoop(st, n) {
    const role = defOf(n).role;
    if (role !== 'passthrough' && role !== 'distribution') return null;
    const p = st.pipes.find(x => (x.fromId === n.id || x.toId === n.id) && x.loopType && x.loopType !== 'BYPASS');
    return p ? p.loopType : null;
  }
  const family = l => (l === 'CHWR' ? 'CHWS' : l);
  function check(st, a, pa, b, pb) {
    const r = global.HF_HYD.validateConnection(a, pa, b, pb, st.pipes);
    if (!r.valid) return r;
    let loop = r.loopType;
    const la = carriedLoop(st, a), lb = carriedLoop(st, b);
    if (la && lb && family(la) !== family(lb)) return { valid: false, reason: `不同流體不可相接 (${la} ✕ ${lb})` };
    const need = la || lb;
    if (need && loop !== 'BYPASS' && family(need) !== family(loop)) {
      if ((pa.acceptLoops || [pa.loop]).includes(need) && (pb.acceptLoops || [pb.loop]).includes(need)) loop = need;
      else return { valid: false, reason: `${la ? a.tag : b.tag} 已走 ${need}，不可再接 ${loop}` };
    }
    return { valid: true, loopType: loop, reason: `合法連線 (${loop})` };
  }

  // 找兩台設備間最合理的接口；opt.aPort / opt.bPort 可指定其一
  function best(st, a, b, opt = {}) {
    if (!a || !b || a.id === b.id) return { valid: false, reason: '無效的設備' };
    let top = null, why = null;
    const scan = (up, dn, upPort, dnPort, rev) => {
      const uu = usedPorts(st, up.id), ud = usedPorts(st, dn.id);
      D.getPorts(up).forEach((pu, i) => {
        if (upPort && pu.id !== upPort) return;
        if (pu.flowDir === 'in') return;
        D.getPorts(dn).forEach((pd, j) => {
          if (dnPort && pd.id !== dnPort) return;
          if (pd.flowDir === 'out') return;
          const r = check(st, up, pu, dn, pd);
          if (!r.valid) { why = why || r.reason; return; }
          let s = 10 - i * 0.05 - j * 0.05 - (rev ? 8 : 0); // 照使用者指定的先後順序；只有順向是回水時才改接反向
          if (pu.loop === pd.loop) s += 4;
          if (!upPort && pu.loop === 'CHWR') s -= 6;
          if (!dnPort && pd.loop === 'CHWR') s -= 6;
          if (!dnPort && /^(sec_in|tcr_in)$/.test(pd.id)) s -= 7;
          if (!upPort && pu.id === 'cw_out' && defOf(up).role === 'source') s -= uu.cw_in ? 0 : 12; // 冷凝器已有供水時，再接水塔就是回水
          if (uu[pu.id]) s -= D.OUTS[up.type] ? 0.5 : 2; // 集管出口滿了會自動加開
          if (ud[pd.id]) s -= 1;
          if (!top || s > top.score) top = { valid: true, score: s, up, dn, pu, pd, loopType: r.loopType, reason: r.reason };
        });
      });
    };
    scan(a, b, opt.aPort, opt.bPort, false);
    scan(b, a, opt.bPort, opt.aPort, true);
    return top || { valid: false, reason: why || '沒有可相接的進出口' };
  }

  // 集管類出口已被占用時自動換下一個空接口，不夠就加開
  function freeOut(st, n, portId) {
    const o = D.OUTS[n.type];
    if (!o || !portId.startsWith(o.prefix)) return portId;
    const used = usedPorts(st, n.id);
    if (!used[portId]) return portId;
    const k = D.outCount(n);
    for (let i = 1; i <= k; i++) if (!used[o.prefix + i]) return o.prefix + i;
    if (k >= D.MAX_OUTS) return portId;
    n.outs = k + 1;
    return o.prefix + n.outs;
  }

  function addPipe(st, c, extra) {
    const p = {
      id: uid('p'), fromId: c.up.id, fromPortId: freeOut(st, c.up, c.pu.id), toId: c.dn.id, toPortId: c.pd.id,
      loopType: c.loopType, lengthM: 15, fittingPct: 25, material: (c.loopType === 'TCW' || c.loopType === 'PCW') ? 'sus' : 'steel', manualDn: null, ...extra
    };
    st.pipes.push(p);
    return p;
  }
  const linked = (st, a, b) => st.pipes.some(p => (p.fromId === a && p.toId === b) || (p.fromId === b && p.toId === a));

  function link(st, aId, bId, opt) {
    if (linked(st, aId, bId) && !(opt && (opt.aPort || opt.bPort))) return null;
    const c = best(st, byId(st, aId), byId(st, bId), opt);
    return c.valid ? addPipe(st, c) : null;
  }

  const byY = st => (p, q) => byId(st, p).y - byId(st, q).y;
  // 台數相同一對一；不同則平均分配 (8 台接 2 組 → 各 4 台)
  function linkGroups(st, A, B) {
    const a = [...A].sort(byY(st)), b = [...B].sort(byY(st));
    const many = a.length >= b.length ? a : b, few = many === a ? b : a;
    let n = 0;
    many.forEach((id, i) => {
      const f = few[Math.floor(i * few.length / many.length)];
      if (many === a ? link(st, id, f) : link(st, f, id)) n++;
    });
    [...A, ...B].forEach(id => tidyPorts(st, id));
    return n;
  }

  // 選取設備依畫面由左到右、同型成組，逐組串接
  function chain(st, ids) {
    const g = {};
    ids.map(id => byId(st, id)).filter(Boolean).forEach(n => { (g[n.type] = g[n.type] || []).push(n); });
    const cols = Object.values(g).map(l => ({ ids: l.map(n => n.id), x: l.reduce((s, n) => s + n.x, 0) / l.length })).sort((p, q) => p.x - q.x);
    let n = 0;
    for (let i = 0; i < cols.length - 1; i++) n += linkGroups(st, cols[i].ids, cols[i + 1].ids);
    return n;
  }

  // 集管出口依目標高低重新編排，避免支管交叉
  function tidyPorts(st, id) {
    const n = byId(st, id), o = n && D.OUTS[n.type];
    if (!o) return;
    const list = st.pipes.filter(p => (p.fromId === id && p.fromPortId.startsWith(o.prefix)) || (p.toId === id && p.toPortId.startsWith(o.prefix)));
    if (!list.length) return;
    n.outs = Math.min(D.MAX_OUTS, Math.max(D.outCount(n), list.length));
    const farY = p => {
      const otherId = p.fromId === id ? p.toId : p.fromId, pid = p.fromId === id ? p.toPortId : p.fromPortId;
      const t = byId(st, otherId);
      return t.y + (D.getPorts(t).find(x => x.id === pid)?.y || 0);
    };
    const start = Math.floor((n.outs - list.length) / 2);
    list.map(p => ({ p, y: farY(p) })).sort((a, b) => a.y - b.y).forEach(({ p }, i) => {
      const pid = o.prefix + Math.min(n.outs, start + i + 1);
      if (p.fromId === id) p.fromPortId = pid; else p.toPortId = pid;
    });
  }

  function copyNodes(st, ids, dx, dy, keepOuter) {
    const set = new Set(ids), map = {};
    const added = [];
    ids.map(id => byId(st, id)).filter(Boolean).sort((a, b) => a.y - b.y).forEach(o => {
      const c = { ...JSON.parse(JSON.stringify(o)), id: uid('n'), tag: nextTag(st, o.tag, defOf(o).abbr), x: snap(o.x + dx), y: snap(o.y + dy) };
      map[o.id] = c.id; st.nodes.push(c); added.push(c.id);
    });
    st.pipes.slice().forEach(p => {
      const inA = set.has(p.fromId), inB = set.has(p.toId);
      if (!inA && !inB) return;
      if (!(inA && inB) && !keepOuter) return;
      const c = { ...p, id: uid('p'), fromId: map[p.fromId] || p.fromId, toId: map[p.toId] || p.toId };
      if (!inA) c.fromPortId = freeOut(st, byId(st, c.fromId), c.fromPortId);
      if (!inB) c.toPortId = freeOut(st, byId(st, c.toId), c.toPortId);
      st.pipes.push(c);
    });
    return added;
  }

  function bounds(st, ids) {
    const b = ids.map(id => box(byId(st, id)));
    const x = Math.min(...b.map(v => v.x)), y = Math.min(...b.map(v => v.y));
    return { x, y, w: Math.max(...b.map(v => v.x + v.w)) - x, h: Math.max(...b.map(v => v.y + v.h)) - y };
  }

  // 陣列複製：往下排 n 份，保留與外部設備 (集管、泵組…) 的連線
  function array(st, ids, n) {
    const b = bounds(st, ids), step = b.h + 24;
    const all = [];
    for (let i = 1; i <= n; i++) all.push(...copyNodes(st, ids, 0, step * i, true));
    const ext = new Set();
    st.pipes.forEach(p => { if (all.includes(p.fromId)) ext.add(p.toId); if (all.includes(p.toId)) ext.add(p.fromId); });
    const mine = new Set([...ids, ...all]);
    separate(st, mine);
    ext.forEach(id => tidyPorts(st, id));
    return all;
  }

  // 同型同規格合併成一張卡 (×N 運 + M 備)
  function merge(st, ids) {
    const g = {};
    ids.map(id => byId(st, id)).filter(n => n && D.canGroup(defOf(n))).forEach(n => {
      const d = defOf(n);
      const k = [n.type, d.role === 'terminal' ? n.kw : '', n.dt, n.capRt || '', n.supT ?? ''].join('|');
      (g[k] = g[k] || []).push(n);
    });
    const kept = [], remap = {};
    let gone = 0;
    Object.values(g).filter(l => l.length > 1).forEach(l => {
      l.sort((a, b) => (a.isStandby ? 1 : 0) - (b.isStandby ? 1 : 0) || a.y - b.y);
      const k = l[0];
      const duty = l.filter(n => !n.isStandby).reduce((s, n) => s + D.dutyUnits(n), 0);
      const total = l.reduce((s, n) => s + D.dutyUnits(n) + D.standbyUnits(n), 0);
      k.qty = Math.max(1, duty);
      if (D.hasStandby(defOf(k))) k.standby = total - k.qty;
      delete k.isStandby;
      // 連號的話編號改寫成範圍：CRAH-01…08 → CRAH-01~08
      const ts = l.map(n => parseTag(n.tag));
      if (ts.every(t => t && t.pre === ts[0].pre)) {
        const nums = ts.flatMap(t => Array.from({ length: t.b - t.a + 1 }, (_, i) => t.a + i)).sort((a, b) => a - b);
        if (nums.every((v, i) => !i || v === nums[i - 1] + 1)) k.tag = fmtTag(ts[0], nums[0], nums[nums.length - 1]);
      }
      l.slice(1).forEach(n => { remap[n.id] = k.id; gone++; });
      kept.push(k.id);
    });
    if (!gone) return { kept, gone };
    st.nodes = st.nodes.filter(n => !remap[n.id]);
    const seen = {};
    st.pipes = st.pipes.filter(p => {
      const hit = remap[p.fromId] || remap[p.toId] || kept.includes(p.fromId) || kept.includes(p.toId);
      p.fromId = remap[p.fromId] || p.fromId; p.toId = remap[p.toId] || p.toId;
      if (!hit) return true;
      const k = `${p.fromId}|${p.toId}|${p.loopType}`;
      if (!seen[k]) { seen[k] = p; return true; }
      seen[k].lengthM = Math.max(Number(seen[k].lengthM) || 0, Number(p.lengthM) || 0); // 取最遠者，揚程偏安全
      return false;
    });
    st.nodes.forEach(n => {
      const o = D.OUTS[n.type];
      if (!o) return;
      const c = st.pipes.filter(p => (p.fromId === n.id && p.fromPortId.startsWith(o.prefix)) || (p.toId === n.id && p.toPortId.startsWith(o.prefix))).length;
      if (n.outs > o.base) n.outs = Math.max(o.base, c);
      tidyPorts(st, n.id);
    });
    return { kept, gone };
  }

  // 一張 ×N 的卡展開成 N 張獨立卡 (連線一併複製，備用機標記為備用)
  function split(st, id) {
    const n = byId(st, id);
    const duty = D.dutyUnits(n), sb = D.standbyUnits(n), tot = duty + sb;
    if (tot < 2) return [];
    n.qty = 1; n.standby = 0;
    const t = parseTag(n.tag);
    if (t && t.range) n.tag = fmtTag(t, t.a, t.a);
    const all = [id, ...array(st, [id], tot - 1)];
    all.slice(duty).forEach(i => { byId(st, i).isStandby = true; });
    return all;
  }

  // 一張卡代表多台時，「整張是備用機」不再成立
  function fixStandby(n) { if (n.isStandby && D.dutyUnits(n) + D.standbyUnits(n) > 1) delete n.isStandby; }

  function newNode(st, type, x, y) {
    const def = D.EQUIP_DEFS[type];
    // 沿用圖上最近一台同型設備的設計參數，不必每台重打
    const same = [...st.nodes].reverse().find(n => n.type === type);
    const node = {
      id: uid('n'), type, tag: nextTag(st, null, def.abbr), x: 0, y: 0,
      qty: 1, kw: def.defaultKw, dt: def.defaultDt, equipDpKpa: def.defaultEquipDp, trim: TRIM.getTrim({}, def)
    };
    if (same) {
      ['kw', 'dt', 'equipDpKpa', 'supT', 'cop', 'capRt', 'eta', 'approach', 'secDpKpa', 'cwDt', 'condDpKpa', 'cwSupT', 'staticLiftM', 'trimDp', 'trim'].forEach(k => {
        if (same[k] != null) node[k] = JSON.parse(JSON.stringify(same[k]));
      });
    }
    const s = D.getSize(node);
    node.x = snap(x - s.w / 2); node.y = snap(y - s.h / 2);
    return node;
  }
  function addNode(st, type, x, y) {
    const n = newNode(st, type, x, y);
    n.y = freeY(st, n);
    st.nodes.push(n);
    return n;
  }
  const hit = (a, b, pad) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  function freeY(st, n) {
    const b = box(n);
    for (let i = 0; i < 200; i++) {
      const o = st.nodes.filter(x => x.id !== n.id).map(box).find(x => hit(b, x, 10));
      if (!o) break;
      b.y = snap(o.y + o.h + 20);
    }
    return b.y;
  }

  // 接管只差幾 px 沒對齊時，微調設備高度讓管線拉直
  function straighten(st, id, tol = 14) {
    const n = byId(st, id);
    let dy = null;
    st.pipes.forEach(p => {
      if (p.fromId !== id && p.toId !== id) return;
      const mine = p.fromId === id, o = byId(st, mine ? p.toId : p.fromId);
      const a = D.getPorts(n).find(x => x.id === (mine ? p.fromPortId : p.toPortId));
      const b = o && D.getPorts(o).find(x => x.id === (mine ? p.toPortId : p.fromPortId));
      if (!a || !b || !/[EW]/.test(a.dir) || !/[EW]/.test(b.dir)) return;
      const d = o.y + b.y - n.y - a.y;
      if (Math.abs(d) <= tol && (dy == null || Math.abs(d) < Math.abs(dy))) dy = d;
    });
    if (dy) n.y += dy;
  }

  function insertOnPipe(st, pipeId, type) {
    const p = st.pipes.find(x => x.id === pipeId);
    if (!p) return { ok: false, reason: '找不到管段' };
    let up = byId(st, p.fromId), dn = byId(st, p.toId), upP = p.fromPortId, dnP = p.toPortId;
    if (D.getPorts(up).find(x => x.id === upP)?.flowDir === 'in') [up, dn, upP, dnP] = [dn, up, dnP, upP];
    const ub = box(up), db = box(dn);
    const n = newNode(st, type, (ub.x + ub.w + db.x) / 2, (ub.y + ub.h / 2 + db.y + db.h / 2) / 2);
    const rest = { nodes: [...st.nodes, n], pipes: st.pipes.filter(x => x.id !== pipeId) };
    const c1 = best(rest, up, n, { aPort: upP });
    if (!c1.valid || c1.up !== up) return { ok: false, reason: `${defOf(n).name} 無法接在此管段` };
    const probe = { nodes: rest.nodes, pipes: [...rest.pipes, { id: '_', fromId: up.id, toId: n.id, fromPortId: upP, toPortId: c1.pd.id, loopType: p.loopType }] };
    const c2 = best(probe, n, dn, { bPort: dnP });
    if (!c2.valid || c2.up !== n) return { ok: false, reason: `${defOf(n).name} 無法接在此管段` };
    // 間距不夠就把下游整排往右推
    const s = D.getSize(n), need = s.w + 90, gap = db.x - (ub.x + ub.w);
    if (gap < need && db.x > ub.x) {
      const sh = snap(need - gap + 5), lim = db.x;
      st.nodes.forEach(x => { if (x.x >= lim - 40) x.x += sh; });
      n.x = snap(ub.x + ub.w + 45);
    }
    st.nodes.push(n);
    st.pipes = rest.pipes;
    const len = Number(p.lengthM) || 0, half = Math.round(len / 2 * 10) / 10;
    const keep = { fittingPct: p.fittingPct, material: p.material };
    st.pipes.push({ ...p, id: uid('p'), fromId: up.id, fromPortId: upP, toId: n.id, toPortId: c1.pd.id, lengthM: half });
    addPipe(st, { ...c2, loopType: p.loopType }, { ...keep, lengthM: Math.round((len - half) * 10) / 10 });
    n.y = freeY({ nodes: st.nodes }, n);
    straighten(st, n.id);
    return { ok: true, node: n };
  }

  // 重疊時往下推開
  function separate(st, only) {
    const list = [...st.nodes].sort((a, b) => a.y - b.y || a.x - b.x);
    const placed = [];
    list.forEach(n => {
      if (!only || only.has(n.id)) {
        for (let i = 0; i < 200; i++) {
          const o = placed.map(box).find(x => hit(box(n), x, 12));
          if (!o) break;
          n.y = snap(o.y + o.h + 20);
        }
      }
      placed.push(n);
    });
  }

  function setCompact(st, on) {
    if (D.VIEW.compact === on) return;
    D.VIEW.compact = on;
    const fx = on ? 0.74 : 1 / 0.74, fy = on ? 0.5 : 2;
    st.nodes.forEach(n => { n.x = snap(n.x * fx); n.y = snap(n.y * fy); });
    separate(st);
  }

  function align(st, ids, mode) {
    const l = ids.map(id => byId(st, id)).filter(Boolean);
    if (l.length < 2) return;
    if (mode === 'left') { const x = Math.min(...l.map(n => n.x)); l.forEach(n => { n.x = x; }); separate(st, new Set(ids)); }
    if (mode === 'top') { const y = Math.min(...l.map(n => n.y)); l.forEach(n => { n.y = y; }); }
    if (mode === 'vdist') {
      l.sort((a, b) => a.y - b.y);
      const hs = l.map(n => D.getSize(n).h), span = l[l.length - 1].y + hs[hs.length - 1] - l[0].y;
      const gap = Math.max(12, (span - hs.reduce((a, b) => a + b, 0)) / (l.length - 1));
      let y = l[0].y;
      l.forEach((n, i) => { n.y = snap(y); y += hs[i] + gap; });
    }
  }

  // ── 拓樸排版：依水流方向分欄，欄內依上下游重心排序，再以接口高度對齊拉直 ──
  function autoLayout(st, comp) {
    const N = st.nodes, id2 = {};
    N.forEach(n => { id2[n.id] = n; });
    const acc = n => defOf(n).role === 'accessory';
    const kids = {}, pars = {};
    N.forEach(n => { kids[n.id] = []; pars[n.id] = []; });
    const portY = (n, pid) => D.getPorts(n).find(p => p.id === pid)?.y || 0;
    st.pipes.forEach(p => {
      const r = comp.pipeResults[p.id];
      if (!r || r.isReturn || acc(id2[r.upId]) || acc(id2[r.dnId])) return;
      kids[r.upId].push({ id: r.dnId, me: r.upPort.id, it: r.dnPort.id, p });
      pars[r.dnId].push({ id: r.upId, me: r.dnPort.id, it: r.upPort.id, p });
    });
    const rank = {}, state = {}, topo = [];
    const visit = id => {
      if (state[id]) return;
      state[id] = 1;
      kids[id].forEach(k => { if (state[k.id] !== 1) visit(k.id); });
      state[id] = 2; topo.unshift(id);
    };
    [...N].sort((a, b) => b.y - a.y).filter(n => !acc(n)).forEach(n => { if (!pars[n.id].length) visit(n.id); });
    N.filter(n => !acc(n)).forEach(n => visit(n.id));
    const pos = {}; topo.forEach((id, i) => { pos[id] = i; });
    topo.forEach(id => { rank[id] = Math.max(0, ...pars[id].filter(p => pos[p.id] < pos[id]).map(p => rank[p.id] + 1)); });
    [...topo].reverse().forEach(id => {
      const ks = kids[id].filter(k => pos[k.id] > pos[id]);
      if (ks.length && !pars[id].length) rank[id] = Math.max(0, Math.min(...ks.map(k => rank[k.id])) - 1);
    });
    const cols = [];
    // 欄內初始次序：深度優先走訪序，同一支路的末端自然相鄰
    const order = {}; let c = 0;
    const dfs = id => { if (order[id] != null) return; order[id] = c++; [...kids[id]].sort((a, b) => id2[a.id].y - id2[b.id].y).forEach(k => dfs(k.id)); };
    [...topo].sort((a, b) => rank[a] - rank[b] || id2[a].y - id2[b].y).forEach(dfs);
    topo.forEach(id => { (cols[rank[id]] = cols[rank[id]] || []).push(id); });
    const used = cols.filter(Boolean);
    used.forEach(l => l.sort((a, b) => order[a] - order[b]));
    const idx = {}; const reidx = l => l.forEach((id, i) => { idx[id] = (i + 0.5) / l.length; });
    used.forEach(reidx);
    const bary = (id, side) => side[id].length ? side[id].reduce((s, k) => s + idx[k.id], 0) / side[id].length : idx[id];
    for (let s = 0; s < 7; s++) { // 以「依上游」收尾，同一集管的末端才會連續
      (s % 2 ? [...used].reverse() : used).forEach(l => {
        const v = {}; l.forEach(id => { v[id] = bary(id, s % 2 ? kids : pars); });
        l.sort((a, b) => v[a] - v[b]); reidx(l);
      });
    }
    // y 座標：保序回歸 (PAV)，在不重疊前提下最接近理想高度
    const gap = D.VIEW.compact ? 18 : 34;
    const place = (l, want) => {
      let off = 0; const o = l.map(id => { const v = off; off += D.getSize(id2[id]).h + gap; return v; });
      const blk = [];
      l.forEach((id, i) => {
        blk.push({ s: want(id) - o[i], n: 1, from: i });
        while (blk.length > 1 && blk[blk.length - 2].s / blk[blk.length - 2].n > blk[blk.length - 1].s / blk[blk.length - 1].n) {
          const b = blk.pop(); blk[blk.length - 1].s += b.s; blk[blk.length - 1].n += b.n;
        }
      });
      let i = 0;
      blk.forEach(b => { for (let k = 0; k < b.n; k++, i++) id2[l[i]].y = b.s / b.n + o[i]; });
    };
    used.forEach(l => place(l, () => 0));
    const want = side => id => {
      const s = side[id];
      if (!s.length) return id2[id].y;
      return s.reduce((t, k) => t + id2[k.id].y + portY(id2[k.id], k.p[k.id === k.p.fromId ? 'fromPortId' : 'toPortId']) - portY(id2[id], k.p[id === k.p.fromId ? 'fromPortId' : 'toPortId']), 0) / s.length;
    };
    for (let s = 0; s < 14; s++) {
      if (s === 2 || s === 8) topo.forEach(id => tidyPorts(st, id));
      (s % 2 ? used : [...used].reverse()).forEach(l => {
        const w = want(s % 2 ? pars : kids), v = {};
        l.forEach(id => { v[id] = w(id); });
        place(l, id => v[id]);
      });
    }
    const colW = D.VIEW.compact ? 168 : 208;
    let x = 60;
    used.forEach((l, ci) => {
      l.forEach(id => { id2[id].x = snap(x); id2[id].y = Math.round(id2[id].y); });
      // 欄距依該欄車道數放寬
      const lanes = Math.max(1, ...l.map(id => kids[id].length));
      x += colW + Math.max(D.VIEW.compact ? 54 : 116, 44 + Math.min(14, lanes) * 9);
    });
    // 定壓/補水等附件掛在所接設備下方
    N.filter(acc).forEach(n => {
      const p = st.pipes.find(q => q.fromId === n.id || q.toId === n.id);
      const h = p && id2[p.fromId === n.id ? p.toId : p.fromId];
      if (h) { n.x = h.x - 60; n.y = h.y + D.getSize(h).h + 40; } else { n.x = 60; n.y = Math.max(0, ...N.filter(m => m !== n).map(m => m.y + D.getSize(m).h)) + 40; }
    });
    separate(st, new Set(N.filter(acc).map(n => n.id)));
    topo.forEach(id => tidyPorts(st, id));
    const minY = Math.min(...N.map(n => n.y));
    N.forEach(n => { n.y = Math.round(n.y - minY + 60); });
  }

  global.HF_OPS = { fixStandby, snap, uid, byId, box, best, check, addPipe, freeOut, link, linkGroups, chain, tidyPorts, copyNodes, array, merge, split, addNode, newNode, insertOnPipe, straighten, separate, setCompact, align, autoLayout, bounds, nextTag };
})(typeof window !== 'undefined' ? window : globalThis);
