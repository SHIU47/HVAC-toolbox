/* 管網圖（主要操作區）：末端在左、風機在右，線寬代表管徑。＋ 為加上游支管 */
const Network = (() => {
    const CW = 196, RH = 80, L = 18, TOP = 40, EQ = 128;
    function svg(t, { esc, nf, T, sel, plus }) {
        const pos = new Map();
        let row = 0, deep = 0;
        const walk = (r, d) => {
            deep = Math.max(deep, d);
            const ys = r.kids.map(id => walk(t.by.get(id), d + 1)), y = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : TOP + RH * row++;
            pos.set(r.id, { d, y });
            return y;
        };
        const ry = t.roots.map(r => walk(r, 0)), jx = L + (deep + 1) * CW, W = jx + EQ + 96, H = TOP + (row - 1) * RH + 52, fy = (ry[0] + ry[ry.length - 1]) / 2, fx = jx + EQ + 48;
        const maxD = Math.max(...t.rows.map(r => Math.sqrt(Exhaust.area(r.seg)))), x1 = d => L + (deep - d + 1) * CW;
        const add = (x, y, id, label) => `<g class="plus" data-plus="${id}" tabindex="0" role="button" aria-label="${esc(label)}"><title>${esc(label)}</title><circle cx="${x}" cy="${y}" r="17" class="pad"/><circle cx="${x}" cy="${y}" r="11"/><path d="M${x - 5} ${y}h10M${x} ${y - 5}v10"/></g>`;
        const line = r => {
            const q = pos.get(r.id), b = x1(q.d), a = b - CW, par = t.by.get(r.seg.to), ty = par ? pos.get(par.id).y : fy;
            const size = r.seg.shape === 'rect' ? `${r.seg.W}×${r.seg.H}` : `ø${r.seg.D}`, w = 3 + 8 * Math.sqrt(Exhaust.area(r.seg)) / maxD, lv = Math.max(0, ...r.warn.map(x => x.lv), r.Q > 0 ? { damp: 1, big: 2 }[r.bal] || 0 : 0);
            const ch = [...r.seg.name], nm = ch.length > 11 ? ch.slice(0, 10).join('') + '…' : r.seg.name;
            return `<g class="ns${r.crit ? ' crit' : ''}${r.id === sel ? ' sel' : ''} w${lv}" data-go="${r.id}" tabindex="0" role="button" aria-pressed="${r.id === sel}" aria-label="${esc(`${r.seg.name} ${size} ${nf(r.Q, 0)} CMH ${nf(r.V)} m/s`)}">
                <rect x="${a + 15}" y="${q.y - 33}" width="${CW - 30}" height="66" rx="9" class="hit"/><path d="M${a} ${q.y}H${b}${ty !== q.y ? `V${ty}` : ''}" stroke-width="${w.toFixed(1)}"/>
                <text x="${a + 24}" y="${q.y - 14}" class="nm">${esc(nm)}</text>${lv ? `<g class="al"><circle cx="${b - 28}" cy="${q.y - 19}" r="8"/><text x="${b - 28}" y="${q.y - 15}" text-anchor="middle">!</text></g>` : ''}
                <text x="${a + 24}" y="${q.y + 24}">${size}</text><text x="${b - 22}" y="${q.y + 24}" text-anchor="end" class="v${r.warn.some(x => x.k === 'fast' || x.k === 'noQ') ? ' bad' : r.warn.some(x => x.k === 'slow') ? ' wrn' : ''}">${nf(r.V)} m/s</text></g>`;
        };
        const rows = [...t.rows].sort((a, b) => !!a.crit - !!b.crit);                    // 最不利路徑畫在最上層
        return `<svg class="net" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${rows.map(line).join('')}
            <g class="end" data-tab="fan" tabindex="0" role="button" aria-label="${esc(T.tabs.fan)}"><path d="M${jx} ${fy}H${fx - 22}" stroke-width="6"/><rect x="${jx + 22}" y="${fy - 25}" width="84" height="50" rx="9"/><text x="${jx + 64}" y="${fy - 4}" text-anchor="middle" class="nm">${T.lEq}</text><text x="${jx + 64}" y="${fy + 14}" text-anchor="middle">${nf(t.equip, 0)} Pa</text>
            <circle cx="${fx}" cy="${fy}" r="24"/><path d="M${fx} ${fy - 15}c10 2 10 10 0 15c-10 5-10 13 0 15M${fx - 15} ${fy}c2-10 10-10 15 0c5 10 13 10 15 0" class="bl"/><text x="${fx}" y="${fy + 42}" text-anchor="middle" class="nm">${T.fan}</text></g>
            ${t.rows.map(r => add(x1(pos.get(r.id).d) - CW, pos.get(r.id).y, r.id, plus(r.seg.name))).join('')}${add(jx, fy, 0, plus(T.fan))}</svg>`;
    }
    return { svg };
})();
