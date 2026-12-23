// 3D 剖面框驗證（V1.6 §7.1）：開啟、六平面切割、標籤隱藏、射線過濾、框住選取、重設、關閉
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 建立一排兩側的機櫃（左側 x=4m、右側 x=24m）與一個外框貨櫃（x=4m 處包住 R-IN）方便測試 +X 裁切
const cont = createObject('container40', 4000, 10000, { w: 12000, d: 3000, h: 3000, label: 'CONT-1' });
const leftRack = createObject('rack', 4000, 10000, { label: 'R-IN' });
const rightRack = createObject('rack', 24000, 10000, { label: 'R-OUT' });
const cdu = createObject('cdu', 14000, 6000, { label: 'CDU-1' });
state.objects.push(cont, leftRack, rightRack, cdu);

App.switchTab('t3');
await sleep(450);

// 1. 開啟剖面框
const enabledOn = Render3D.toggleSectionBox();
await sleep(200);
const planesLen = SectionBox3D.getPlanes().length;
const cam = Render3D.getCamera();
const dom = document.querySelector('#three_target canvas');

// 找一個設備 mesh 檢查 material.clippingPlanes（F3 驗收：clipped / notClipped）
const scene3 = Render3D.getScene();
const countClipping = () => {
  let clipped = 0, notClipped = 0;
  const walk = (n, skip) => {
    const noClip = skip || !!(n.userData && n.userData.noClip);
    if (!noClip && n.isMesh && n.material) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      const ok = mats.every(m => Array.isArray(m.clippingPlanes) && m.clippingPlanes.length === 6);
      if (ok) clipped++; else notClipped++;
    }
    if (n.children) n.children.forEach(c => walk(c, noClip));
  };
  if (scene3) walk(scene3, false);
  return { clipped, notClipped };
};
const clipStats = countClipping();

if (dom) {
  const boxInit = SectionBox3D.getBox();
  // 把 +X 面移到 x = 10m（切掉 x=24m 的 R-OUT，保留 x=4m 的 R-IN）
  SectionBox3D.setFace(0, 10);
  await sleep(200);

  // F3 驗收：檢查框外標籤 visible === false、框內標籤 visible === true
  const labels = scene3 ? scene3.children.filter(c => c.isSprite && c.userData && c.userData.objId) : [];
  const lblOutVisible = labels.filter(s => !SectionBox3D.contains(s.userData.anchor || s.position) && s.visible).length;
  const lblInVisible = labels.filter(s => SectionBox3D.contains(s.userData.anchor || s.position) && s.visible).length;

  // 透過暫時點擊 R-OUT 螢幕座標測試射線過濾（R-OUT 在 x=24m, y=1m, z=10m）
  const rect = dom.getBoundingClientRect();
  const pOut = new THREE.Vector3(24, 1.0, 10).project(cam);
  const cx = rect.left + (pOut.x * 0.5 + 0.5) * rect.width;
  const cy = rect.top + (-pOut.y * 0.5 + 0.5) * rect.height;
  dom.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
  await sleep(100);
  const rightDoorAfterClippedClick = !!rightRack.doorOpen;

  // 檢查 contains()
  const inContains = SectionBox3D.contains(new THREE.Vector3(4, 1, 10));
  const outContains = SectionBox3D.contains(new THREE.Vector3(24, 1, 10));

  // 測試框住選取（無選取回 false；有選取回 true 且包住 R-IN）
  selectObjects([]);
  const fitEmpty = Render3D.fitSectionBoxSelection();
  selectObjects([leftRack.id]);
  const fitOne = Render3D.fitSectionBoxSelection();
  const fitBox = SectionBox3D.getBox();
  const fitCoversLeft = fitBox.min.x <= 4 && fitBox.max.x >= 4;

  // 重設並檢查標籤／範圍恢復
  Render3D.resetSectionBox();
  await sleep(150);
  const boxReset = SectionBox3D.getBox();
  const resetRestoresOut = SectionBox3D.contains(new THREE.Vector3(24, 1, 10));
  const lblOutAfterReset = labels.filter(s => s.visible).length;

  // 關閉剖面框
  const enabledOff = Render3D.toggleSectionBox();
  await sleep(150);
  const clipAfterOff = countClipping();

  window.__probe = {
    enabledOn,
    planesLen,
    clipped: clipStats.clipped,
    notClipped: clipStats.notClipped,
    lblOutVisible,
    lblInVisible,
    lblOutAfterReset,
    boxInitMinX: Math.round(boxInit.min.x * 10) / 10,
    boxInitMaxX: Math.round(boxInit.max.x * 10) / 10,
    inContains,
    outContains,
    rightDoorAfterClippedClick,
    fitEmpty,
    fitOne,
    fitCoversLeft,
    resetRestoresOut,
    boxResetMaxX: Math.round(boxReset.max.x * 10) / 10,
    enabledOff,
    clippedAfterOff: clipAfterOff.clipped,
  };
}
