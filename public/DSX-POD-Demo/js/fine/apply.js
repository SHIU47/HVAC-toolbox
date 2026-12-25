// 精細外觀：把精細模型掛到 createPOD() 的每個零件上（跟著爆炸、開關門移動）
// DSX.fine.apply(pod) → {tick(), setNear(on)}；原零件改到圖層 1（不顯示、仍可點選），setNear 控制小細節（圖層 2）
(()=>{
const F=DSX.fine,q=new THREE.Quaternion(),m1=new THREE.Matrix4(),missing=new Set();
let rotorG=null;
F.apply=pod=>{
  const near=[];
  pod.group.traverse(o=>{if(o.isMesh){o.layers.set(1);o.castShadow=false;}});
  pod.parts.forEach(p=>{const d=p.userData.dsx,f=F.defs[d.type],r=f&&f(d,p);
    if(!r){missing.add(d.type);p.traverse(o=>{if(o.isMesh)o.layers.set(0);});return;}
    const g=F.make(r.key,r.fn);if(r.x)g.position.x=r.x;g.quaternion.copy(p.quaternion).invert();     // 原零件若本身有旋轉（圓管），轉回 POD 方位
    if(d.type==='busbar')g.quaternion.identity();
    g.children.forEach(m=>{if(m.layers.mask===4)near.push(m);});p.add(g);});
  // 風扇轉子：每台 20 個合成一個 InstancedMesh，角度取自原轉子
  let inst=null;
  if(pod.fans.length){if(!rotorG){F.make('rotor',F.rotor);rotorG=F.geoOf('rotor')[0].g;}
    inst=new THREE.InstancedMesh(rotorG,F.mats.o,pod.fans.length);inst.frustumCulled=false;pod.cooler.add(inst);}
  const tick=()=>{if(!inst||!pod.group.visible)return;pod.fans.forEach((f,i)=>{q.setFromEuler(f.rotation);m1.compose(f.position,q,f.scale);inst.setMatrixAt(i,m1);});inst.instanceMatrix.needsUpdate=true;};
  const setNear=on=>near.forEach(m=>{m.visible=on;});
  setNear(false);tick();
  return {tick,setNear};
};
F.missing=missing;
// 環境反射：暗室＋幾條燈帶，讓金屬與管面有反光（不依賴外部圖檔）
F.environment=renderer=>{const s=new THREE.Scene(),pm=new THREE.PMREMGenerator(renderer);s.background=new THREE.Color('#23272c');
  const add=(w,h,d,x,y,z,c,k)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k)}));m.position.set(x,y,z);s.add(m);};
  add(60,.1,60,0,-6,0,'#0c0d0f',1);[-10,0,10].forEach(x=>add(3,.1,22,x,12,0,'#ffffff',5));add(.1,8,20,-20,4,0,'#9cc7ff',2);add(.1,8,20,20,4,0,'#fff0dc',2.4);add(26,5,.1,0,5,20,'#ffffff',1.8);add(26,3,.1,0,6,-20,'#c9dcff',1.5);
  const t=pm.fromScene(s,.03).texture;pm.dispose();return t;};
})();
