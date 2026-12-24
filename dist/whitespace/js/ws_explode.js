// 爆炸拆解：機櫃列、CDU、TCS 主管、上空線架「整排剛體」外移，上下對位不跑掉；各層抬升高度依下層頂點留淨空
Object.assign(DTC, {
  EXPLODE: { dz: 0.9, tray: 2.0, tcs: 0.5, fiberTray: 1.3, copperTray: 1.8, powerTray: 2.3 },      // 櫃頂板升到 4.2 m，引下線底端 4.5 m

  _initSpreadExplode() {
    const dz = this.EXPLODE.dz, units = [], insts = [], m = new THREE.Matrix4(), b = new THREE.Box3(), V = THREE.Vector3;
    this.scene.updateMatrixWorld(true);
    const shift = (obj, z, y = 0) => units.push({ obj, orig: obj.position.clone(), d: new V(0, y, Math.sign(z) * dz) });
    const visit = (o, refZ) => {
      if (o.userData.spreadUnit) return shift(o, b.setFromObject(o).getCenter(new V()).z);
      if (o.isInstancedMesh) {
        const orig = []; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); orig.push(m.clone()); }
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const half = b.copy(o.geometry.boundingBox).applyMatrix4(orig[0]).getSize(new V()).z / 2, zs = orig.map(a => a.elements[14]);
        // 跨走道構件（中心 z=0）：長件沿 z 拉伸保持兩端相接；成串短件等比例散開；其餘跟著所屬機櫃列
        const cross = zs.every(z => Math.abs(z) < 0.05) && half > 0.6, chain = !cross && zs.some(z => Math.abs(z) < 0.05);
        insts.push({ mesh: o, orig, kz: cross ? dz / half : 0, dz: zs.map(z => (cross ? 0 : chain ? z * dz / refZ : Math.sign(z) * dz)) });
        return;
      }
      if (o.isMesh) {
        b.setFromObject(o); const c = b.getCenter(new V()), half = o.userData.zRef || b.getSize(new V()).z / 2;
        if (Math.abs(c.z) > 0.05) return shift(o, c.z);
        const ax = new V(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()).invert()), k = ['x', 'y', 'z'].find(q => Math.abs(ax[q]) > 0.9);
        if (k) units.push({ obj: o, orig: o.position.clone(), d: new V(), axis: k, s0: o.scale[k], kz: dz / half });
        return;
      }
      o.children.forEach(c => visit(c, refZ));
    };
    visit(this.layers.fiberTray, this.VR_LAYOUT.fiber.ringZHalf); visit(this.layers.copperTray, this.VR_LAYOUT.copper.trayZ); visit(this.layers.powerTray, this.VR_LAYOUT.copper.trayZ);
    // TCS：主管/軟管/立管隨各列外移並抬離接口；落地耐震架留在原地
    this.layers.tcs.children.forEach(o => { if (o.userData.spreadUnit) shift(o, b.setFromObject(o).getCenter(new V()).z, this.EXPLODE.tcs); });
    this.scene.children.forEach(o => { const n = o.userData && o.userData.name; if (typeof n === 'string' && /^(Rack|CDU)-/.test(n)) shift(o, o.position.z); });
    const lods = []; this.scene.traverse(o => { if (o.isLOD) lods.push({ o, d: o.levels.map(l => l.distance) }); });
    this._spreadData = { units, insts, lods };
  },

  updateExplodedView() {
    const p = this.explodeProgress.val, E = this.EXPLODE;
    if (!this._spreadData) this._initSpreadExplode();
    const D = this._spreadData, t = new THREE.Matrix4(), m = new THREE.Matrix4();
    this.explodeShells.forEach(s => s.position.copy(s.userData.origPos).addScaledVector(s.userData.explodeDir, p));
    this.explodeInstancedMeshes.forEach(mesh => {
      if (!mesh.userData.isTrayComponent) return;
      mesh.userData.originalMatrices.forEach((o, i) => { t.makeTranslation(0, Math.max(0, (o.elements[13] + 1) / 2) * E.tray * p, 0); mesh.setMatrixAt(i, m.multiplyMatrices(t, o)); });
      mesh.instanceMatrix.needsUpdate = true;
    });
    ['fiberTray', 'copperTray', 'powerTray'].forEach(n => { this.layers[n].position.y = E[n] * p; });
    D.units.forEach(u => { u.obj.position.copy(u.orig).addScaledVector(u.d, p); if (u.axis) u.obj.scale[u.axis] = u.s0 * (1 + u.kz * p); });
    D.insts.forEach(u => {
      u.orig.forEach((o, i) => { if (u.kz) t.makeScale(1, 1, 1 + u.kz * p); else t.makeTranslation(0, 0, u.dz[i] * p); u.mesh.setMatrixAt(i, m.multiplyMatrices(t, o)); });
      u.mesh.instanceMatrix.needsUpdate = true;
    });
    D.lods.forEach(l => l.o.levels.forEach((v, i) => { v.distance = p > 0 && i ? 1e4 : l.d[i]; }));     // 拆解時風牆一律用細部模型
    // 天花板與線架同步抬升（吊架保持接頂），牆與柱跟著拉高
    const lift = E.powerTray * p, H = this.VR_LAYOUT.room.ceilingY; this.ceilingGroup.position.y = lift;
    (this.roomWalls || []).forEach(w => { w.scale.y = (H + lift) / H; w.position.y = (H + lift) / 2; });
    this.envColumns.forEach(c => { const h = c.userData.h + lift; c.scale.y = h / c.userData.h; c.position.y = c.userData.botY + h / 2; });
  },
});
// 全景視角下切換拆解時，鏡頭一併退到看得到全部圖層的位置
DTC._toggleExplodeCore = DTC.toggleExplode;
DTC.toggleExplode = function () {
  if (this._explodeAnimating) return;
  this._toggleExplodeCore();
  if (document.getElementById('cam_overview').classList.contains('active')) this.setCamera('overview');
};
