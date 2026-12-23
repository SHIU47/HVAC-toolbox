/**
 * equipment_designer.js - Reusable Equipment Designer Component (V10)
 */
(function(window) {
    'use strict';

    // V12.2 U-P1-3 (2B)：全站單一來源之 IT 設備預設規格表（GB300 統一為 187 kW / 87% 液冷）
    const QUICK_ADD_CATALOG = {
        GPU: [
            { model: 'NVIDIA Vera Rubin VR200 NVL72', itLoadKw: 227, liquidPct: 95, airPct: 5, category: 'GPU' },
            { model: 'NVIDIA Blackwell GB300 NVL72', itLoadKw: 187, liquidPct: 87, airPct: 13, category: 'GPU' },
            { model: 'AMD Helios', itLoadKw: 246, liquidPct: 89, airPct: 11, category: 'GPU' },
            { model: 'NVIDIA Blackwell GB200 NVL72', itLoadKw: 120, liquidPct: 90, airPct: 10, category: 'GPU' },
            { model: 'NVIDIA DGX H200 (8-GPU HGX)', itLoadKw: 13, liquidPct: 63, airPct: 37, category: 'GPU' }
        ],
        IB: [
            { model: 'NDR Leaf Switch (64p)', itLoadKw: 6, liquidPct: 0, airPct: 100, category: 'IB' },
            { model: 'NDR Spine Switch (Modular)', itLoadKw: 15, liquidPct: 0, airPct: 100, category: 'IB' },
            { model: 'XDR Spine Switch 800G', itLoadKw: 20, liquidPct: 0, airPct: 100, category: 'IB' }
        ],
        CIN: [
            { model: 'CIN Leaf Rack (Cluster Interconnect Network)', itLoadKw: 45, liquidPct: 100, airPct: 0, category: 'CIN' },
            { model: '400G Spine Chassis', itLoadKw: 12, liquidPct: 0, airPct: 100, category: 'CIN' },
            { model: '100G Leaf Switch (ToR)', itLoadKw: 8, liquidPct: 0, airPct: 100, category: 'CIN' }
        ],
        'N/S': [
            { model: 'Border Core Router', itLoadKw: 12, liquidPct: 0, airPct: 100, category: 'N/S' },
            { model: 'NGFW & SLB Firewall', itLoadKw: 10, liquidPct: 0, airPct: 100, category: 'N/S' },
            { model: 'N/S TAN Rack (Tenant Access Network)', itLoadKw: 15, liquidPct: 0, airPct: 100, category: 'N/S' }
        ],
        STG: [
            { model: 'NVMe Flash Storage JBOF', itLoadKw: 18, liquidPct: 0, airPct: 100, category: 'STG' },
            { model: 'Lustre / GPFS Storage', itLoadKw: 22, liquidPct: 0, airPct: 100, category: 'STG' }
        ],
        MGMT: [
            { model: 'SMN / K8s Cluster Rack', itLoadKw: 10, liquidPct: 0, airPct: 100, category: 'MGMT' },
            { model: 'SMN Rack (Secure Management Network / OOB)', itLoadKw: 15, liquidPct: 0, airPct: 100, category: 'MGMT' }
        ],
        SPARE: [
            { model: 'LC Spare Rack (Liquid Cooled Spare)', itLoadKw: 45, liquidPct: 100, airPct: 0, category: 'SPARE' }
        ],
        CME: [
            { model: 'CME Rack (Context Memory Extension)', itLoadKw: 35, liquidPct: 0, airPct: 100, category: 'CME' }
        ]
    };
    window.IT_EQUIP_CATALOG = QUICK_ADD_CATALOG;

    // 輕量表單 Modal（取代連環原生 prompt）
    window.IT_MODAL = {
        open({ title, fields, confirmLabel, cancelLabel, onConfirm }) {
            if (typeof document === 'undefined' || !document.body) return;
            const prev = document.getElementById('itFormModal');
            if (prev) prev.remove();
            const esc = (s) => (window.UIKit && window.UIKit.escapeHTML ? window.UIKit.escapeHTML(String(s ?? '')) : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
            const t = (k, fb) => (window.I18N ? window.I18N.t(k, null, fb) : fb);
            const overlay = document.createElement('div');
            overlay.id = 'itFormModal';
            overlay.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs';
            const fieldsHtml = (fields || []).map(f => {
                const id = 'itModalField_' + f.name;
                if (f.type === 'select') {
                    const opts = (f.options || []).map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(f.value ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
                    return `<label class="block space-y-1"><span class="text-xs font-bold text-slate-700">${esc(f.label)}</span><select id="${id}" class="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white">${opts}</select></label>`;
                }
                if (f.type === 'checkbox') {
                    return `<label class="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1"><input id="${id}" type="checkbox" ${f.value ? 'checked' : ''} class="rounded border-slate-300"><span>${esc(f.label)}</span></label>`;
                }
                const attrs = f.type === 'number' ? `min="${f.min ?? ''}" max="${f.max ?? ''}" step="${f.step ?? '1'}"` : '';
                return `<label class="block space-y-1"><span class="text-xs font-bold text-slate-700">${esc(f.label)}</span><input id="${id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${attrs} class="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"></label>`;
            }).join('');
            overlay.innerHTML = `<form class="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden" id="itFormModalForm">
                <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <h3 class="text-sm font-black text-slate-900">${esc(title || '')}</h3>
                    <button type="button" id="itFormModalClose" class="text-slate-400 hover:text-slate-700 text-lg font-bold leading-none px-1">✕</button>
                </div>
                <div class="p-5 space-y-3">${fieldsHtml}</div>
                <div class="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                    <button type="button" id="itFormModalCancel" class="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-lg transition">${esc(cancelLabel || t('template.modalCancel', '取消'))}</button>
                    <button type="submit" class="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition">${esc(confirmLabel || t('template.modalConfirm', '確定'))}</button>
                </div>
            </form>`;
            document.body.appendChild(overlay);
            const close = () => overlay.remove();
            overlay.querySelector('#itFormModalClose').onclick = close;
            overlay.querySelector('#itFormModalCancel').onclick = close;
            overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
            overlay.querySelector('#itFormModalForm').onsubmit = (e) => {
                e.preventDefault();
                const vals = {};
                (fields || []).forEach(f => {
                    const el = overlay.querySelector('#itModalField_' + f.name);
                    if (!el) return;
                    vals[f.name] = f.type === 'checkbox' ? !!el.checked : (f.type === 'number' ? parseFloat(el.value) : el.value);
                });
                close();
                if (typeof onConfirm === 'function') onConfirm(vals);
            };
        }
    };

    const EquipmentDesigner = {
        _renderTimers: {},
        scheduleRender(containerId, options) {
            if (this._renderTimers[containerId]) clearTimeout(this._renderTimers[containerId]);
            this._renderTimers[containerId] = setTimeout(() => {
                delete this._renderTimers[containerId];
                this.render(containerId, options);
            }, 0);
        },

        render(containerId, options) {
            const container = document.getElementById(containerId);
            if (!container) return;

            if (this._renderTimers[containerId]) {
                clearTimeout(this._renderTimers[containerId]);
                delete this._renderTimers[containerId];
            }

            const activeEl = (typeof document !== 'undefined') ? document.activeElement : null;
            const activeId = (activeEl && activeEl.id) ? activeEl.id : null;
            const selStart = (activeEl && typeof activeEl.selectionStart === 'number') ? activeEl.selectionStart : null;
            const selEnd = (activeEl && typeof activeEl.selectionEnd === 'number') ? activeEl.selectionEnd : null;

            const eqList = options.equipment || [];
            const lossPct = options.electricalLossFactorPct || 8.0;
            const allowGpu = options.allowGpu !== false;

            let totalItKw = 0;
            let liquidHeatKw = 0;
            let airHeatKw = 0;

            eqList.forEach(item => {
                const qty = item.qty || 1;
                const it = (item.itLoadKw || 0) * qty;
                const liq = it * ((item.liquidPct || 0) / 100);
                const air = it - liq;
                totalItKw += it;
                liquidHeatKw += liq;
                airHeatKw += air;
            });
            const dlcPct = totalItKw > 0 ? (liquidHeatKw / totalItKw) * 100 : 0;

            let chipsHtml = '';
            const categories = allowGpu ? ['GPU', 'IB', 'CIN', 'N/S', 'STG', 'MGMT'] : ['IB', 'CIN', 'N/S', 'STG', 'MGMT'];
            categories.forEach(cat => {
                chipsHtml += '<div class="flex items-center gap-1.5 flex-wrap"><span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">' + cat + ':</span>';
                (QUICK_ADD_CATALOG[cat] || []).forEach(item => {
                    chipsHtml += '<button onclick="EquipmentDesigner.handleQuickAdd(\'' + containerId + '\', \'' + cat + '\', \'' + item.model + '\')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg transition border border-slate-200/80">+ ' + item.model + ' (' + item.itLoadKw + 'kW)</button>';
                });
                chipsHtml += '</div>';
            });

            let tableRows = '';
            eqList.forEach((item, idx) => {
                const qty = item.qty || 1;
                const rowTotalKw = (item.itLoadKw * qty).toFixed(1);
                const rowLiqKw = (item.itLoadKw * qty * (item.liquidPct / 100)).toFixed(1);
                const rowKey = containerId + '_' + idx;

                tableRows += '<tr class="border-b border-slate-100 hover:bg-slate-50/60 text-xs">'
                    + '<td class="py-2.5 px-3"><span class="px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ' + (item.category === 'GPU' ? 'bg-purple-100 text-purple-800' : 'bg-indigo-100 text-indigo-800') + '">' + window.UIKit.escapeHTML(item.category || 'CUSTOM') + '</span></td>'
                    + '<td class="py-2.5 px-3"><input type="text" id="ed_model_' + rowKey + '" value="' + window.UIKit.escapeHTML(item.model) + '" onchange="EquipmentDesigner.updateItem(\'' + containerId + '\', ' + idx + ', \'model\', this.value)" class="w-full font-bold text-slate-800 border border-transparent hover:border-slate-300 focus:border-purple-500 rounded p-1 bg-transparent"></td>'
                    + '<td class="py-2.5 px-3 text-center"><input type="number" id="ed_qty_' + rowKey + '" value="' + item.qty + '" min="1" max="128" step="1" onchange="EquipmentDesigner.updateItem(\'' + containerId + '\', ' + idx + ', \'qty\', parseInt(this.value,10)||1)" onkeydown="if(event.key===\'Enter\')this.blur()" class="w-14 text-center font-bold text-slate-900 border rounded p-1 bg-white"></td>'
                    + '<td class="py-2.5 px-3 text-right"><input type="number" id="ed_kw_' + rowKey + '" value="' + item.itLoadKw + '" min="0" max="500" step="0.5" onchange="EquipmentDesigner.updateItem(\'' + containerId + '\', ' + idx + ', \'itLoadKw\', parseFloat(this.value)||0)" onkeydown="if(event.key===\'Enter\')this.blur()" class="w-16 text-right font-bold text-slate-900 border rounded p-1 bg-white"> kW</td>'
                    + '<td class="py-2.5 px-3 text-center"><div class="flex items-center justify-center gap-1"><input type="number" id="ed_liq_' + rowKey + '" value="' + item.liquidPct + '" min="0" max="100" step="1" onchange="EquipmentDesigner.updateItemLiquid(\'' + containerId + '\', ' + idx + ', parseFloat(this.value)||0)" onkeydown="if(event.key===\'Enter\')this.blur()" class="w-12 text-center font-bold text-emerald-700 border rounded p-1 bg-white"> %</div></td>'
                    + '<td class="py-2.5 px-3 text-right font-extrabold text-purple-900">' + rowTotalKw + ' kW<div class="text-[10px] text-emerald-700 font-normal">💧 ' + rowLiqKw + ' kW</div></td>'
                    + '<td class="py-2.5 px-3 text-center"><button onclick="EquipmentDesigner.deleteItem(\'' + containerId + '\', ' + idx + ')" class="text-slate-400 hover:text-red-500 font-bold p-1">✕</button></td>'
                    + '</tr>';
            });

            const t = (k, p, fb) => (window.I18N ? window.I18N.t(k, p) : (fb || k));

            container.innerHTML = '<div class="space-y-4 bg-white p-5 rounded-2xl border border-slate-200">'
                + '<div class="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80 space-y-2">'
                + '<div class="flex justify-between items-center mb-1"><span class="text-xs font-extrabold text-slate-700">' + t('eqd.quickAdd', null, '⚡ 快速加入標準型號 (Quick Add)') + '</span><button onclick="EquipmentDesigner.addCustomItem(\'' + containerId + '\')" class="text-xs font-bold text-purple-700 hover:underline">' + t('eqd.customItem', null, '➕ 自訂設備') + '</button></div>'
                + chipsHtml
                + '</div>'
                + '<div class="overflow-x-auto"><table class="w-full text-left border-collapse">'
                + '<thead><tr class="text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b">'
                + '<th class="py-2 px-3">' + t('eqd.thCategory', null, '類別') + '</th>'
                + '<th class="py-2 px-3">' + t('eqd.thModel', null, '設備型號名稱') + '</th>'
                + '<th class="py-2 px-3 text-center">' + t('eqd.thQty', null, '台數') + '</th>'
                + '<th class="py-2 px-3 text-right">' + t('eqd.thUnitKw', null, '單台功耗') + '</th>'
                + '<th class="py-2 px-3 text-center cursor-help" title="' + t('eqd.thLiquidPctTip', null, '這台設備的發熱中，由液冷（冷板）帶走的比例；其餘由機房空調帶走。') + '">' + t('eqd.thLiquidPct', null, '液冷比') + ' ⓘ</th>'
                + '<th class="py-2 px-3 text-right">' + t('eqd.thSubtotal', null, '小計 IT (液冷)') + '</th>'
                + '<th class="py-2 px-3 text-center">' + t('eqd.thAction', null, '操作') + '</th>'
                + '</tr></thead>'
                + '<tbody>' + (tableRows || ('<tr><td colspan="7" class="py-6 text-center text-xs text-slate-400">' + t('eqd.empty', null, '目前清單為空，請點選上方按鈕快速加入設備') + '</td></tr>')) + '</tbody>'
                + '</table></div>'
                + '<div class="pt-4 border-t">'
                + '<div class="grid grid-cols-3 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">'
                + '<div><span class="text-[10px] font-bold text-slate-400 uppercase">' + t('eqd.totalIt', null, '總 IT 負載') + '</span><div class="text-base font-black text-slate-900 mt-0.5">' + totalItKw.toFixed(1) + ' kW</div></div>'
                + '<div><span class="text-[10px] font-bold text-emerald-800 uppercase">' + t('eqd.liquidHeat', null, '💧 液冷散熱量') + '</span><div class="text-base font-black text-emerald-950 mt-0.5">' + liquidHeatKw.toFixed(1) + ' kW <span class="text-[10px] font-semibold">(' + dlcPct.toFixed(1) + '%)</span></div></div>'
                + '<div><span class="text-[10px] font-bold text-amber-800 uppercase">' + t('eqd.airHeat', null, '💨 氣冷散熱量') + '</span><div class="text-base font-black text-amber-950 mt-0.5">' + airHeatKw.toFixed(1) + ' kW</div></div>'
                + '</div></div></div>';

            if (activeId) {
                const el = document.getElementById(activeId);
                if (el) {
                    el.focus();
                    if (selStart !== null && selEnd !== null && typeof el.setSelectionRange === 'function') {
                        try { el.setSelectionRange(selStart, selEnd); } catch (_) {}
                    }
                }
            }

            container._designerOptions = options;
        },

        handleQuickAdd(containerId, category, model) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const itemDef = (QUICK_ADD_CATALOG[category] || []).find(m => m.model === model);
            if (!itemDef) return;

            const options = container._designerOptions;
            if (options.onBeforeEdit && options.onBeforeEdit() === false) { this.render(containerId, options); return; }
            const newItem = {
                id: 'eq_' + Date.now() + '_' + Math.floor(Math.random()*1000),
                category: itemDef.category,
                model: itemDef.model,
                qty: 1,
                itLoadKw: itemDef.itLoadKw,
                liquidPct: itemDef.liquidPct,
                airPct: itemDef.airPct
            };

            options.equipment.push(newItem);
            if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
            this.render(containerId, options);
        },

        addCustomItem(containerId) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const options = container._designerOptions;
            if (options.onBeforeEdit && options.onBeforeEdit() === false) { this.render(containerId, options); return; }
            const t = (k, p, fb) => (window.I18N ? window.I18N.t(k, p) : (fb || k));

            const newItem = {
                id: 'eq_' + Date.now(),
                category: 'CUSTOM',
                model: t('eqd.customUnitModel', null, '自訂設備單元'),
                qty: 1,
                itLoadKw: 10.0,
                liquidPct: 0,
                airPct: 100
            };

            options.equipment.push(newItem);
            if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
            this.render(containerId, options);
        },

        deleteItem(containerId, idx) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const options = container._designerOptions;
            if (options.onBeforeEdit && options.onBeforeEdit() === false) { this.render(containerId, options); return; }
            options.equipment.splice(idx, 1);
            if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
            this.render(containerId, options);
        },

        updateItem(containerId, idx, field, val) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const options = container._designerOptions;
            if (options.onBeforeEdit && options.onBeforeEdit() === false) { this.render(containerId, options); return; }
            if (options.equipment[idx]) {
                options.equipment[idx][field] = val;
                if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
                this.scheduleRender(containerId, options);
            }
        },

        updateItemLiquid(containerId, idx, liqPct) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const options = container._designerOptions;
            if (options.onBeforeEdit && options.onBeforeEdit() === false) { this.render(containerId, options); return; }
            if (options.equipment[idx]) {
                options.equipment[idx].liquidPct = liqPct;
                options.equipment[idx].airPct = 100 - liqPct;
                if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
                this.scheduleRender(containerId, options);
            }
        },

        updateLossPct(containerId, lossPct) {
            const container = document.getElementById(containerId);
            if (!container || !container._designerOptions) return;
            const options = container._designerOptions;
            options.electricalLossFactorPct = lossPct;
            if (options.onChange) options.onChange(options.equipment, options.electricalLossFactorPct);
            this.scheduleRender(containerId, options);
        }
    };

    window.EquipmentDesigner = EquipmentDesigner;
})(window);
