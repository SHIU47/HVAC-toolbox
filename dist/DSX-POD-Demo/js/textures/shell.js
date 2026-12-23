// 貨櫃外殼、百葉、風扇、電力中心等貼圖（函式庫層）
// 輸出：DSX.tex.texPanel、texEnd、texLouver… 以及 segTex(type,w,logo)、facadeTex()（側面整面貼圖，園區用）
// 相依：three.js r128、DSX.util、DSX.dims
window.DSX = window.DSX || {};
DSX.tex = DSX.tex || {};
(() => {
const {tex} = DSX.util;
const {L, FACADE} = DSX.dims;
// ---------- textures ----------
const WHITE='#e7e9ec',GREEN='#74c41e';
function ribs(g,w,y0,y1,step,light,dark){for(let x=0;x<w;x+=step){g.fillStyle=light;g.fillRect(x,y0,step*0.45,y1-y0);g.fillStyle=dark;g.fillRect(x+step*0.45,y0,2,y1-y0);}}
function panelDraw(logo){return (g,w,h)=>{
  g.fillStyle=WHITE;g.fillRect(0,0,w,h);ribs(g,w,0,h*0.7,32,'#eef0f2','#c9cdd2');
  g.fillStyle=GREEN;g.fillRect(0,h*0.7,w,h*0.3);ribs(g,w,h*0.7,h,32,'#80d127','#5ea312');
  g.fillStyle='#aeb3ba';g.fillRect(0,0,3,h);g.fillRect(w-3,0,3,h);
  g.fillStyle='#9aa0a8';g.fillRect(w-36,h*0.46,8,46);g.fillRect(w-40,h*0.12,16,6);g.fillRect(w-40,h*0.86,16,6);
  if(logo){g.fillStyle='#2a2e35';g.font='700 34px "Saira Semi Condensed", Arial Narrow, sans-serif';g.fillText('DSX POD',26,64);g.fillStyle=GREEN;g.fillRect(26,74,60,5);}
};}
const texPanel=tex(256,512,panelDraw(false)), texPanelLogo=tex(256,512,panelDraw(true));
const texWall=tex(256,512,panelDraw(false));texWall.wrapS=THREE.RepeatWrapping;texWall.repeat.set(12,1);
function ribSeg(g,x,w,h,step){
  g.fillStyle=WHITE;g.fillRect(x,0,w,h*0.7);
  for(let i=x;i<x+w;i+=step){g.fillStyle='#f4f5f7';g.fillRect(i,0,step*0.42,h*0.7);g.fillStyle='#c3c7cc';g.fillRect(i+step*0.42,0,2,h*0.7);}
  g.fillStyle=GREEN;g.fillRect(x,h*0.7,w,h*0.3);
  for(let i=x;i<x+w;i+=step){g.fillStyle='#88d630';g.fillRect(i,h*0.7,step*0.42,h*0.3);g.fillStyle='#599b10';g.fillRect(i+step*0.42,h*0.7,2,h*0.3);}
  g.fillStyle='#a9aeb5';g.fillRect(x,0,2,h);g.fillRect(x+w-2,0,2,h);
}
function doorSeg(g,x,w,h){
  const gr=g.createLinearGradient(x,0,x+w,0);gr.addColorStop(0,'#eef0f2');gr.addColorStop(1,'#dde0e4');
  g.fillStyle=gr;g.fillRect(x,0,w,h*0.7);g.fillStyle=GREEN;g.fillRect(x,h*0.7,w,h*0.3);
  g.fillStyle='rgba(0,0,0,.07)';g.fillRect(x,h*0.7,w,3);
  g.fillStyle='#aab0b7';g.fillRect(x,0,3,h);g.fillRect(x+w-3,0,3,h);g.fillRect(x,0,w,3);g.fillRect(x,h-3,w,3);
}
function logoMark(g,x){g.fillStyle='#2a2e35';g.font='700 30px "Saira Semi Condensed", Arial Narrow, sans-serif';g.fillText('DSX POD',x+22,58);g.fillStyle=GREEN;g.fillRect(x+22,68,54,5);}
const texEnd=tex(256,512,(g,w,h)=>ribSeg(g,0,w,h,18));
const texBase=tex(1024,32,(g,w,h)=>{g.fillStyle='#8f959d';g.fillRect(0,0,w,h);g.fillStyle='#6f757d';g.fillRect(0,0,w,3);g.fillRect(0,h-3,w,3);
  g.fillStyle='#1b1d21';[0.07,0.15,0.85,0.93].forEach(f=>g.fillRect(f*w-22,8,44,h-14));});
const texLouver=tex(512,256,(g,w,h)=>{
  g.fillStyle=WHITE;g.fillRect(0,0,w,h);
  for(let i=0;i<5;i++){const x=14+i*100;g.fillStyle='#4a4f57';g.fillRect(x,30,84,120);
    g.fillStyle='#d5d8dc';for(let s=0;s<10;s++)g.fillRect(x+4,36+s*11.5,76,5);}
  ribs(g,w,165,h,24,'#eceef0','#c5c9ce');
  g.fillStyle='#aeb3ba';g.fillRect(0,160,w,3);
});
texLouver.wrapS=THREE.RepeatWrapping;
const texLouverHero=texLouver.clone();texLouverHero.needsUpdate=true;texLouverHero.repeat.set(2.4,1);
const texFanTop=tex(512,128,(g,w,h)=>{g.fillStyle='#cfd3d8';g.fillRect(0,0,w,h);
  for(let i=0;i<6;i++)for(let j=0;j<2;j++){g.fillStyle='#24272c';g.beginPath();g.arc(43+i*85,32+j*64,27,0,7);g.fill();g.fillStyle='#4a4f57';g.beginPath();g.arc(43+i*85,32+j*64,7,0,7);g.fill();}});
// power center skin from the keynote: corrugated white shell, two columns of three stacked panel doors with pull handles
const texPower=tex(512,256,(g,w,h)=>{g.fillStyle='#e4e6e9';g.fillRect(0,0,w,h);
  for(let x=0;x<w;x+=12){g.fillStyle='#f1f2f4';g.fillRect(x,0,5,h);g.fillStyle='#c6cacf';g.fillRect(x+5,0,2,h);}
  g.fillStyle='#b3b8be';g.fillRect(0,0,w,4);g.fillRect(0,h-6,w,6);g.fillRect(0,0,4,h);g.fillRect(w-4,0,4,h);
  [[120,0],[262,1]].forEach(([x0])=>{g.fillStyle='#aab0b7';g.fillRect(x0-14,8,6,h-16);
    for(let r=0;r<3;r++){const y=40+r*66;g.fillStyle='#eceef0';g.fillRect(x0,y,130,52);g.strokeStyle='#a9aeb5';g.lineWidth=2;g.strokeRect(x0,y,130,52);
      g.fillStyle='#d6d9dd';g.fillRect(x0+4,y+4,122,8);g.fillStyle='#8e949b';g.fillRect(x0+52,y+30,26,5);}});
  g.fillStyle='#aab0b7';g.fillRect(400,8,6,h-16);});
function cables(g,count,x0,dir){for(let i=0;i<count;i++){const y=26+(i/count)*460;
  g.strokeStyle=`hsl(${36+Math.random()*10},92%,${46+Math.random()*20}%)`;g.lineWidth=2+Math.random();
  g.beginPath();g.moveTo(x0,y);const r=30+Math.random()*24;g.bezierCurveTo(x0+dir*r,y-8,x0+dir*r,36,x0+dir*(8+Math.random()*26),8);g.stroke();}}
const texCompute=tex(256,512,(g,w,h)=>{g.fillStyle='#090a0c';g.fillRect(0,0,w,h);
  for(let i=0;i<20;i++){const y=24+i*23;g.fillStyle=(i===9||i===10)?'#2b2f36':'#cfd2d7';g.fillRect(74,y,108,16);
    g.fillStyle='#202329';for(let k=0;k<5;k++)g.fillRect(82+k*17,y+5,11,6);g.fillStyle='#9dff4a';g.fillRect(172,y+6,4,4);}
  cables(g,30,74,-1);cables(g,30,182,1);});
const texNet=tex(256,512,(g,w,h)=>{g.fillStyle='#090a0c';g.fillRect(0,0,w,h);
  for(let i=0;i<14;i++){const y=60+i*30;g.fillStyle='#2a2d33';g.fillRect(40,y,176,10);g.fillStyle='#3ec5ff';for(let k=0;k<16;k++)g.fillRect(46+k*10.5,y+3,4,4);}
  cables(g,70,40,-1);cables(g,70,216,1);});
const texElec=tex(256,512,(g,w,h)=>{g.fillStyle='#dfe2e6';g.fillRect(0,0,w,h);g.fillStyle='#c4c8ce';g.fillRect(14,14,w-28,h-28);
  for(let r=0;r<6;r++)for(let c=0;c<3;c++){const x=40+c*64,y=150+r*50;g.fillStyle='#565b63';g.fillRect(x,y,44,32);
    g.fillStyle=['#e8382f','#f2c23a','#7ccf22'][(r+c)%3];g.beginPath();g.arc(x+22,y+16,6,0,7);g.fill();}
  g.fillStyle='#9fd6ff';g.fillRect(50,46,156,56);});
const texCDU=tex(256,512,(g,w,h)=>{g.fillStyle='#d9dde2';g.fillRect(0,0,w,h);g.strokeStyle='#3e7fb0';g.lineWidth=4;
  for(let i=0;i<3;i++){const cy=110+i*130;g.beginPath();g.arc(128,cy,50,0,7);g.stroke();for(let k=0;k<6;k++){g.beginPath();g.moveTo(128,cy);g.lineTo(128+Math.cos(k)*46,cy+Math.sin(k)*46);g.stroke();}}
  g.fillStyle='#2a2e35';g.font='bold 24px monospace';g.fillText('CDU',102,494);});
// 側面分段貼圖：R＝肋條面板、D＝門片；logo＝是否畫 DSX POD 標誌
function segTex(t,w,logo){const pw=Math.round(w*170);return tex(pw,512,(g,cw,h)=>{t==='R'?ribSeg(g,0,cw,h,18):doorSeg(g,0,cw,h);if(logo)logoMark(g,0);});}
function facadeTex(){const k=2048/L;return tex(2048,512,(g,cw,h)=>{g.fillStyle='#8f959d';g.fillRect(0,0,cw,h);let x=0.16*k;
  const top=h*0.03,hh=h*0.92;g.save();g.translate(0,top);
  FACADE.forEach(([t,w,logo])=>{const pw=w*k;const c=document.createElement('canvas');c.width=Math.max(4,Math.round(pw));c.height=512;const cg=c.getContext('2d');
    t==='R'?ribSeg(cg,0,c.width,512,18):doorSeg(cg,0,c.width,512);if(logo)logoMark(cg,0);g.drawImage(c,x,0,pw,hh);x+=pw;});g.restore();});}
Object.assign(DSX.tex, {WHITE, GREEN, texPanel, texPanelLogo, texWall, texEnd, texBase, texLouver, texLouverHero, texFanTop, texPower,
  texCompute, texNet, texElec, texCDU, segTex, facadeTex, draw: {ribs, panelDraw, ribSeg, doorSeg, logoMark, cables}});
})();
