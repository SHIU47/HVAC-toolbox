// 檢視頁說明內容（檢視層，不屬於函式庫）：資訊卡的共通段落、零件 hover 說明、「組成 AIDC」面板
// 依據：NVIDIA DSX POD Technical Overview v01（2026-11-23，NVIDIA Confidential，限內部使用）；頁碼寫在各段
// 標「⚠」者為推測或文件互相矛盾，待向 NVIDIA 確認。
// 輸出：window.DSXGuide = {containers, coolingLoop, describePart(obj, pod), aidcHTML()}
// 相依：DSX.POD_TYPES、DSX.equipment.RACK_TYPES
(() => {
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// ---------- 一台 POD 的三個貨櫃 ----------
const containers=[
  {name:'上層：40\' HC Dry Cooler CDU',items:['V 型盤管＋頂部軸流風扇（⚠ 2 排 × 10 台，依 p46 圖數）','泵浦、過濾器、膨脹槽、補水槽／補水泵','泵浦控制盤、CB 盤（斷路器盤）','主管 10"、端部接管 8"；冷卻能力 2 MW'],src:'p11、p46'},
  {name:'下層：40\' HC IT 貨櫃',items:['18 個機櫃位（1–9｜中央立管｜10–18）','高架地板下供／回水主管，每櫃一組分支（Bottom feed）','中央立管往上接 Dry Cooler CDU','機櫃頂線槽、左端光纖配線箱（外部 trunk fiber 落點）','內建模組化 BMS、保全系統；CRAC ×2 選配'],src:'p10、p11、p13'},
  {name:'旁邊：20\' 電力貨櫃',items:['35 kV MV 進線 → SST（固態變壓器）→ 800 VDC','容量 2.5 MW，與 POD 1:1 配置','POD 內全 800 VDC 配電','⚠ 模型內部（進線開關櫃、SST 模組 ×4、直流配電櫃、控制盤、氣冷）為示意，文件無內部資料'],src:'p11、p13'},
];

// ---------- 冷卻迴路（PG35，50 °C 進水） ----------
const coolingLoop=[
  '晶片冷板吸熱（100% 液冷）',
  '機櫃 manifold → 地板下回水主管',
  '中央回水立管 → 上層 CDU 回水主管 → 過濾器',
  'V 型盤管，頂部風扇把熱排到外氣（乾式，不耗水）',
  '泵浦加壓 → 供水主管（膨脹槽穩壓、補水槽補液）',
  '中央供水立管 → 地板下供水主管 → 各櫃分支，50 °C 回到冷板',
];

// ---------- 零件 hover 說明 ----------
const PART={
  'riser-supply':['中央供水立管','CDU 供水 → 地板下供水主管（p10、p13）'],
  'riser-return':['中央回水立管','地板下回水主管 → CDU（p10、p13）'],
  'riser-supply-tie':['供水立管支撐',''],'riser-return-tie':['回水立管支撐',''],
  'main-supply':['地板下供水主管','PG35，50 °C 供水，沿貨櫃長邊（p10）'],
  'main-return':['地板下回水主管','沿貨櫃長邊，匯到中央立管（p10）'],
  'branch':['機櫃分支管','Bottom feed，從地板下接進機櫃（p13）'],
  'raised-floor':['高架地板','⚠ 高度 0.35 m 為推測，文件無數值'],
  'cable-tray':['機櫃頂線槽','光纖沿線槽到各櫃；trunk 在各櫃上方拆分（Trunk Breakout 頁）'],
  'fiber-patch-panel':['光纖配線箱（patch panel）','外部 trunk fiber 進 POD 的落點，再拆成 128F 子 trunk 到各櫃（GPU POD Network 頁）'],
  'busbar':['800 VDC 母線','電力貨櫃 → IT 貨櫃（⚠ 母線形式為示意）'],
};
const CDU={pump:'推動 PG35 冷卻液循環（p46 Pumps）',filter:'回水過濾（p46 Filter）',exptank:'吸收冷卻液熱脹冷縮、穩定系統壓力（p46 Expansion Tank）',
  'makeup-tank':'補充 PG35（p46 Makeup Tank）','makeup-pump':'補液用（p46）','makeup-pipe':'補液管','body':'V 型盤管＋頂部風扇，2 MW 冷卻能力（p11、p46）',
  'pump-control':'泵浦控制（p46 Pump Control）','cb-panel':'斷路器盤（p46 CB Panel）','control-box':'CDU 控制箱'};
// obj：raycast 命中的 mesh；回傳 {title, body} 或 null
function describePart(obj){
  let o=obj;
  while(o){
    const ifc=o.userData.ifc;
    if(ifc){const k=Object.keys(CDU).find(k=>ifc.id.startsWith('cdu-'+k));
      if(ifc.desc)return {title:ifc.name,body:ifc.desc};
      return {title:ifc.name,body:k?CDU[k]:(ifc.sys?'系統：'+ifc.sys+'（⚠ 配管流向依推測，p46 無 P&ID）':'')};}
    const d=o.userData.dsx;
    if(d){
      if(d.cat==='rack'){const t=DSX.equipment.RACK_TYPES[d.code]||DSX.equipment.RACK_TYPES.X;
        let body=t.desc||'';
        if(d.code==='X')body=d.index<=4?'⚠ 推測：800 VDC PDU、DC＋BMS（依 p21 剖面標示）':'文件未標示（⚠ 推測：預留或選配 CRAC 位）';
        return {title:'第 '+d.index+' 號：'+t.name.replace(/（⚠.*）/,''),body};}
      const p=PART[d.type];if(p)return {title:p[0],body:p[1]};
      return null;   // 外殼、結構不顯示
    }
    o=o.parent;
  }
  return null;
}

// ---------- 「組成 AIDC」面板 ----------
function aidcHTML(){
  const T=DSX.POD_TYPES,gpuKw=T.gpu.breakdown.total[0];
  const plan=[
    {pod:'GPU POD',n:64,kw:gpuKw,why:'7 GPU 櫃／SU；64 × 7 × 72 ≈ 32K GPU；>64 SU 才需要 shuffle box',src:'p11、p15'},
    {pod:'E/W Spine POD',n:4,kw:413,why:'每 16 台 GPU POD 配 1 台 → 64 ÷ 16；4 台合起來是全叢集共用的 spine 層，不分群',src:'p40、p44'},
    {pod:'N/S Core POD',n:2,kw:336,why:'A／B 兩台做 HA；文件寫「32K GPU 配置」',src:'p34'},
    {pod:'Storage POD',n:null,kw:390,why:'文件未寫台數，依儲存需求（KV Cache、檔案系統）',src:'p27'},
    {pod:'CPU POD',n:null,kw:1800,why:'文件未寫台數，依 Agent Sandbox 負載',src:'p21'},
    {pod:'LPU POD',n:null,kw:null,why:'文件只有外觀圖',src:'p10'},
  ];
  const known=plan.filter(r=>r.n),sumKw=known.reduce((a,r)=>a+r.n*r.kw,0),sumN=known.reduce((a,r)=>a+r.n,0);
  const fmt=n=>n.toLocaleString('en-US');
  const rows=plan.map(r=>`<tr><td>${r.pod}</td><td class="num">${r.n??'⚠ ?'}</td><td class="num">${r.kw?fmt(r.kw):'–'}</td><td class="num">${r.n?fmt(r.n*r.kw):'–'}</td><td>${esc(r.why)}<span class="pg">${r.src}</span></td></tr>`).join('');
  const box=(x,y,w,h,t,s,cls)=>`<g class="${cls||''}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><text x="${x+w/2}" y="${y+(s?h/2-3:h/2+4)}">${t}</text>${s?`<text class="s" x="${x+w/2}" y="${y+h/2+12}">${s}</text>`:''}</g>`;
  let svg='';
  svg+=box(30,14,150,202,'GPU POD × 64','每台 8× 1152F E/W','g');
  for(let k=0;k<4;k++){const y=14+k*54;
    svg+=`<line class="ew" x1="180" y1="${115+(k-1.5)*14}" x2="262" y2="${y+20}" marker-end="url(#ah)"/>`;
    svg+=box(266,y,150,40,`E/W Spine POD ${k+1}`,'128 spine；64 台 × 2 條','w');}
  svg+=`<text class="s" x="221" y="232" text-anchor="middle">每台 GPU POD 對每台 E/W 各 2 條</text>`;
  svg+=`<line class="ns" x1="30" y1="115" x2="14" y2="115"/><line class="ns" x1="14" y1="115" x2="14" y2="262"/>`;
  [['Storage POD','4× 1152F N/S＋OOB'],['CPU POD','2× 1152F N/S＋OOB'],['LPU POD','⚠ 文件無規格']].forEach(([t,s],i)=>{const y=14+i*54;
    svg+=box(470,y,170,40,t,s,i===2?'u':'o');svg+=`<line class="ns" x1="640" y1="${y+20}" x2="656" y2="${y+20}"/>`;});
  svg+=`<line class="ns" x1="656" y1="34" x2="656" y2="262"/>`;
  svg+=box(14,240,642,44,'N/S Core POD A ／ B（HA）','spine 32、core 8、控制平面 128 節點；每台 GPU POD 2× 576F N/S＋OOB 進來','c');
  svg+=`<line class="ns" x1="335" y1="284" x2="335" y2="306" marker-end="url(#ah2)"/>`;
  svg+=box(225,310,220,36,'場站 uplink（NY3）','2× TAN、2× SMN','s');
  const diagram=`<svg class="net" viewBox="0 0 670 356" role="img" aria-label="32K GPU 網路拓撲示意">
<defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#7ccf22"/></marker>
<marker id="ah2" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#7fb6ff"/></marker></defs>${svg}</svg>`;
  return `
<h2>怎麼用 DSX POD 組成一座 AIDC</h2>
<p class="lead">DSX POD 是貨櫃化的模組：每台 POD 自帶散熱（上層 Dry Cooler CDU）和供電（20' 電力貨櫃），場站只要提供 <b>35 kV 中壓電</b>、<b>貨櫃基礎</b>和 <b>POD 之間的光纖</b>。下面是文件的 <b>32K GPU 參考模型</b>拼出來的配置。</p>

<h3>1　一台 POD ＝ 三個貨櫃</h3>
<div class="cols3">${containers.map(c=>`<div class="card"><h4>${esc(c.name)}</h4><ul>${c.items.map(i=>`<li>${esc(i)}</li>`).join('')}</ul><span class="pg">${c.src}</span></div>`).join('')}</div>

<h3>2　32K GPU 參考配置</h3>
<table class="tbl"><thead><tr><th>POD</th><th>台數</th><th>每台 kW</th><th>小計 kW</th><th>依據</th></tr></thead><tbody>${rows}</tbody>
<tfoot><tr><td>已知合計</td><td class="num">${sumN}</td><td></td><td class="num">${fmt(sumKw)}</td><td>約 ${(sumKw/1000).toFixed(1)} MW IT（GPU POD 用 MaxP ${fmt(gpuKw)} kW），<b>未含 Storage／CPU／LPU POD</b></td></tr></tfoot></table>
<p class="note">檢核：每台 GPU POD 往外 8 條 1152F E/W trunk（t1～t8），4 台 E/W Spine POD 各 2 條；每台 E/W POD 收 64 台 × 2 ＝ 128 條，等於它的「128× 1152F」配線架（p44）。所以 1:16 是數量比例，E/W 並不分群。<br>
「64 × 7 × 72」的 72 是 NVL72 每櫃 GPU 數（依產品命名）；合計功率是本頁依文件數字自行相加，不是文件數值。</p>

<h3>3　網路三層</h3>
${diagram}
<div class="legend"><span class="k ew"></span>E/W（GPU 之間的運算網路）<span class="k ns"></span>N/S＋OOB（對外、儲存、控制、管理）</div>
<ul class="tight">
<li><b>E/W</b>：GPU 櫃（CX9）→ shuffle box → GPU POD 內 leaf（16× SN6600-LD）→ 1152F trunk → E/W Spine POD（128 spine）。每個 E/W 櫃一個 plane，光纖不跨櫃（GPU POD Network 頁、E/W Trunk Breakout 頁）。<br>4 台 E/W POD 合起來是 8 plane × 64 spine ＝ 512 台，兩層 leaf–spine：每台 leaf 往上 64 × 800G 接到同 plane 全部 64 台 spine，E/W POD 之間<b>不互連</b>、沒有 super spine（p17、p44）。</li>
<li><b>N/S</b>：各 POD 的 N/S leaf → 576F／1152F trunk → N/S Core POD（32 spine → 8 core）→ 場站 uplink。GPU POD 的 BF4 DPU 走這一層（GPU POD Network 頁、p35）。</li>
<li><b>OOB</b>：SN2201-LD 管理網，跟 N/S 共用 trunk（p11）。</li>
</ul>

<h3>4　每台 POD 都要配的場站條件</h3>
<table class="tbl"><thead><tr><th>項目</th><th>每台 POD</th><th>32K GPU（已知 70 台）</th></tr></thead><tbody>
<tr><td>中壓電源</td><td>35 kV，SST 電力貨櫃 2.5 MW（1:1）</td><td>70 台 SST 電力貨櫃、MV 饋線</td></tr>
<tr><td>散熱</td><td>上層 Dry Cooler CDU 2 MW，PG35 50 °C 進水</td><td>各自獨立，場站不需冰水主機和冷卻水塔</td></tr>
<tr><td>光纖</td><td>GPU POD 11 條 trunk（8×1152F＋2×576F＋1×1152F 預留）</td><td>POD 之間的光纖路徑和長度要另外規劃</td></tr>
<tr><td>結構／運輸</td><td>40' HC 兩層疊放＋20' 一個；卡車運輸</td><td>重量 22–37 t（IT 貨櫃），要做基礎和吊裝計畫</td></tr>
</tbody></table>

<h3>5　文件沒有、場站要自己設計（⚠ 依工程經驗列出，非文件內容）</h3>
<ul class="tight">
<li>35 kV 變電站、環路和備援（N、N+1、2N 要分開標明是對哪個系統）</li>
<li>POD 之間的光纖管道、trunk 長度上限</li>
<li>貨櫃基礎、上層 CDU 的結構荷重、吊裝動線和維修淨空</li>
<li>PG35 的補液、洩漏收集，以及排熱是否會回流到相鄰 POD 的進風</li>
<li>消防、電氣、弱電：請相關專業另行審查</li>
</ul>

<h3>6　待向 NVIDIA 確認</h3>
<ul class="tight">
<li>⚠ CDU 有沒有板式熱交換器？p46 沒列，看起來是 PG35 直接進 dry cooler 的單迴路（沒有 FWS／TCS 分離）。</li>
<li>⚠ 2 MW 散熱對上 GPU POD MaxP 1,659 kW，在高溫外氣下的出力、50 °C 進水能撐到多高的外氣乾球溫度。</li>
<li>⚠ Storage／CPU／LPU POD 在 32K GPU 叢集中的台數。</li>
<li>⚠ E/W Spine POD 機櫃數：p11 寫 12 櫃，p40 寫 8 櫃。N/S Core POD 構成：p11 與 p35 寫法不同。</li>
<li>⚠ p35、p41 的「Cooling 4.3 t／6.2 t（racks and everything in them dry）」意思不明。</li>
</ul>
<p class="src">出處：NVIDIA DSX POD Technical Overview v01（2026-11-23）。NVIDIA Confidential，限內部使用，不可外傳。</p>`;
}

window.DSXGuide={containers,coolingLoop,describePart,aidcHTML,esc};
})();
