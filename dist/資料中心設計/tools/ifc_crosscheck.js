// IFC 解析對照工具（2026-12-01 審查用）：用 web-ifc 當獨立對照，比對 IfcImport.parseIfc 的構件外框與管段長度。
// 用法：node --max-old-space-size=6144 tools/ifc_crosscheck.js . "docs/<樣本>.ifc" <輸出.txt>
// 結果：完整性（web-ifc 有、我們沒有的構件）、外框誤差分布、誤差 > 50 mm 的族群、管段長度合理性。
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const [root, ifcPath, outPath] = process.argv.slice(2);
const WebIFC = require(path.join(root, 'node_modules/web-ifc/web-ifc-api-node.js'));

(async () => {
  const ctx = { console, Math };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/ifc_import.js'), 'utf8') + '\nthis.IfcImport = IfcImport;', ctx);
  const text = fs.readFileSync(ifcPath, 'utf8');
  const ours = ctx.IfcImport.parseIfc(text);

  const api = new WebIFC.IfcAPI();
  api.SetWasmPath(path.join(root, 'node_modules/web-ifc/'), true);
  await api.Init();
  const model = api.OpenModel(new Uint8Array(fs.readFileSync(ifcPath)), { COORDINATE_TO_ORIGIN: false });
  // web-ifc 幾何單位是公尺；本檔為 mm
  const box = new Map();
  api.StreamAllMeshes(model, mesh => {
    const id = mesh.expressID;
    let b = box.get(id);
    if (!b) { b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity }; box.set(id, b); }
    const n = mesh.geometries.size();
    for (let i = 0; i < n; i++) {
      const pg = mesh.geometries.get(i);
      const geom = api.GetGeometry(model, pg.geometryExpressID);
      const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
      const m = pg.flatTransformation; // column-major 4x4
      for (let k = 0; k < v.length; k += 6) {
        const x = v[k], y = v[k + 1], z = v[k + 2];
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
        const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
        const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        if (wx < b.x0) b.x0 = wx; if (wx > b.x1) b.x1 = wx;
        if (wy < b.y0) b.y0 = wy; if (wy > b.y1) b.y1 = wy;
        if (wz < b.z0) b.z0 = wz; if (wz > b.z1) b.z1 = wz;
      }
      geom.delete();
    }
  });

  // web-ifc 是 Y 朝上（IFC 的 Z → web-ifc 的 Y，IFC 的 Y → web-ifc 的 -Z）
  const toIfc = b => ({ x0: b.x0 * 1000, x1: b.x1 * 1000, y0: -b.z1 * 1000, y1: -b.z0 * 1000, z0: b.y0 * 1000, z1: b.y1 * 1000 });

  // 我們的 OBB → 世界 AABB
  const ourAabb = it => {
    const c = Math.cos(it.rotRad), s = Math.sin(it.rotRad);
    const hx = Math.abs(c) * it.w / 2 + Math.abs(s) * it.d / 2;
    const hy = Math.abs(s) * it.w / 2 + Math.abs(c) * it.d / 2;
    return { x0: it.x - hx, x1: it.x + hx, y0: it.y - hy, y1: it.y + hy, z0: it.z, z1: it.z + it.h };
  };

  const lines = [];
  const ourIds = new Set(ours.items.map(i => i.id));
  const countedIds = new Set(ours.counted.map(i => i.id));
  const wiIds = [...box.keys()];
  const onlyWebIfc = wiIds.filter(id => !ourIds.has(id) && !countedIds.has(id));
  lines.push(`web-ifc 有幾何的構件 ${wiIds.length}；我們有幾何 ${ours.items.length}、只統計 ${ours.counted.length}`);
  const typeOf = id => { try { return api.GetLineType(model, id); } catch (_) { return 0; } };
  const nameOf = id => { try { const l = api.GetLine(model, id); return (l.Name && l.Name.value) || ''; } catch (_) { return ''; } };
  const onlyByType = {};
  onlyWebIfc.forEach(id => { const t = api.GetNameFromTypeCode ? api.GetNameFromTypeCode(typeOf(id)) : typeOf(id); onlyByType[t] = (onlyByType[t] || 0) + 1; });
  lines.push(`web-ifc 有、我們沒有的構件 ${onlyWebIfc.length}：${JSON.stringify(onlyByType)}`);
  const missingGeom = ours.items.filter(i => !box.has(i.id));
  lines.push(`我們有、web-ifc 沒幾何的構件 ${missingGeom.length}`);

  // 尺寸／位置差
  const rows = [];
  ours.items.forEach(it => {
    const b = box.get(it.id);
    if (!b) return;
    const w = toIfc(b), o = ourAabb(it);
    const d = Math.max(Math.abs(w.x0 - o.x0), Math.abs(w.x1 - o.x1), Math.abs(w.y0 - o.y0), Math.abs(w.y1 - o.y1), Math.abs(w.z0 - o.z0), Math.abs(w.z1 - o.z1));
    rows.push({ id: it.id, fam: it.family, type: it.ifcType, d, w, o });
  });
  const buckets = { '≤5 mm': 0, '5–50 mm': 0, '50–500 mm': 0, '>500 mm': 0 };
  rows.forEach(r => { buckets[r.d <= 5 ? '≤5 mm' : r.d <= 50 ? '5–50 mm' : r.d <= 500 ? '50–500 mm' : '>500 mm']++; });
  lines.push(`外框誤差分布（6 個面最大偏差）：${JSON.stringify(buckets)}`);
  // 依族群彙整誤差大的
  const byFam = {};
  rows.filter(r => r.d > 50).forEach(r => {
    const k = `${r.type}|${r.fam}`;
    const g = byFam[k] || (byFam[k] = { n: 0, max: 0, ex: r });
    g.n++; if (r.d > g.max) { g.max = r.d; g.ex = r; }
  });
  lines.push('誤差 > 50 mm 的族群（數量、最大偏差、例：web-ifc 尺寸 vs 我們）：');
  Object.entries(byFam).sort((a, b) => b[1].max - a[1].max).forEach(([k, g]) => {
    const f = x => `${Math.round(x.x1 - x.x0)}×${Math.round(x.y1 - x.y0)}×${Math.round(x.z1 - x.z0)}@z${Math.round(x.z0)}`;
    lines.push(`  ${g.n}\t${Math.round(g.max)} mm\t${k}\twebifc ${f(g.ex.w)} | ours ${f(g.ex.o)}`);
  });
  // 管段長度：我們的 length vs web-ifc 世界外框（軸向對齊的直管，最長邊＝長度）
  let segN = 0, segOk = 0, sumOurs = 0, sumWi = 0;
  const segBad = [];
  ours.counted.filter(r => r.length > 0).forEach(r => {
    const b = box.get(r.id); if (!b) return;
    const w = toIfc(b);
    const ex = [w.x1 - w.x0, w.y1 - w.y0, w.z1 - w.z0].sort((a, b) => b - a);
    const diag = Math.hypot(ex[0], ex[1], ex[2]);
    segN++; sumOurs += r.length; sumWi += ex[0];
    // 我們的長度應介於「最長邊－直徑」與「對角線」之間
    if (r.length <= diag + 5 && r.length >= ex[0] - ex[1] - 5) segOk++; else segBad.push({ fam: r.family, ours: Math.round(r.length), wiMax: Math.round(ex[0]), diag: Math.round(diag) });
  });
  lines.push(`管段長度：${segN} 段，合理 ${segOk}；總長 我們 ${(sumOurs / 1000).toFixed(1)} m、web-ifc 最長邊合計 ${(sumWi / 1000).toFixed(1)} m`);
  const badFam = {};
  segBad.forEach(s => { const g = badFam[s.fam] || (badFam[s.fam] = { n: 0, ex: s }); g.n++; });
  Object.entries(badFam).sort((a, b) => b[1].n - a[1].n).slice(0, 10).forEach(([f, g]) => lines.push(`  不合理 ${g.n}\t${f}\t例 ours ${g.ex.ours} / webifc 最長邊 ${g.ex.wiMax} / 對角 ${g.ex.diag}`));
  const noLen = ours.counted.filter(r => /SEGMENT/.test(r.ifcType) && !(r.length > 0)).length;
  lines.push(`管段沒有算出長度：${noLen}`);
  fs.writeFileSync(outPath, lines.join('\n'));
  console.log(lines.slice(0, 6).join('\n'));
  api.CloseModel(model);
})().catch(e => { console.error(e); process.exit(1); });
