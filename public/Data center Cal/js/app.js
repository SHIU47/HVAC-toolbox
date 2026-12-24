/**
 * app.js - 5-Step Application Controller with Routing Guard (V33)
 */
(function(window) {
    'use strict';

    const App = {
        currentStep: 1,
        totalSteps: 6,

        async init() {
            if (window.CatalogManager && window.CatalogManager.ready) {
                try {
                    await window.CatalogManager.ready;
                } catch (_) {}
            }

            let restored = false;
            // 嘗試從 localStorage 還原先前暫存工作階段
            if (window.AppStore && typeof window.AppStore.loadAutoSave === 'function') {
                restored = window.AppStore.loadAutoSave();
            }

            // P1-9: 型錄載入完成後刷新 sizing 中的型錄（不論是否 restored）
            if (window.AppStore && typeof window.AppStore.refreshDeviceCatalogs === 'function') {
                window.AppStore.refreshDeviceCatalogs();
            }

            if (!restored) {
                if (window.BUILTIN_WEATHER_DATA && window.BUILTIN_WEATHER_DATA['桃園 (Taoyuan Pilot)']) {
                    const data = window.BUILTIN_WEATHER_DATA['桃園 (Taoyuan Pilot)'];
                    window.AppStore.updateSite({
                        selectedCity: '桃園 (Taoyuan Pilot)',
                        stationName: data.stationInfo.location,
                        country: data.stationInfo.country,
                        lat: data.stationInfo.lat,
                        lon: data.stationInfo.lon,
                        elev: data.stationInfo.elev,
                        isRealEpw: true,
                        hourly: data.hourlyData,
                        designConditions: data.designConditions || null
                    });
                } else {
                    window.AppStore.calculate();
                }
            }

            this.bindEvents();
            // v33: renderStep() 之後只掃描 #stepContent 容器內的圖示(見下方 renderStep)，
            // 頁首(儲存/開啟/重置)的圖示是寫在 index.html 裡、不在 #stepContent 內，
            // 只有這裡的全頁掃描做得到，且只需要在啟動時做一次。
            if (window.lucide && typeof window.lucide.createIcons === 'function') {
                window.lucide.createIcons();
            }
            this.renderStep(1);
            this.updateStickyBar();

            this.subscribeStore();

            if (window.I18N) {
                const updateLangToggleUi = (lang) => {
                    const btnZh = document.getElementById('langBtnZh');
                    const btnEn = document.getElementById('langBtnEn');
                    if (btnZh && btnEn) {
                        if (lang === 'zh-TW') {
                            btnZh.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md transition bg-surface text-primary shadow-sm';
                            btnEn.className = 'px-2.5 py-1 text-[11px] font-medium rounded-md transition text-secondary hover:text-primary';
                        } else {
                            btnZh.className = 'px-2.5 py-1 text-[11px] font-medium rounded-md transition text-secondary hover:text-primary';
                            btnEn.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md transition bg-surface text-primary shadow-sm';
                        }
                    }
                };
                window.I18N.onChange((lang) => {
                    updateLangToggleUi(lang);
                    this.renderStep(this.currentStep);
                    this.updateStickyBar();
                    window.I18N.applyStatic();
                });
                updateLangToggleUi(window.I18N.lang);
                window.I18N.applyStatic();
            }
        },

        exportProjectFile() {
            const jsonStr = window.AppStore.serializeProject();
            const cityName = window.AppStore.state.site.selectedCity || 'Project';
            const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `PUE_Project_${cityName}_${dateStr}.json`;
            a.click();
        },

        importProjectFile(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                const ok = window.AppStore.deserializeProject(e.target.result);
                if (ok) {
                    this.renderStep(this.currentStep);
                    this.updateStickyBar();
                    if (window.AppStore.weatherLoadingPromise) {
                        window.AppStore.weatherLoadingPromise.then(() => {
                            this.renderStep(this.currentStep);
                            this.updateStickyBar();
                        }).catch(() => {
                            this.renderStep(this.currentStep);
                            this.updateStickyBar();
                        });
                    }
                    alert(window.I18N ? window.I18N.t('app.importSuccess') : '✅ 專案檔載入成功！');
                } else {
                    alert(window.I18N ? window.I18N.t('app.importError') : '❌ 專案檔格式錯誤，無法載入。');
                }
                event.target.value = '';
            };
            reader.readAsText(file);
        },

        resetProject() {
            if (confirm(window.I18N ? window.I18N.t('app.resetConfirm') : '確定要清除所有自訂配置並重置為預設範例專案嗎？')) {
                window.AppStore.resetProject();
                location.reload();
            }
        },

        bindEvents() {
            document.querySelectorAll('.step-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const step = parseInt(e.currentTarget.getAttribute('data-step'), 10);
                    if (step) this.goToStep(step);
                });
            });
        },

        goToStep(stepNum) {
            if (stepNum < 1 || stepNum > this.totalSteps) return;

            // V10 Phase 8：選型不合格時不再阻擋 Step 5；儀表板以合格判定橫幅（overall.compliance）標示

            this.currentStep = stepNum;
            this.renderStep(stepNum);
            this.updateStepperUI();
            window.scrollTo({ top: 0, behavior: 'instant' });
        },

        nextStep() {
            this.goToStep(this.currentStep + 1);
        },

        prevStep() {
            this.goToStep(this.currentStep - 1);
        },

        // V12 U1：氣象資料非同步載入完成（或失敗）時重畫目前步驟，避免畫面停在「載入中」。
        //   renderStep() 記錄這次是不是在載入中狀態下畫的；之後 notify 時若已載入完成才重畫，
        //   一般 notify 不重畫（避免輸入中的欄位失去焦點）。
        subscribeStore() {
            if (this._storeSubscribed) return;
            this._storeSubscribed = true;
            window.AppStore.subscribe(() => {
                this.updateStickyBar();
                if (this._renderedWhileWeatherLoading && !window.AppStore.state?.site?.isWeatherLoading) {
                    this.renderStep(this.currentStep);
                }
            });
        },

        renderStep(stepNum) {
            const container = document.getElementById('stepContent');
            if (!container) return;
            this._renderedWhileWeatherLoading = !!window.AppStore?.state?.site?.isWeatherLoading;

            const viewHallSuObj = window.ViewHallSU || window.ViewHallSu;

            if (stepNum === 1 && window.ViewWeather) {
                window.ViewWeather.render(container);
            } else if (stepNum === 2 && viewHallSuObj) {
                viewHallSuObj.render(container);
            } else if (stepNum === 3 && window.ViewCorePod) {
                window.ViewCorePod.render(container);
            } else if (stepNum === 4 && window.ViewCooling) {
                window.ViewCooling.render(container);
            } else if (stepNum === 5 && window.ViewDashboard) {
                window.ViewDashboard.render(container);
            } else if (stepNum === 6 && window.ViewReport) {
                window.ViewReport.render(container);
            } else {
                const errMsg = window.I18N ? window.I18N.t('app.viewLoadError', { step: stepNum }) : ('⚠️ 視圖模組 (Step ' + stepNum + ') 載入異常，請確認相關 JS 檔案是否已正確引入。');
                container.innerHTML = '<div class="p-8 bg-red-50 border-2 border-red-400 rounded-2xl text-red-900 font-bold text-center">'
                    + errMsg
                    + '</div>';
            }
            // v30 設計系統: 各 view 以 innerHTML 動態插入 data-lucide 圖示標籤，每次換頁都要重新掃描轉換成 SVG
            // v33: 限定只掃描剛換頁的 #stepContent 容器，不必每次都連同固定不變的
            // 頁首(儲存/開啟/重置按鈕圖示)一起重新掃描整份文件，減少換頁閃爍。
            if (window.lucide && typeof window.lucide.createIcons === 'function') {
                window.lucide.createIcons({ nodes: [container] });
            }
        },

        updateStepperUI() {
            document.querySelectorAll('.step-btn').forEach(btn => {
                const step = parseInt(btn.getAttribute('data-step'), 10);
                const circle = btn.querySelector('.step-circle');
                const title = btn.querySelector('.step-title');

                if (step === this.currentStep) {
                    btn.className = 'step-btn flex items-center gap-2 px-3 py-2 rounded-lg transition bg-brand-50 text-brand-800 border border-brand-200 font-semibold';
                    if (circle) circle.className = 'step-circle w-6 h-6 rounded-md bg-brand-600 text-white flex items-center justify-center text-xs font-semibold';
                    if (title) title.className = 'step-title text-xs font-semibold text-brand-800';
                } else if (step < this.currentStep) {
                    btn.className = 'step-btn flex items-center gap-2 px-3 py-2 rounded-lg transition text-primary hover:bg-border-subtle font-medium';
                    if (circle) circle.className = 'step-circle w-6 h-6 rounded-md bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-semibold';
                    if (title) title.className = 'step-title text-xs font-medium text-primary';
                } else {
                    btn.className = 'step-btn flex items-center gap-2 px-3 py-2 rounded-lg transition text-secondary hover:bg-border-subtle font-medium';
                    if (circle) circle.className = 'step-circle w-6 h-6 rounded-md bg-border text-secondary flex items-center justify-center text-xs font-semibold';
                    if (title) title.className = 'step-title text-xs font-medium text-secondary';
                }
            });
        },

        updateStickyBar() {
            const res = window.AppStore.state.results.overall;
            const site = window.AppStore.state.site || {};
            const pEl = document.getElementById('stickyPue');
            const wEl = document.getElementById('stickyWue');
            const itEl = document.getElementById('stickyIt');
            const fcEl = document.getElementById('stickyFc');
            const siteEl = document.getElementById('stickySiteName');
            if (siteEl) {
                const rawName = String(site.selectedCity || site.stationName || site.stationId || '—');
                siteEl.textContent = rawName.split(/\s*\(/)[0].slice(0, 14);
                siteEl.title = rawName;
            }

            // V12 U3：合成氣候時 PUE 旁加 ⚠（結果不代表案場）
            if (pEl) {
                pEl.textContent = (res.weatherSynthetic ? '⚠ ' : '') + res.annualPue;
                pEl.title = res.weatherSynthetic ? (window.I18N ? window.I18N.t('kpi.pueSyntheticTitle') : '合成氣候計算，不代表案場') : '';
                pEl.classList.toggle('text-red-600', !!res.weatherSynthetic);
            }
            if (wEl) wEl.textContent = res.annualWue + ' L/kWh';
            if (itEl) itEl.textContent = (res.totalItKw / 1000).toFixed(2) + ' MW';
            // V12 E6：液冷／氣冷分開顯示自然冷卻時數佔比（原本只顯示兩側「同時」自然冷卻，氣冷側全年開冰機時永遠是 0%）
            if (fcEl) {
                const pct = (h) => (typeof h === 'number' ? Math.round(h / 8760 * 100) : '—');
                const liq = res.cduFreeModeHours, air = res.fwFreeModeHours;
                fcEl.textContent = window.I18N ? window.I18N.t('kpi.fcSplit', { liq: pct(liq), air: pct(air) }) : ('液 ' + pct(liq) + '% · 氣 ' + pct(air) + '%');
            }
        }
    };

    window.App = App;
    document.addEventListener('DOMContentLoaded', () => App.init());
})(window);
