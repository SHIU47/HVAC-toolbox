// DSX POD 尺寸與配置（函式庫層，單位：公尺）
// 座標：POD 中心在原點、地面 y=0、長邊沿 x、側面門片朝 +z（正面）
// 依據：NVIDIA DSX POD Technical Overview v01（2026-11-23，以下簡稱「文件」）；ISO 668 貨櫃尺寸
// 輸出：window.DSX.dims
window.DSX = window.DSX || {};
DSX.dims = (() => {
// ISO 40' High Cube 外尺寸（ISO 668）：12.192 × 2.438 × 2.896 m；文件 p8、p11
const L=12.192,W=2.438,H=2.896;
const B=0.16,WH=H-B;                       // 底座框高（⚠ 推測）、牆高
const CH_H=H;                              // Dry Cooler CDU 外框：同 40' HC，疊在 IT 貨櫃上（文件 p13、p21）
// 高架地板：⚠ 推測 0.35 m（文件無數值，依 p10、p21 剖面比例估計）；地板面高度 FY
const FLOOR_H=0.35,FY=B+0.02+FLOOR_H;
// 機櫃：⚠ 推測 寬 0.6 × 深 1.2 × 高 2.2 m（18 櫃 × 0.6 m 可放進內長；高度依 48U 估計並扣除地板與線槽）
const RW=0.6,RD=1.2,RH=2.2;
const RZ=-0.5;                             // 機櫃中心 z：背面靠後牆，前方留維修走道
const RY=FY+RH/2;                          // 機櫃中心 y
// 18 個機櫃位：1–9 在中央立管左側、10–18 在右側（文件 p13 編號）
const SLOTS=18,RISER_GAP=0.4;
const ROW_LEN=SLOTS*RW+RISER_GAP;          // 11.2 m
const slotX=i=>-ROW_LEN/2+(i-1)*RW+RW/2+(i>9?RISER_GAP:0);   // i = 1..18
const RISER_X=0;                           // 中央立管 x（9 與 10 之間）
const xm=m=>-L/2+0.12+m;                   // 從左端牆內側量起 m 公尺 → x 座標
// side facade: ribbed logo bay, then three pairs of hinged doors split by ribbed pilasters
// 每段 [種類 R=肋條面板 / D=門片, 寬度, 是否有 logo]
const FACADE=(()=>{const avail=L-0.32,rib0=2.75,strip=0.75,dw=(avail-rib0-2*strip)/6;
  return [['R',rib0,1],['D',dw],['D',dw],['R',strip],['D',dw],['D',dw],['R',strip],['D',dw],['D',dw]];})();
return {L,W,H,B,WH,CH_H,FLOOR_H,FY,RW,RD,RH,RZ,RY,SLOTS,RISER_GAP,ROW_LEN,slotX,RISER_X,xm,FACADE};
})();
