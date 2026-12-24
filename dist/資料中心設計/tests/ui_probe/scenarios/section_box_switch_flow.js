// 3D 剖面框跨專案切換／重設／退出重進測試（V1.6 §10.2–§10.3）
const sleep = ms => new Promise(r => setTimeout(r, ms));
const countVisibleLabels = () => {
  const s = Render3D.getScene();
  if (!s) return 0;
  return s.children.filter(c => c.isSprite && c.userData && c.userData.objId && c.visible).length;
};
const countSBChildren = () => {
  const s = Render3D.getScene();
  const g = s && s.children.find(c => c.name === '__section_box_3d');
  if (!g) return { exists: false, children: 0, meshes: 0, lines: 0 };
  let meshes = 0, lines = 0;
  g.traverse(n => { if (n.isMesh) meshes++; if (n.isLineSegments) lines++; });
  return { exists: true, children: g.children.length, meshes, lines };
};

// 1. 專案 A：6 個機櫃在 x 3～7 m → 3D → 開剖面框 → setFace(0, 4.5)
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);
for (let i = 0; i < 6; i++) {
  state.objects.push(createObject('rack', 3000 + i * 800, 10000, { label: `A-${i + 1}` }));
}
App.switchTab('t3');
await sleep(400);
Render3D.toggleSectionBox();
await sleep(150);
SectionBox3D.setFace(0, 4.5);
await sleep(150);
const step1Visible = countVisibleLabels();

// 2. 換新專案 B（100 × 60 m）→ 不儲存對話框點「不儲存」→ 加 6 個機櫃在 x 60～64 m → 3D
const pNew = ProjectManager.newProject({ scene: 'datacenter', lengthM: 100, widthM: 60 });
await sleep(150);
const discardBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('不儲存'));
if (discardBtn) discardBtn.click();
await pNew;
await sleep(250);
for (let i = 0; i < 6; i++) {
  state.objects.push(createObject('rack', 60000 + i * 800, 30000, { label: `B-${i + 1}` }));
}
App.switchTab('t3');
await sleep(450);

const step2Enabled = SectionBox3D.isEnabled();
const step2BtnActive = !!document.getElementById('btn_section_box')?.classList.contains('active');
const step2VisibleLabels = countVisibleLabels();
const step2SB = countSBChildren();

// 3. 在 B 開啟剖面框、按「重設」、關掉再打開
Render3D.toggleSectionBox();
await sleep(150);
const bBoxOpen = SectionBox3D.getBox();
SectionBox3D.setFace(0, 61.5);
await sleep(100);
Render3D.resetSectionBox();
await sleep(150);
const bBoxReset = SectionBox3D.getBox();
Render3D.toggleSectionBox();
await sleep(100);
Render3D.toggleSectionBox();
await sleep(150);
const step3SB = countSBChildren();

// 4. 回首頁再繼續專案 → 切回 3D → 確認把手與 setFace 有效
ProjectManager.goHome();
await sleep(200);
ProjectManager.resumeCurrent();
await sleep(200);
App.switchTab('t3');
await sleep(450);
const step4SB = countSBChildren();
SectionBox3D.setFace(0, 61.5);
await sleep(150);
const step4VisibleAfterCut = countVisibleLabels();

const assert = (cond, msg) => { if (!cond) throw new Error('斷言失敗：' + msg); };
assert(step1Visible === 2, `步驟 1 預期看到 2 個標籤，實際 ${step1Visible}`);
assert(step2Enabled === false && step2BtnActive === false, '換專案後剖面框必須自動關閉');
assert(step2VisibleLabels === 6, `換專案 B 後應看到 6 個標籤，實際 ${step2VisibleLabels}`);
assert(Math.abs(bBoxOpen.min.x - 59.5) < 0.3 && Math.abs(bBoxOpen.max.x - 64.5) < 0.3, `專案 B 開框範圍不符 (${bBoxOpen.min.x}..${bBoxOpen.max.x})`);
assert(Math.abs(bBoxReset.min.x - 59.5) < 0.3 && Math.abs(bBoxReset.max.x - 64.5) < 0.3, `專案 B 重設範圍不符 (${bBoxReset.min.x}..${bBoxReset.max.x})`);
[step2SB, step3SB, step4SB].forEach((sb, idx) => {
  assert(sb.exists && sb.meshes === 12 && sb.lines === 1, `步驟 ${idx + 2} 剖面框網格殘缺：${JSON.stringify(sb)}`);
});
assert(step4VisibleAfterCut === 2, `步驟 4 裁切後預期看到 2 個標籤，實際 ${step4VisibleAfterCut}`);

window.__probe = {
  ok: true,
  step1Visible,
  step2Enabled,
  step2BtnActive,
  step2VisibleLabels,
  step2SB,
  bOpenMinX: Math.round(bBoxOpen.min.x * 10) / 10,
  bOpenMaxX: Math.round(bBoxOpen.max.x * 10) / 10,
  bResetMinX: Math.round(bBoxReset.min.x * 10) / 10,
  bResetMaxX: Math.round(bBoxReset.max.x * 10) / 10,
  step3SB,
  step4SB,
  step4VisibleAfterCut,
};
