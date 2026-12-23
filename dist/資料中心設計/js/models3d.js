// ── 參數化 3D 精細模型元件庫 ─────────────────────────────────────────────
// 自白區展廳版 createRack()/createCDU() 移植改寫：所有尺寸由物件屬性
// (obj.w/d/h/u/cooling/supplyT...) 計算，禁止硬編碼特定專案座標。
// 材質與幾何皆走快取，同尺寸設備共用 geometry（降低 draw call 與記憶體）。
// Three.js r128：不可用 CapsuleGeometry / import 語法。

const Models3D = (() => {

  const _mats = {};
  const _geos = {};
  const _texs = {};

  function _mat(key, factory) {
    if (!_mats[key]) _mats[key] = factory();
    return _mats[key];
  }
  function _geo(key, factory) {
    if (!_geos[key]) _geos[key] = factory();
    return _geos[key];
  }
  function _tex(key, factory) {
    if (!_texs[key]) _texs[key] = factory();
    return _texs[key];
  }

  // ── 共用材質 ──────────────────────────────────────
  function M() {
    return {
      frame:   _mat('frame',   () => new THREE.MeshStandardMaterial({ color: 0x1a2735, roughness: 0.5, metalness: 0.8 })),
      darkSide:_mat('darkSide',() => new THREE.MeshStandardMaterial({ color: 0x090f1e, roughness: 0.4, metalness: 0.5, transparent: true, opacity: 0.8 })),
      blade:   _mat('blade',   () => new THREE.MeshStandardMaterial({ color: 0x3d4a5c, roughness: 0.55, metalness: 0.6 })),
      bladeFace:_mat('bladeFace',()=> new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.35, metalness: 0.75 })),
      chrome:  _mat('chrome',  () => new THREE.MeshStandardMaterial({ color: 0x8a97a8, roughness: 0.2, metalness: 0.95 })),
      copper:  _mat('copper',  () => new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.9 })),
      pduBar:  _mat('pduBar',  () => new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.6, metalness: 0.4 })),
      ledCyan: _mat('ledCyan', () => new THREE.MeshBasicMaterial({ color: 0x00ffff })),
      ledGreen:_mat('ledGreen',() => new THREE.MeshBasicMaterial({ color: 0x00ff66 })),
      ledAmber:_mat('ledAmber',() => new THREE.MeshBasicMaterial({ color: 0xffaa00 })),
      hoseBlue:_mat('hoseBlue',() => new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.35 })),
      hoseRed: _mat('hoseRed', () => new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.35 })),
      glass:   _mat('glass',   () => new THREE.MeshPhysicalMaterial({
                 color: 0x88ccff, transmission: 0.9, transparent: true, opacity: 0.22, roughness: 0.12, thickness: 0.01 })),
      cduBody: _mat('cduBody', () => new THREE.MeshStandardMaterial({ color: 0x3e4047, roughness: 0.5, metalness: 0.35 })),
      louver:  _mat('louver',  () => new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.1 })),
    };
  }

  // ── 沖孔網門貼圖（canvas 產生一次共用） ────────────
  function _meshDoorTexture() {
    return _tex('meshDoor', () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, 64, 128);
      ctx.fillStyle = '#1e293b';
      for (let y = 4; y < 128; y += 8) {
        for (let x = 4 + (y % 16 === 4 ? 0 : 4); x < 64; x += 8) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 6);
      return tex;
    });
  }

  // ── 品牌銘板貼圖 ──────────────────────────────────
  function _brandTexture(label) {
    const key = `brand_${label}`;
    return _tex(key, () => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#060a12';
      ctx.fillRect(0, 0, 256, 64);
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(2, 2, 252, 60);
      ctx.fillStyle = '#76b900';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 32);
      return new THREE.CanvasTexture(c);
    });
  }

  // ── 波紋鋼質感貼圖 ──────────────────────────────────
  function _corrugatedTexture(colorHex) {
    const key = `corr_${colorHex}`;
    return _tex(key, () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      for (let x = 0; x < 64; x += 16) {
        ctx.fillRect(x, 0, 8, 64);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      for (let x = 8; x < 64; x += 16) {
        ctx.fillRect(x, 0, 8, 64);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(8, 2);
      return tex;
    });
  }

  // ── R4-1 程序化貼圖庫：全部 canvas 生成、零外部資源，同型設備共用（key
  // 快取）。尺寸上限 128×128（R4-4 效能守門：貼圖上限 512，這裡的細節密度
  // 用不到那麼大，128 已經足夠透過 RepeatWrapping 鋪滿大面）───────

  // 細橫紋拉絲金屬（機櫃側板、CDU 外殼）
  function _brushedMetal(colorHex) {
    const key = `brushed_${colorHex}`;
    return _tex(key, () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y++) {
        const shade = (Math.sin(y * 1.7) * 0.5 + 0.5) * 0.12;
        ctx.fillStyle = `rgba(255,255,255,${shade.toFixed(3)})`;
        ctx.fillRect(0, y, 64, 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 4);
      return tex;
    });
  }

  // 細噪點粉體烤漆（UPS / 電池櫃 / 變壓器）
  function _powderCoat(colorHex) {
    const key = `powder_${colorHex}`;
    return _tex(key, () => {
      const c = document.createElement('canvas');
      c.width = 48; c.height = 48;
      const ctx = c.getContext('2d');
      ctx.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 48, 48);
      for (let i = 0; i < 500; i++) {
        const x = Math.random() * 48, y = Math.random() * 48;
        const v = Math.random() * 0.08;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`;
        ctx.fillRect(x, y, 1, 1);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 2);
      return tex;
    });
  }

  // 沖孔網（_meshDoorTexture 的參數化通用版：可指定底色與孔徑）
  function _perforated(colorHex, holePx = 2.2) {
    const key = `perf_${colorHex}_${holePx}`;
    return _tex(key, () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      for (let y = 4; y < 64; y += 8) {
        for (let x = 4 + (y % 16 === 4 ? 0 : 4); x < 64; x += 8) {
          ctx.beginPath();
          ctx.arc(x, y, holePx, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    });
  }

  // 黃黑警示斜紋（發電機底座、變壓器圍欄）
  function _warningStripe() {
    return _tex('warningStripe', () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#facc15';
      ctx.save();
      ctx.translate(32, 32);
      ctx.rotate(Math.PI / 4);
      for (let x = -64; x < 64; x += 16) {
        ctx.fillRect(x, -64, 8, 128);
      }
      ctx.restore();
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    });
  }

  // 混凝土地面（灰區/戶外機械平台用）
  function _concreteFloor() {
    return _tex('concreteFloor', () => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#3a3a3e';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 800; i++) {
        const x = Math.random() * 128, y = Math.random() * 128;
        const v = Math.random() * 0.1;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(1, 1, 126, 126);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    });
  }

  // ══════════════════════════════════════════════════
  //  機櫃（參數化：wM×dM×hM、u 數、冷卻方式）
  //  回傳 { hinge, leds, clickMesh } 供 render3d 掛動畫/點擊
  // ══════════════════════════════════════════════════
  function buildRack(group, obj, wM, dM, hM) {
    const m = M();
    const dimKey = `${wM.toFixed(2)}_${dM.toFixed(2)}_${hM.toFixed(2)}`;

    let frameMat = m.frame;
    let sideMat = m.darkSide;
    if (obj.color) {
      const hexVal = parseInt(obj.color.replace('#', '0x'), 16);
      frameMat = new THREE.MeshStandardMaterial({ color: hexVal, roughness: 0.5, metalness: 0.8 });
      sideMat = new THREE.MeshStandardMaterial({ color: hexVal, roughness: 0.4, metalness: 0.5, transparent: true, opacity: 0.8 });
    }

    // 0. 整體外框描邊（遠景辨識用，避免看起來是黑色實心塊）
    const outlineGeo = _geo(`rk_outline_${dimKey}`, () => new THREE.BoxGeometry(wM, hM, dM));
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(outlineGeo),
      _mat('rk_edge', () => new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.6 })));
    group.add(outline);

    // 1. 四角立柱
    const postW = 0.03;
    const postGeo = _geo(`rk_post_${dimKey}`, () => new THREE.BoxGeometry(postW, hM, postW));
    [[-wM/2 + postW/2, dM/2 - postW/2], [wM/2 - postW/2, dM/2 - postW/2],
     [-wM/2 + postW/2, -dM/2 + postW/2], [wM/2 - postW/2, -dM/2 + postW/2]].forEach(p => {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(p[0], 0, p[1]);
      group.add(post);
    });

    // 2. 頂蓋 / 底座
    const plateGeo = _geo(`rk_plate_${dimKey}`, () => new THREE.BoxGeometry(wM, 0.03, dM));
    const topPlate = new THREE.Mesh(plateGeo, frameMat);
    topPlate.position.y = hM/2 - 0.015;
    group.add(topPlate);
    const botPlate = new THREE.Mesh(plateGeo, frameMat);
    botPlate.position.y = -hM/2 + 0.015;
    group.add(botPlate);

    // 3. 側板 / 背板
    const sideGeo = _geo(`rk_side_${dimKey}`, () => new THREE.BoxGeometry(0.012, hM - 0.06, dM - 0.06));
    const lp = new THREE.Mesh(sideGeo, sideMat); lp.position.set(-wM/2 + 0.006, 0, 0); group.add(lp);
    const rp = new THREE.Mesh(sideGeo, sideMat); rp.position.set(wM/2 - 0.006, 0, 0);  group.add(rp);
    const backGeo = _geo(`rk_back_${dimKey}`, () => new THREE.BoxGeometry(wM - 0.06, hM - 0.06, 0.012));
    const bp = new THREE.Mesh(backGeo, sideMat); bp.position.set(0, 0, -dM/2 + 0.006); group.add(bp);

    // 4. 伺服器刀鋒層（數量依 u 數，2U 一層；LED 每層一顆 ≤ 21 顆/櫃）
    const u = obj.u || 42;
    const bladeCount = Math.max(6, Math.min(21, Math.round(u / 2)));
    const bladeH = (hM - 0.24) / bladeCount;
    const bladeGeo = _geo(`rk_blade_${dimKey}_${bladeCount}`, () =>
      new THREE.BoxGeometry(wM - 0.09, bladeH * 0.78, dM - 0.1));
    const faceGeo = _geo(`rk_face_${dimKey}_${bladeCount}`, () =>
      new THREE.BoxGeometry(wM - 0.1, bladeH * 0.66, 0.008));
    const handleGeo = _geo(`rk_handle`, () => new THREE.BoxGeometry(0.02, 0.006, 0.006));
    const ledGeo = _geo('rk_led', () => new THREE.SphereGeometry(0.012, 6, 6));
    const ledMat = obj.cooling === 'liquid' ? m.ledCyan : m.ledGreen;
    const leds = [];

    for (let i = 0; i < bladeCount; i++) {
      const y = -hM/2 + 0.12 + i * bladeH + bladeH/2;
      const blade = new THREE.Mesh(bladeGeo, m.blade);
      blade.position.set(0, y, 0);
      group.add(blade);

      // 前面板
      const face = new THREE.Mesh(faceGeo, m.bladeFace);
      face.position.set(0, y, dM/2 - 0.045);
      group.add(face);

      // 抽取把手 ×2
      const h1 = new THREE.Mesh(handleGeo, m.chrome);
      h1.position.set(-wM/2 + 0.06, y - bladeH * 0.18, dM/2 - 0.04);
      group.add(h1);
      const h2 = new THREE.Mesh(handleGeo, m.chrome);
      h2.position.set(wM/2 - 0.06, y - bladeH * 0.18, dM/2 - 0.04);
      group.add(h2);

      // 狀態 LED
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(-wM/2 + 0.055, y + bladeH * 0.16, dM/2 - 0.038);
      group.add(led);
      leds.push(led);
    }

    // 5. 液冷機櫃：背部 manifold 立管 ×2（藍/紅）+ QDC 快接頭點（R4-2：移到
    // 背板外側，明確突出於機櫃輪廓，不會被半透明背板擋住看不清楚）
    if (obj.cooling === 'liquid' || obj.cooling === 'hybrid') {
      const manifoldZ = -dM / 2 - 0.035; // 背板外側
      const hoseGeo = _geo(`rk_hose_${dimKey}`, () =>
        new THREE.CylinderGeometry(0.022, 0.022, hM - 0.3, 10));
      const hb = new THREE.Mesh(hoseGeo, m.hoseBlue);
      hb.position.set(-wM/2 + 0.09, 0, manifoldZ);
      hb.castShadow = true;
      group.add(hb);
      const hr = new THREE.Mesh(hoseGeo, m.hoseRed);
      hr.position.set(wM/2 - 0.09, 0, manifoldZ);
      hr.castShadow = true;
      group.add(hr);

      // QDC 快接頭（每支立管兩顆：頂部供水、底部回水）
      const qdcGeo = _geo('rk_qdc', () => new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10));
      [-wM/2 + 0.09, wM/2 - 0.09].forEach(x => {
        [hM/2 - 0.1, -hM/2 + 0.1].forEach(y => {
          const qdc = new THREE.Mesh(qdcGeo, m.chrome);
          qdc.rotation.x = Math.PI / 2;
          qdc.position.set(x, y, manifoldZ);
          group.add(qdc);
        });
      });
    }

    // 6. 背面 PDU 直條 ×2
    const pduGeo = _geo(`rk_pdu_${dimKey}`, () => new THREE.BoxGeometry(0.045, hM - 0.35, 0.045));
    const pdu1 = new THREE.Mesh(pduGeo, m.pduBar);
    pdu1.position.set(-wM/2 + 0.16, 0, -dM/2 + 0.04);
    group.add(pdu1);
    const pdu2 = new THREE.Mesh(pduGeo, m.pduBar);
    pdu2.position.set(wM/2 - 0.16, 0, -dM/2 + 0.04);
    group.add(pdu2);

    // 7. 前玻璃機門（鉸鏈在左側，render3d 開門動畫沿用）
    const hinge = new THREE.Group();
    hinge.position.set(-wM/2, 0, dM/2);
    const doorGeo = _geo(`rk_door_${dimKey}`, () => new THREE.BoxGeometry(wM, hM - 0.06, 0.01));
    const door = new THREE.Mesh(doorGeo, m.glass);
    door.position.set(wM/2, 0, 0.005);
    door.castShadow = true;
    door.userData = { objId: obj.id };
    hinge.add(door);

    // 門框 + 把手
    const doorFrameGeo = _geo(`rk_dframe_${dimKey}`, () => new THREE.BoxGeometry(0.02, hM - 0.06, 0.015));
    const dfL = new THREE.Mesh(doorFrameGeo, frameMat); dfL.position.set(0.01, 0, 0.005); hinge.add(dfL);
    const dfR = new THREE.Mesh(doorFrameGeo, frameMat); dfR.position.set(wM - 0.01, 0, 0.005); hinge.add(dfR);
    const handleBarGeo = _geo(`rk_hbar_${dimKey}`, () => new THREE.CylinderGeometry(0.008, 0.008, Math.min(0.35, hM * 0.18), 8));
    const hbMesh = new THREE.Mesh(handleBarGeo, m.chrome);
    hbMesh.position.set(wM - 0.05, 0, 0.03);
    hinge.add(hbMesh);
    group.add(hinge);

    // 8. 頂板品牌銘板
    const brandGeo = _geo(`rk_brand_${dimKey}`, () => new THREE.PlaneGeometry(wM * 0.7, 0.09));
    const brand = new THREE.Mesh(brandGeo,
      new THREE.MeshBasicMaterial({ map: _brandTexture(obj.cooling === 'liquid' ? 'NVL RACK' : 'DC RACK'), transparent: true }));
    brand.position.set(0, hM/2 - 0.07, dM/2 + 0.012);
    group.add(brand);

    // 9. 頂板氣流前進箭頭指示與出線孔 (LOD & Airflow Orientation)
    const arrowGeo = _geo(`rk_arrow_${dimKey}`, () => {
      const shape = new THREE.Shape();
      const aw = Math.min(0.2, wM * 0.38);
      const al = Math.min(0.24, dM * 0.38);
      shape.moveTo(0, al / 2);
      shape.lineTo(aw / 2, -al / 4);
      shape.lineTo(aw / 4, -al / 4);
      shape.lineTo(aw / 4, -al / 2);
      shape.lineTo(-aw / 4, -al / 2);
      shape.lineTo(-aw / 4, -al / 4);
      shape.lineTo(-aw / 2, -al / 4);
      shape.closePath();
      return new THREE.ShapeGeometry(shape);
    });
    const arrowMesh = new THREE.Mesh(arrowGeo, _mat('rk_arrow_mat', () => new THREE.MeshBasicMaterial({
      color: 0x38bdf8, side: THREE.DoubleSide
    })));
    arrowMesh.rotation.x = -Math.PI / 2;
    arrowMesh.position.set(0, hM / 2 + 0.002, 0);
    group.add(arrowMesh);

    // 頂部出線孔 (Cable Knockouts)
    const koGeo = _geo(`rk_ko_${dimKey}`, () => new THREE.PlaneGeometry(wM * 0.22, dM * 0.12));
    const koMat = _mat('rk_ko_mat', () => new THREE.MeshBasicMaterial({ color: 0x050811 }));
    const koL = new THREE.Mesh(koGeo, koMat);
    koL.rotation.x = -Math.PI / 2;
    koL.position.set(-wM * 0.28, hM / 2 + 0.001, -dM * 0.25);
    group.add(koL);
    const koR = new THREE.Mesh(koGeo, koMat);
    koR.rotation.x = -Math.PI / 2;
    koR.position.set(wM * 0.28, hM / 2 + 0.001, -dM * 0.25);
    group.add(koR);

    return { hinge, leds, clickMesh: door };
  }

  // ══════════════════════════════════════════════════
  //  CDU（參數化：wM×dM×hM、supplyT/returnT 即時顯示）
  //  回傳 { clickMesh }
  // ══════════════════════════════════════════════════
  function buildCdu(group, obj, wM, dM, hM) {
    const m = M();
    const dimKey = `${wM.toFixed(2)}_${dM.toFixed(2)}_${hM.toFixed(2)}`;

    // 1. 主體櫃
    const bodyGeo = _geo(`cdu_body_${dimKey}`, () => new THREE.BoxGeometry(wM, hM, dM));
    const body = new THREE.Mesh(bodyGeo, m.cduBody);
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      _mat('cdu_edge', () => new THREE.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.6 })));
    group.add(edges);

    // 2. 液晶監控螢幕（canvas 貼圖，即時帶入供回水溫）
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#060d1a'; ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#7c3aed'; ctx.fillRect(0, 0, 256, 20);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`${obj.label || 'CDU'} TELEMETRY`, 8, 14);
    ctx.fillStyle = '#00f2ff'; ctx.font = 'bold 20px monospace';
    ctx.fillText(`SUP: ${obj.supplyT || 45}°C`, 14, 52);
    ctx.fillStyle = '#ff3c00';
    ctx.fillText(`RET: ${obj.returnT || 55}°C`, 14, 84);
    ctx.fillStyle = '#22c55e'; ctx.font = '11px sans-serif';
    ctx.fillText(`● ${obj.kw || 800} kW ACTIVE`, 14, 114);

    const screen = new THREE.Mesh(
      _geo(`cdu_scr_${dimKey}`, () => new THREE.PlaneGeometry(wM * 0.55, hM * 0.2)),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
    screen.position.set(0, hM * 0.22, dM/2 + 0.003);
    group.add(screen);

    // 3. 前下方百葉 + 雙循環泵浦
    const louverGeo = _geo(`cdu_louver_${dimKey}`, () => new THREE.BoxGeometry(wM - 0.08, hM * 0.28, 0.012));
    const louver = new THREE.Mesh(louverGeo, m.louver);
    louver.position.set(0, -hM * 0.28, dM/2 + 0.002);
    group.add(louver);

    const pumpGeo = _geo(`cdu_pump_${dimKey}`, () => new THREE.CylinderGeometry(Math.min(0.06, wM*0.12), Math.min(0.06, wM*0.12), 0.24, 12));
    [-wM*0.22, wM*0.22].forEach(x => {
      const pump = new THREE.Mesh(pumpGeo, m.chrome);
      pump.rotation.x = Math.PI / 2;
      pump.position.set(x, -hM * 0.28, dM/2 + 0.1);
      group.add(pump);
    });

    // 4. 頂部供回水立管 ×4（藍供 / 紅回，帶法蘭）
    const riserGeo = _geo(`cdu_riser`, () => new THREE.CylinderGeometry(0.035, 0.035, 0.22, 10));
    const flangeGeo = _geo(`cdu_flange`, () => new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10));
    const xs = [-wM*0.3, -wM*0.1, wM*0.1, wM*0.3];
    xs.forEach((x, i) => {
      const mat = i < 2 ? m.hoseBlue : m.hoseRed;
      const riser = new THREE.Mesh(riserGeo, mat);
      riser.position.set(x, hM/2 + 0.11, 0);
      group.add(riser);
      const flange = new THREE.Mesh(flangeGeo, m.chrome);
      flange.position.set(x, hM/2 + 0.21, 0);
      group.add(flange);
    });

    // 5. 側面過濾器 + 狀態燈
    const filterGeo = _geo(`cdu_filter_${dimKey}`, () => new THREE.CylinderGeometry(0.045, 0.045, hM * 0.3, 10));
    const filter = new THREE.Mesh(filterGeo, m.chrome);
    filter.position.set(wM/2 + 0.05, -hM * 0.1, 0);
    group.add(filter);

    const statusLed = new THREE.Mesh(_geo('cdu_led', () => new THREE.SphereGeometry(0.012, 8, 8)), m.ledGreen);
    statusLed.position.set(wM * 0.35, hM * 0.42, dM/2 + 0.01);
    group.add(statusLed);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  貨櫃外殼（參數化：wM×dM×hM）
  // ══════════════════════════════════════════════════
  function buildContainer(group, obj, wM, dM, hM) {
    const wallColor = obj.type === 'container20' ? 0x22c55e : 0xf97316;
    const wallTex = _corrugatedTexture(wallColor);
    const wallMat = _mat(`wall_${obj.type}`, () => new THREE.MeshStandardMaterial({
      color: wallColor,
      map: wallTex,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.5,
      metalness: 0.5,
    }));
    const frameMat = _mat(`frame_${obj.type}`, () => new THREE.MeshStandardMaterial({
      color: wallColor,
      roughness: 0.4,
      metalness: 0.6,
    }));
    const floorMat = _mat('floor_gray', () => new THREE.MeshStandardMaterial({
      color: 0x3f3f46,
      roughness: 0.8,
      metalness: 0.2,
    }));
    const roofMat = _mat(`roof_${obj.type}`, () => new THREE.MeshStandardMaterial({
      color: wallColor,
      transparent: true,
      opacity: 0.12,
      roughness: 0.5,
      metalness: 0.4,
    }));
    const rodMat = _mat('lock_rod', () => new THREE.MeshStandardMaterial({
      color: 0x71717a,
      roughness: 0.3,
      metalness: 0.8,
    }));

    // 1. 地板（高架／二層以上堆疊貨櫃使用半透明底板，避免遮擋下層設備）
    const floorGeo = _geo('ctn_floor', () => new THREE.BoxGeometry(1, 1, 1));
    const floorMesh = new THREE.Mesh(floorGeo, (obj.elevation || 0) >= 1500 ? roofMat : floorMat);
    floorMesh.scale.set(wM, 0.05, dM);
    floorMesh.position.set(0, -hM/2 + 0.025, 0);
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    // 2. 四支主立柱
    const pillarGeo = _geo('ctn_pillar', () => new THREE.BoxGeometry(0.1, hM - 0.05, 0.1));
    const px = wM / 2 - 0.05;
    const pz = dM / 2 - 0.05;
    const py = 0.025;
    [[-px, -pz], [-px, pz], [px, -pz], [px, pz]].forEach(([x, z]) => {
      const pMesh = new THREE.Mesh(pillarGeo, frameMat);
      pMesh.position.set(x, py, z);
      pMesh.castShadow = true;
      group.add(pMesh);
    });

    // 3. 頂部框樑
    const longBeamGeo = _geo(`ctn_lbeam_${wM.toFixed(1)}`, () => new THREE.BoxGeometry(wM, 0.1, 0.1));
    [-(dM/2 - 0.05), (dM/2 - 0.05)].forEach(z => {
      const bMesh = new THREE.Mesh(longBeamGeo, frameMat);
      bMesh.position.set(0, hM/2 - 0.05, z);
      group.add(bMesh);
    });
    const shortBeamGeo = _geo(`ctn_sbeam_${dM.toFixed(1)}`, () => new THREE.BoxGeometry(0.1, 0.1, dM - 0.2));
    [-(wM/2 - 0.05), (wM/2 - 0.05)].forEach(x => {
      const bMesh = new THREE.Mesh(shortBeamGeo, frameMat);
      bMesh.position.set(x, hM/2 - 0.05, 0);
      group.add(bMesh);
    });

    // 4. 屋頂
    const roofMesh = new THREE.Mesh(_geo('ctn_roof', () => new THREE.BoxGeometry(1, 0.02, 1)), roofMat);
    roofMesh.scale.set(wM - 0.1, 0.02, dM - 0.1);
    roofMesh.position.set(0, hM/2 - 0.01, 0);
    group.add(roofMesh);

    // 5. 兩側長側牆
    const wallLongGeo = _geo(`ctn_wlong_${wM.toFixed(1)}`, () => new THREE.PlaneGeometry(wM - 0.2, hM - 0.15));
    [-(dM/2 - 0.005), (dM/2 - 0.005)].forEach((z, i) => {
      const wall = new THREE.Mesh(wallLongGeo, wallMat);
      wall.position.set(0, py, z);
      if (i === 0) {
        wall.rotation.y = 0;
      } else {
        wall.rotation.y = Math.PI;
      }
      group.add(wall);
    });

    // 6. 後端短牆
    const wallShortGeo = _geo(`ctn_wshort_${dM.toFixed(1)}`, () => new THREE.PlaneGeometry(dM - 0.2, hM - 0.15));
    const backWall = new THREE.Mesh(wallShortGeo, wallMat);
    backWall.position.set(-(wM/2 - 0.005), py, 0);
    backWall.rotation.y = Math.PI / 2;
    group.add(backWall);

    // 7. 前端門板
    const doorW = (dM - 0.2) / 2;
    const doorGeo = _geo(`ctn_door_${dM.toFixed(1)}`, () => new THREE.PlaneGeometry(doorW, hM - 0.15));
    const lDoor = new THREE.Mesh(doorGeo, wallMat);
    lDoor.position.set(wM/2 - 0.005, py, -doorW / 2);
    lDoor.rotation.y = -Math.PI / 2;
    group.add(lDoor);
    const rDoor = new THREE.Mesh(doorGeo, wallMat);
    rDoor.position.set(wM/2 - 0.005, py, doorW / 2);
    rDoor.rotation.y = -Math.PI / 2;
    group.add(rDoor);

    const rodGeo = _geo('ctn_lock_rod', () => new THREE.CylinderGeometry(0.008, 0.008, hM - 0.15, 6));
    const rodZs = [-doorW * 0.7, -doorW * 0.3, doorW * 0.3, doorW * 0.7];
    rodZs.forEach(z => {
      const rod = new THREE.Mesh(rodGeo, rodMat);
      rod.position.set(wM/2 + 0.005, py, z);
      group.add(rod);
    });

    // 8. 輪廓描邊
    const outlineGeo = _geo(`ctn_outline_${wM.toFixed(1)}`, () => new THREE.BoxGeometry(wM, hM, dM));
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(outlineGeo),
      _mat(`edge_${obj.type}`, () => new THREE.LineBasicMaterial({ color: wallColor, transparent: true, opacity: 0.8 }))
    );
    group.add(edges);
  }

  // ── 沖孔網罩貼圖（同心圓＋輻條，Fanwall 風扇網罩用；跟 _meshDoorTexture
  // 一樣是 canvas 產生一次共用的手法，只是圖案改成圓形網罩） ─────────
  function _fanGrillTexture() {
    return _tex('fanGrill', () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 64, 64);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      for (let r = 6; r < 32; r += 6) {
        ctx.beginPath();
        ctx.arc(32, 32, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        ctx.beginPath();
        ctx.moveTo(32, 32);
        ctx.lineTo(32 + Math.cos(a) * 31, 32 + Math.sin(a) * 31);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      return tex;
    });
  }

  // ══════════════════════════════════════════════════
  //  Fanwall（面板陣列 + 圓形風扇網 + 運轉風扇動畫）
  //  回傳 { fans, clickMesh }；fans 給 render3d.js 掛進 _fans3d 動畫清單
  // ══════════════════════════════════════════════════
  function buildFanwall(group, obj, wM, dM, hM) {
    const m = M();
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const bodyMat = _mat('fw_body', () => new THREE.MeshStandardMaterial({ color: 0x083344, roughness: 0.5, metalness: 0.4 }));
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('fw_edge', () => new THREE.LineBasicMaterial({ color: 0x0891b2, transparent: true, opacity: 0.6 }))));

    const fanR = Math.min(hM * 0.22, wM * 0.14);
    const cols = Math.max(2, Math.round(wM / (fanR * 2.6)));
    const rows = 2;
    const grillTex = _fanGrillTexture();
    const grillMat = _mat('fw_grill', () => new THREE.MeshBasicMaterial({ map: grillTex, transparent: true, opacity: 0.85 }));
    const grillGeo  = _geo(`fw_grill_${fanR.toFixed(2)}`, () => new THREE.CircleGeometry(fanR, 24));
    const ringGeo   = _geo(`fw_ring_${fanR.toFixed(2)}`,  () => new THREE.TorusGeometry(fanR, fanR * 0.08, 8, 24));

    // ── 共用檔緣幾何與材質 ──
    const NUM_BLADES = 5;
    const hubR       = fanR * 0.18;
    const bladeLen   = fanR * 0.76;
    const bladeChord = fanR * 0.28;
    const bladeThick = Math.max(0.004, fanR * 0.03);
    const sweepAngle = Math.PI * 0.18;   // 後掠角
    const bladeMat5  = _mat('fw_blade5', () => new THREE.MeshStandardMaterial({
      color: 0x1a3a4a, roughness: 0.35, metalness: 0.75, side: THREE.DoubleSide,
    }));
    const singleBladeGeo = _geo(`fw_sblade_${fanR.toFixed(2)}`,
      () => new THREE.BoxGeometry(bladeChord, bladeLen, bladeThick)
    );
    const hubGeo = _geo(`fw_hub_${fanR.toFixed(2)}`,
      () => new THREE.CylinderGeometry(hubR, hubR * 1.1, bladeThick * 2.5, 16)
    );

    const fans = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const fx = -wM / 2 + (c + 0.5) * (wM / cols);
        const fy = -hM / 2 + (r + 0.5) * (hM / rows);
        const fz = dM / 2 + 0.008;

        // 外環金屬圈
        const ring = new THREE.Mesh(ringGeo, m.chrome);
        ring.position.set(fx, fy, fz);
        group.add(ring);

        // ── 風扇旋轉 Group（動畫迴圈對此做 rotation.z += delta，面朝外旋轉）──
        const fanGroup = new THREE.Group();
        fanGroup.position.set(fx, fy, fz + 0.004);
        group.add(fanGroup);
        fans.push(fanGroup);

        // 5 片後掠扇葉
        for (let b = 0; b < NUM_BLADES; b++) {
          const angle = (b / NUM_BLADES) * Math.PI * 2;
          const bladeMesh = new THREE.Mesh(singleBladeGeo, bladeMat5);
          const rad = hubR + bladeLen / 2;
          bladeMesh.position.set(
            Math.cos(angle + sweepAngle) * rad,
            Math.sin(angle + sweepAngle) * rad,
            0
          );
          bladeMesh.rotation.z = angle + sweepAngle + Math.PI / 2;
          bladeMesh.rotation.x = Math.PI * 0.08;  // 輕微仰角
          fanGroup.add(bladeMesh);
        }

        // 中心輪轂（鉻合金）
        const hub = new THREE.Mesh(hubGeo, m.chrome);
        hub.rotation.x = Math.PI / 2;
        fanGroup.add(hub);

        // 護網（疊在最外層，不隨 fanGroup 旋轉）
        const grille = new THREE.Mesh(grillGeo, grillMat);
        grille.position.set(fx, fy, fz + bladeThick * 0.5 + 0.014);
        group.add(grille);
      }
    }


    return { fans, clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  Sidecar RDHx（薄櫃 + 背門散熱網 + 頂部進出水短管）
  // ══════════════════════════════════════════════════
  function buildSidecar(group, obj, wM, dM, hM) {
    const m = M();
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('sc_body', () => new THREE.MeshStandardMaterial({ color: 0x042f2e, roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('sc_edge', () => new THREE.LineBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.6 }))));

    // 背門散熱網（沖孔網貼圖，沿用 _meshDoorTexture）
    const doorGeo = _geo(`sc_door_${dM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.PlaneGeometry(dM * 0.9, hM * 0.85));
    const doorMesh = new THREE.Mesh(doorGeo, _mat('sc_doormat', () => new THREE.MeshStandardMaterial({ map: _meshDoorTexture(), roughness: 0.6 })));
    doorMesh.rotation.y = Math.PI / 2;
    doorMesh.position.set(-wM / 2 - 0.005, 0, 0);
    group.add(doorMesh);

    // 頂部進出水短管
    const riserGeo = _geo('sc_riser', () => new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8));
    const hb = new THREE.Mesh(riserGeo, m.hoseBlue);
    hb.position.set(0, hM / 2 + 0.06, -dM * 0.2);
    group.add(hb);
    const hr = new THREE.Mesh(riserGeo, m.hoseRed);
    hr.position.set(0, hM / 2 + 0.06, dM * 0.2);
    group.add(hr);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  Genset（排氣管 + 散熱柵，辨識度優先）
  // ══════════════════════════════════════════════════
  function buildGenset(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('gen_body', () => new THREE.MeshStandardMaterial({ color: 0x271204, roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('gen_edge', () => new THREE.LineBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.6 }))));

    // 排氣管（機頂斜出）
    const pipeR = Math.min(0.06, wM * 0.05);
    const pipeGeo = _geo(`gen_pipe_${pipeR.toFixed(3)}_${hM.toFixed(2)}`, () => new THREE.CylinderGeometry(pipeR, pipeR, hM * 0.5, 10));
    const pipe = new THREE.Mesh(pipeGeo, _mat('gen_pipemat', () => new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.4, metalness: 0.8 })));
    pipe.position.set(wM * 0.3, hM / 2 + hM * 0.2, -dM * 0.2);
    pipe.rotation.z = Math.PI * 0.08;
    group.add(pipe);

    // 散熱柵（沖孔網貼圖，裝在一側）
    const grillGeo = _geo(`gen_grill_${dM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.PlaneGeometry(dM * 0.85, hM * 0.6));
    const grillMesh = new THREE.Mesh(grillGeo, _mat('gen_grillmat', () => new THREE.MeshStandardMaterial({ map: _meshDoorTexture(), roughness: 0.6 })));
    grillMesh.rotation.y = Math.PI / 2;
    grillMesh.position.set(-wM / 2 - 0.005, 0, 0);
    group.add(grillMesh);

    // 底座油箱警示斜紋（R4-1：一眼可辨識這是發電機的招牌細節）
    const stripeH = Math.min(0.25, hM * 0.12);
    const stripeGeo = _geo(`gen_stripe_${wM.toFixed(2)}_${stripeH.toFixed(2)}`, () => new THREE.BoxGeometry(wM + 0.01, stripeH, dM + 0.01));
    const stripeMesh = new THREE.Mesh(stripeGeo, _mat('gen_stripemat', () => new THREE.MeshStandardMaterial({ map: _warningStripe(), roughness: 0.7 })));
    stripeMesh.position.set(0, -hM / 2 + stripeH / 2, 0);
    group.add(stripeMesh);

    return { clickMesh: body };
  }

  // R4-2 共用：頂置風扇陣列（面朝上，機頂出風）——氣冷冰機、Dry Cooler 共用。
  // 回傳 fans[]，呼叫端塞進 render3d.js 的 _fans3d 動畫清單
  // （render3d.js 每幀對清單裡每個項目做 fan.rotation.y += 0.15）。
  // 扇葉本身繞 fanGroup 的 local Y 自轉，fanGroup 不額外旋轉——local Y 正好
  // 等於世界 Y（機頂朝上的軸心方向），扇葉再靠自己的 rotation.x=-90° 躺平
  // 朝上，這樣旋轉起來才會是「從上往下看到扇葉繞著中心轉」而不是側面切線。
  function _buildRooftopFans(group, wM, dM, count, rows, mountY) {
    const cols = Math.max(1, Math.ceil(count / rows));
    const fanR = Math.min(wM / cols, dM / rows) * 0.36;
    const grillTex = _fanGrillTexture();
    const m = M();
    const bladeMat = _mat('rt_blade', () => new THREE.MeshStandardMaterial({ color: 0x0e2a35, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
    const grillMat = _mat('rt_grill', () => new THREE.MeshBasicMaterial({ map: grillTex, transparent: true, opacity: 0.85 }));
    const bladeGeo = _geo(`rt_blade_${fanR.toFixed(2)}`, () => new THREE.CircleGeometry(fanR * 0.92, 3));
    const grillGeo = _geo(`rt_grill_${fanR.toFixed(2)}`, () => new THREE.CircleGeometry(fanR, 16));
    const ringGeo = _geo(`rt_ring_${fanR.toFixed(2)}`, () => new THREE.TorusGeometry(fanR, fanR * 0.08, 8, 16));

    const fans = [];
    let placed = 0;
    for (let r = 0; r < rows && placed < count; r++) {
      for (let c = 0; c < cols && placed < count; c++, placed++) {
        const fx = -wM / 2 + (c + 0.5) * (wM / cols);
        const fz = -dM / 2 + (r + 0.5) * (dM / rows);

        const ring = new THREE.Mesh(ringGeo, m.chrome);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(fx, mountY + 0.01, fz);
        group.add(ring);

        const fanGroup = new THREE.Group();
        fanGroup.position.set(fx, mountY + 0.015, fz);
        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        blade.rotation.x = -Math.PI / 2;
        fanGroup.add(blade);
        group.add(fanGroup);
        fans.push(fanGroup);

        const grille = new THREE.Mesh(grillGeo, grillMat);
        grille.rotation.x = -Math.PI / 2;
        grille.position.set(fx, mountY + 0.022, fz);
        group.add(grille);
      }
    }
    return fans;
  }

  // ══════════════════════════════════════════════════
  //  Chiller：coolType 分派。水冷維持原本的壓縮機圓筒 ×2（辨識度已足夠，
  //  R3 之前就有）；氣冷是 R3-1 新增的分型，用 V 型盤管排 + 頂置風扇陣列 +
  //  端部控制箱 HMI（R4-2），風扇會轉，一眼跟水冷區分。
  // ══════════════════════════════════════════════════
  function buildChiller(group, obj, wM, dM, hM) {
    if (obj.coolType === 'watercooled') return _buildChillerWaterCooled(group, obj, wM, dM, hM);
    return _buildChillerAirCooled(group, obj, wM, dM, hM);
  }

  function _buildChillerWaterCooled(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM, hM * 0.7, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('ch_body', () => new THREE.MeshStandardMaterial({ color: 0x082f49, roughness: 0.5, metalness: 0.4 })));
    body.position.y = -hM * 0.15;
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('ch_edge', () => new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.6 })));
    edges.position.copy(body.position);
    group.add(edges);

    const cylR = Math.min(wM, dM) * 0.16;
    const cylGeo = _geo(`ch_cyl_${cylR.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.CylinderGeometry(cylR, cylR, hM * 0.5, 16));
    const cylMat = _mat('ch_cylmat', () => new THREE.MeshStandardMaterial({ color: 0x1e3a5c, roughness: 0.35, metalness: 0.75 }));
    [-wM * 0.2, wM * 0.2].forEach(x => {
      const cyl = new THREE.Mesh(cylGeo, cylMat);
      cyl.rotation.z = Math.PI / 2;
      cyl.position.set(x, hM * 0.25, 0);
      cyl.castShadow = true;
      group.add(cyl);
    });

    const pipeLen = Math.max(0.05, wM * 0.4 - cylR * 2);
    const pipeGeo = _geo(`ch_pipe_${cylR.toFixed(2)}_${pipeLen.toFixed(2)}`, () => new THREE.CylinderGeometry(cylR * 0.3, cylR * 0.3, pipeLen, 8));
    const pipe = new THREE.Mesh(pipeGeo, _mat('ch_pipemat', () => new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.3 })));
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, hM * 0.25, 0);
    group.add(pipe);

    return { clickMesh: body };
  }

  function _buildChillerAirCooled(group, obj, wM, dM, hM) {
    const baseH = hM * 0.75;
    const baseGeo = new THREE.BoxGeometry(wM, baseH, dM);
    const base = new THREE.Mesh(baseGeo, _mat('ch_ac_base', () => new THREE.MeshStandardMaterial({ color: 0x0c2a3d, roughness: 0.55, metalness: 0.4 })));
    base.position.y = -hM / 2 + baseH / 2;
    base.castShadow = true;
    base.userData = { objId: obj.id };
    group.add(base);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(baseGeo),
      _mat('ch_ac_edge', () => new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.6 })));
    edges.position.copy(base.position);
    group.add(edges);

    // V 型盤管排：兩側長邊各一片微傾斜的鰭片面板（沖孔網貼圖模擬鰭片紋理）
    const coilGeo = _geo(`ch_ac_coil_${wM.toFixed(2)}_${baseH.toFixed(2)}`, () => new THREE.PlaneGeometry(wM * 0.95, baseH * 0.85));
    const coilMat = _mat('ch_ac_coilmat', () => new THREE.MeshStandardMaterial({ map: _perforated(0x1e3a5c, 1.4), metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }));
    [-1, 1].forEach(side => {
      const coil = new THREE.Mesh(coilGeo, coilMat);
      coil.rotation.x = side > 0 ? -0.12 : 0.12;
      coil.rotation.y = 0;
      coil.position.set(0, base.position.y, side * dM * 0.48);
      group.add(coil);
    });

    // 頂置風扇陣列（會轉）
    const fanCount = Math.max(2, Math.round(wM / 1.1));
    const fans = _buildRooftopFans(group, wM, dM, fanCount, 1, hM * 0.25);

    // 端部控制箱 + HMI 發光屏
    const ctrlGeo = _geo(`ch_ac_ctrl_${dM.toFixed(2)}_${baseH.toFixed(2)}`, () => new THREE.BoxGeometry(0.3, baseH * 0.3, dM * 0.5));
    const ctrlBox = new THREE.Mesh(ctrlGeo, _mat('ch_ac_ctrlmat', () => new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 })));
    ctrlBox.position.set(wM / 2 - 0.15, base.position.y + baseH * 0.15, 0);
    group.add(ctrlBox);
    const hmiGeo = _geo('ch_ac_hmi', () => new THREE.PlaneGeometry(0.14, 0.1));
    const hmi = new THREE.Mesh(hmiGeo, _mat('ch_ac_hmimat', () => new THREE.MeshBasicMaterial({ color: 0x67e8f9 })));
    hmi.rotation.y = Math.PI / 2;
    hmi.position.set(wM / 2 - 0.001, base.position.y + baseH * 0.15, 0);
    group.add(hmi);

    return { fans, clickMesh: base };
  }

  // ══════════════════════════════════════════════════
  //  Dry Cooler（R3-2/R4-2）：V 型盤管排（同氣冷冰機手法）+ 頂置風扇陣列
  //  （2 排，對應 2D 符號的雙排風扇網格）+ 側面百葉貼圖 + 基座槽鋼
  // ══════════════════════════════════════════════════
  function buildDrycooler(group, obj, wM, dM, hM) {
    const baseGeo = new THREE.BoxGeometry(wM, hM * 0.7, dM);
    const base = new THREE.Mesh(baseGeo, _mat('dc_base', () => new THREE.MeshStandardMaterial({ color: 0x042f2e, roughness: 0.55, metalness: 0.4 })));
    base.position.y = -hM * 0.15;
    base.castShadow = true;
    base.userData = { objId: obj.id };
    group.add(base);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(baseGeo),
      _mat('dc_edge', () => new THREE.LineBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.6 })));
    edges.position.copy(base.position);
    group.add(edges);

    // 側面百葉貼圖（跟氣冷冰機的鰭片面板同手法，換個底色跟氣冷冰機區隔）
    const louverGeo = _geo(`dc_louver_${wM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.PlaneGeometry(wM * 0.95, hM * 0.6));
    const louverMat = _mat('dc_louvermat', () => new THREE.MeshStandardMaterial({ map: _perforated(0x115e59, 1.2), metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }));
    [-1, 1].forEach(side => {
      const louver = new THREE.Mesh(louverGeo, louverMat);
      louver.rotation.x = side > 0 ? -0.1 : 0.1;
      louver.rotation.y = 0;
      louver.position.set(0, base.position.y, side * dM * 0.48);
      group.add(louver);
    });

    // 基座槽鋼
    const railGeo = _geo(`dc_rail_${wM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.98, 0.08, 0.12));
    const railMat = _mat('dc_railmat', () => new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.5, metalness: 0.7 }));
    [-1, 1].forEach(side => {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, -hM / 2 + 0.04, side * dM * 0.42);
      group.add(rail);
    });

    // 頂置風扇陣列：2 排，數量取自 obj.fanCount（會轉）
    const fanCount = Math.max(2, obj.fanCount || 8);
    const fans = _buildRooftopFans(group, wM, dM, fanCount, 2, hM * 0.2);

    return { fans, clickMesh: base };
  }

  // ══════════════════════════════════════════════════
  //  Cooling Tower：圓形頂置軸流風機（會旋轉）+ 鋼構外殼 + 下部進風百葉 + 進出水管接口法蘭
  // ══════════════════════════════════════════════════
  function buildCoolingTower(group, obj, wM, dM, hM) {
    // 1. 塔體基座與集水盤 (Basin)
    const basinH = hM * 0.18;
    const basinGeo = _geo(`ct_basin_${wM.toFixed(2)}_${dM.toFixed(2)}`, () => new THREE.BoxGeometry(wM, basinH, dM));
    const basinMat = _mat('ct_basinmat', () => new THREE.MeshStandardMaterial({ color: 0x073b53, roughness: 0.5, metalness: 0.6 }));
    const basin = new THREE.Mesh(basinGeo, basinMat);
    basin.position.y = -hM / 2 + basinH / 2;
    basin.castShadow = true;
    basin.userData = { objId: obj.id };
    group.add(basin);

    // 2. 塔體主結構 (Tower Casing with FRP / Galvanized Panels)
    const casingH = hM * 0.62;
    const casingGeo = _geo(`ct_casing_${wM.toFixed(2)}_${dM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.96, casingH, dM * 0.96));
    const casingMat = _mat('ct_casingmat', () => new THREE.MeshStandardMaterial({ color: 0x034968, roughness: 0.45, metalness: 0.5 }));
    const casing = new THREE.Mesh(casingGeo, casingMat);
    casing.position.y = basin.position.y + basinH / 2 + casingH / 2;
    casing.castShadow = true;
    group.add(casing);

    // 塔身結構邊框
    const edgeMat = _mat('ct_edgemat', () => new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.7 }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(casingGeo), edgeMat);
    edges.position.copy(casing.position);
    group.add(edges);

    // 3. 下部進風百葉窗 (Air Intake Louvers)
    const louverH = casingH * 0.45;
    const louverMat = _mat('ct_louvermat', () => new THREE.MeshStandardMaterial({ map: _perforated(0x0e7490, 1.4), roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide }));
    const louverGeoW = _geo(`ct_louv_w_${wM.toFixed(2)}`, () => new THREE.PlaneGeometry(wM * 0.94, louverH));
    const louverGeoD = _geo(`ct_louv_d_${dM.toFixed(2)}`, () => new THREE.PlaneGeometry(dM * 0.94, louverH));
    [-1, 1].forEach(side => {
      const lz = new THREE.Mesh(louverGeoW, louverMat);
      lz.position.set(0, basin.position.y + basinH / 2 + louverH / 2 + 0.05, side * (dM * 0.485));
      if (side < 0) lz.rotation.y = Math.PI;
      group.add(lz);

      const lx = new THREE.Mesh(louverGeoD, louverMat);
      lx.position.set(side * (wM * 0.485), basin.position.y + basinH / 2 + louverH / 2 + 0.05, 0);
      lx.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(lx);
    });

    // 4. 頂部圓形出風錐筒 (Fan Cowl / Stack)
    const stackH = hM * 0.20;
    const stackR = Math.min(wM, dM) * 0.38;
    const stackGeo = _geo(`ct_stack_${stackR.toFixed(2)}`, () => new THREE.CylinderGeometry(stackR * 0.92, stackR, stackH, 24, 1, true));
    const stackMat = _mat('ct_stackmat', () => new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
    const stack = new THREE.Mesh(stackGeo, stackMat);
    stack.position.y = casing.position.y + casingH / 2 + stackH / 2;
    group.add(stack);

    // 5. 頂部旋轉軸流風機（放入 fans 清單，隨 Three.js 動畫幀自轉）
    const fans = _buildRooftopFans(group, stackR * 2, stackR * 2, 1, 1, stack.position.y - stackH * 0.15);

    // 6. 進出水管接口法蘭 (Inlet/Outlet Flanged Pipes)
    const pipeGeo = _geo('ct_pipe', () => new THREE.CylinderGeometry(0.1, 0.1, 0.35, 12));
    const flangeGeo = _geo('ct_flange', () => new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12));
    const pipeMat = _mat('ct_pipemat', () => new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.7, roughness: 0.3 }));

    // 冷水出水管 (下部)
    const outPipe = new THREE.Mesh(pipeGeo, pipeMat);
    outPipe.rotation.z = Math.PI / 2;
    outPipe.position.set(-wM / 2 - 0.12, basin.position.y, 0);
    const outFlange = new THREE.Mesh(flangeGeo, pipeMat);
    outFlange.rotation.z = Math.PI / 2;
    outFlange.position.set(-wM / 2 - 0.28, basin.position.y, 0);
    group.add(outPipe); group.add(outFlange);

    // 熱水進水管 (上部)
    const inPipe = new THREE.Mesh(pipeGeo, _mat('ct_hotpipemat', () => new THREE.MeshStandardMaterial({ color: 0x0369a1, metalness: 0.7, roughness: 0.3 })));
    inPipe.rotation.z = Math.PI / 2;
    inPipe.position.set(wM / 2 + 0.12, casing.position.y + casingH * 0.25, 0);
    const inFlange = new THREE.Mesh(flangeGeo, pipeMat);
    inFlange.rotation.z = Math.PI / 2;
    inFlange.position.set(wM / 2 + 0.28, casing.position.y + casingH * 0.25, 0);
    group.add(inPipe); group.add(inFlange);

    return { fans, clickMesh: basin };
  }

  // ══════════════════════════════════════════════════
  //  Pump Station：共用槽鋼底座 + 雙聯臥式離心泵（馬達散熱片 + 聯軸器 + 蝸殼泵體 + 壓力錶）
  // ══════════════════════════════════════════════════
  // 泵站（V1.3 重做）：依台數把泵沿長邊排滿佔位尺寸（原本不論台數只畫 1 台小泵，
  // 而且會在繪製時偷改物件的 pumps/w/d）。每台：基座＋馬達＋聯軸器＋蝸殼＋
  // 吸入短管（正面 -z 的吸入總管）＋吐出立管（接頂部吐出總管）＋逆止閥。
  function buildPumpStation(group, obj, wM, dM, hM) {
    const n = Math.max(1, Math.min(6, Math.round(obj.pumps || 1)));
    const alongX = wM >= dM;
    const L = alongX ? wM : dM, D = alongX ? dM : wM; // L：排列方向，D：泵軸方向
    const g = new THREE.Group();
    if (!alongX) g.rotation.y = Math.PI / 2;
    group.add(g);

    const base = -hM / 2;
    const darkMat = _mat('pump_skid2', () => new THREE.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.7, metalness: 0.6 }));
    const bodyMat = _mat('pump_body2', () => new THREE.MeshStandardMaterial({ color: 0x2f5f7a, roughness: 0.45, metalness: 0.55 }));
    const motorMat = _mat('pump_motor2', () => new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.5, metalness: 0.5 }));
    const pipeMat = _mat('pump_pipe2', () => new THREE.MeshStandardMaterial({ color: 0x3d7ea6, roughness: 0.4, metalness: 0.6 }));
    const m = M();

    const skidH = 0.12;
    const skid = new THREE.Mesh(new THREE.BoxGeometry(L, skidH, D), darkMat);
    skid.position.y = base + skidH / 2;
    skid.castShadow = true; skid.receiveShadow = true;
    skid.userData = { objId: obj.id };
    g.add(skid);

    const cw = L / n;
    const r = Math.max(0.06, Math.min(cw * 0.26, D * 0.13, 0.3));   // 馬達半徑
    const motorL = Math.max(0.2, D * 0.34);
    const axisY = base + skidH + 0.08 + r * 1.25;
    const motorZ = D * 0.16;
    const cplL = Math.max(0.06, r * 0.5);
    const volR = r * 1.3, volT = r * 0.9;
    const volZ = motorZ - motorL / 2 - cplL - volT / 2;
    const pr = Math.max(0.03, r * 0.42);                               // 支管半徑
    const hr = Math.max(0.05, Math.min(0.16, r * 0.62));               // 總管半徑
    const suctionZ = -D / 2 + hr + 0.04;
    const dischY = base + Math.max(hM * 0.82, axisY - base + volR + 0.4);

    const cyl = (rad, len, mat, axis) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 16), mat);
      if (axis === 'x') c.rotation.z = Math.PI / 2;
      if (axis === 'z') c.rotation.x = Math.PI / 2;
      c.castShadow = true;
      return c;
    };

    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * cw;
      const ped = new THREE.Mesh(new THREE.BoxGeometry(Math.min(cw * 0.8, r * 3), 0.08, D * 0.7), darkMat);
      ped.position.set(x, base + skidH + 0.04, (motorZ + volZ) / 2);
      g.add(ped);
      const motor = cyl(r, motorL, motorMat, 'z'); motor.position.set(x, axisY, motorZ); g.add(motor);
      const fanCover = cyl(r * 1.02, 0.05, darkMat, 'z'); fanCover.position.set(x, axisY, motorZ + motorL / 2 + 0.025); g.add(fanCover);
      const tbox = new THREE.Mesh(new THREE.BoxGeometry(r * 0.8, r * 0.5, r * 0.8), m.chrome);
      tbox.position.set(x, axisY + r + r * 0.2, motorZ); g.add(tbox);
      const cpl = cyl(r * 0.7, cplL, m.chrome, 'z'); cpl.position.set(x, axisY, motorZ - motorL / 2 - cplL / 2); g.add(cpl);
      const vol = cyl(volR, volT, bodyMat, 'z'); vol.position.set(x, axisY, volZ); g.add(vol);
      // 吸入：蝸殼正面 → 吸入總管
      const sLen = Math.max(0.05, (volZ - volT / 2) - suctionZ);
      const suc = cyl(pr, sLen, pipeMat, 'z'); suc.position.set(x, axisY, suctionZ + sLen / 2); g.add(suc);
      // 吐出：蝸殼頂 → 吐出總管
      const dLen = Math.max(0.05, dischY - (axisY + volR));
      const dis = cyl(pr, dLen, pipeMat, 'y'); dis.position.set(x, axisY + volR + dLen / 2, volZ); g.add(dis);
      const valve = new THREE.Mesh(new THREE.BoxGeometry(pr * 3, pr * 2.2, pr * 3), darkMat);
      valve.position.set(x, axisY + volR + dLen * 0.45, volZ); g.add(valve);
    }
    const sh = cyl(hr, L * 0.96, pipeMat, 'x'); sh.position.set(0, axisY, suctionZ); g.add(sh);
    const dh = cyl(hr, L * 0.96, pipeMat, 'x'); dh.position.set(0, dischY, volZ); g.add(dh);
    // 吐出總管支架
    [-L * 0.44, L * 0.44].forEach(x => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, dischY - base - skidH, 0.05), darkMat);
      post.position.set(x, (dischY + base + skidH) / 2, volZ); g.add(post);
    });

    return { clickMesh: skid };
  }

  // 液冷歧管（V1.3）：供（藍）回（紅）兩支水平集管＋分歧短管與快接頭
  function buildRowManifold(group, obj, wM, dM, hM) {
    const r = Math.max(0.02, (obj.diamMm || 100) / 2000);
    const mS = M().hoseBlue, mR = M().hoseRed;
    const mk = (mat, z) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wM, 16), mat);
      p.rotation.z = Math.PI / 2; p.position.set(0, 0, z); p.castShadow = true; group.add(p); return p;
    };
    const s = mk(mS, -dM / 4); s.userData = { objId: obj.id };
    mk(mR, dM / 4);
    const n = Math.max(1, Math.min(40, Math.round(obj.ports || 8)));
    const rr = r * 0.4;
    for (let i = 0; i < n; i++) {
      const x = -wM / 2 + wM * (i + 0.5) / n;
      [[-dM / 4, -dM / 2, mS], [dM / 4, dM / 2, mR]].forEach(([z0, z1, mat]) => {
        const len = Math.abs(z1 - z0);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, len, 8), mat);
        b.rotation.x = Math.PI / 2; b.position.set(x, 0, (z0 + z1) / 2); group.add(b);
        const q = new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.6, rr * 1.6, 0.04, 8), M().chrome);
        q.rotation.x = Math.PI / 2; q.position.set(x, 0, z1); group.add(q);
      });
    }
    return { clickMesh: s };
  }

  // 液對氣 CDU（V1.3）：櫃體＋正面（-z）風扇格柵＋頂部供回水短管
  function buildL2aCdu(group, obj, wM, dM, hM) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM),
      _mat('l2a_body', () => new THREE.MeshStandardMaterial({ color: 0x3e4047, roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true; body.userData = { objId: obj.id };
    group.add(body);
    const n = Math.max(2, Math.round(hM / Math.max(0.3, wM)));
    const fr = Math.min(wM * 0.38, hM / n * 0.4);
    for (let i = 0; i < n; i++) {
      const y = -hM / 2 + hM * (i + 0.5) / n;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(fr, 0.012, 6, 24), M().chrome);
      ring.position.set(0, y, -dM / 2 - 0.01); group.add(ring);
      const hub = new THREE.Mesh(new THREE.CircleGeometry(fr * 0.95, 20), M().louver);
      hub.position.set(0, y, -dM / 2 - 0.005); hub.rotation.y = Math.PI; group.add(hub);
    }
    [[-wM * 0.25, M().hoseBlue], [wM * 0.25, M().hoseRed]].forEach(([x, mat]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 10), mat);
      p.position.set(x, hM / 2 + 0.075, dM * 0.3); group.add(p);
    });
    return { clickMesh: body };
  }

  // 閥件（V1.3）：閥體＋手輪／致動器／流量計表頭，沿 x 軸接管
  function buildValve(group, obj, wM, dM, hM) {
    const r = Math.max(0.02, (obj.diamMm || 100) / 2000);
    const mat = _mat('valve_body', () => new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.45, metalness: 0.7 }));
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, wM * 0.55, 14), mat);
    body.rotation.z = Math.PI / 2; body.castShadow = true; body.userData = { objId: obj.id };
    group.add(body);
    [-1, 1].forEach(sgn => {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.8, r * 1.8, 0.03, 14), mat);
      fl.rotation.z = Math.PI / 2; fl.position.x = sgn * wM * 0.29; group.add(fl);
    });
    const t = obj.valveType || 'isolation';
    if (t === 'isolation' || t === 'check') {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, r * 2.2, 8), M().chrome);
      stem.position.y = r * 1.35 + r * 1.1; group.add(stem);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.012, 6, 18), _mat('valve_wheel', () => new THREE.MeshStandardMaterial({ color: 0x9e2b22, roughness: 0.5 })));
      wheel.rotation.x = Math.PI / 2; wheel.position.y = r * 3.6; group.add(wheel);
    } else if (t === 'control') {
      const act = new THREE.Mesh(new THREE.BoxGeometry(r * 2.4, r * 2, r * 2.4), _mat('valve_act', () => new THREE.MeshStandardMaterial({ color: 0x3994bc, roughness: 0.5 })));
      act.position.y = r * 1.35 + r * 2; group.add(act);
    } else if (t === 'flowmeter') {
      const head = new THREE.Mesh(new THREE.BoxGeometry(r * 2, r * 1.6, r * 1.4), _mat('valve_fm', () => new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.5 })));
      head.position.y = r * 1.35 + r; group.add(head);
    } else if (t === 'strainer') {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, r * 3, 12), mat);
      leg.rotation.z = Math.PI / 4; leg.position.set(r * 0.6, -r * 1.4, 0); group.add(leg);
    }
    return { clickMesh: body };
  }

  // 消防鋼瓶櫃（V1.3 新增）：灰色櫃體＋正面（-z）紅色門板＋觀察窗內鋼瓶
  function buildFireCab(group, obj, wM, dM, hM) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, dM),
      _mat('fc_body', () => new THREE.MeshStandardMaterial({ color: 0x4a4c4f, roughness: 0.6, metalness: 0.4 })));
    body.castShadow = true; body.userData = { objId: obj.id };
    group.add(body);
    const door = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.92, hM * 0.92, 0.012),
      _mat('fc_door', () => new THREE.MeshStandardMaterial({ color: 0x9e2b22, roughness: 0.5, metalness: 0.3 })));
    door.position.set(0, 0, -dM / 2 - 0.006);
    group.add(door);
    const win = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.6, hM * 0.35, 0.004), M().glass);
    win.position.set(0, hM * 0.12, -dM / 2 - 0.014);
    group.add(win);
    const n = Math.max(1, Math.min(4, Math.round(wM / 0.3)));
    const cylMat = _mat('fc_cyl', () => new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.4, metalness: 0.5 }));
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(0.12, wM / n * 0.35), Math.min(0.12, wM / n * 0.35), hM * 0.8, 14), cylMat);
      c.position.set(-wM / 2 + wM * (i + 0.5) / n, -hM * 0.05, 0);
      group.add(c);
    }
    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  Plate HEX：前後厚壓緊板 + 上下導桿 + 兩側螺桿 + 4 個標準進出法蘭口
  // ══════════════════════════════════════════════════
  function buildPlateHex(group, obj, wM, dM, hM) {
    // 1. 前固定壓緊板 (Fixed Head Plate)
    const plateT = 0.07;
    const plateGeo = _geo(`hex_plate_${wM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.85, hM * 0.85, plateT));
    const frameMat = _mat('hex_framemat', () => new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.4, metalness: 0.6 }));
    const fixedPlate = new THREE.Mesh(plateGeo, frameMat);
    fixedPlate.position.set(0, 0, -dM / 2 + plateT / 2 + 0.05);
    fixedPlate.castShadow = true;
    fixedPlate.userData = { objId: obj.id };
    group.add(fixedPlate);

    // 2. 後活動壓緊板 (Movable Follower Plate)
    const movPlate = new THREE.Mesh(plateGeo, frameMat);
    movPlate.position.set(0, 0, dM / 2 - plateT / 2 - 0.05);
    movPlate.castShadow = true;
    group.add(movPlate);

    // 3. 中間波紋板片組 (Corrugated Heat Transfer Plate Pack)
    const packD = dM - plateT * 2 - 0.12;
    const packGeo = _geo(`hex_pack_${wM.toFixed(2)}_${packD.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.78, hM * 0.78, packD));
    const packMat = _mat('hex_packmat', () => new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 }));
    const pack = new THREE.Mesh(packGeo, packMat);
    pack.position.set(0, 0, 0);
    pack.castShadow = true;
    group.add(pack);

    // 4. 上導桿與下導桿 (Top & Bottom Guide Bars)
    const barGeo = _geo(`hex_bar_${dM.toFixed(2)}`, () => new THREE.BoxGeometry(0.06, 0.06, dM));
    const barMat = _mat('hex_barmat', () => new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.3 }));
    const topBar = new THREE.Mesh(barGeo, barMat);
    topBar.position.set(0, hM * 0.44, 0);
    const botBar = new THREE.Mesh(barGeo, barMat);
    botBar.position.set(0, -hM * 0.44, 0);
    group.add(topBar); group.add(botBar);

    // 5. 兩側夾緊螺桿 (Tie Rods with Hex Nuts)
    const rodGeo = _geo(`hex_rod_${dM.toFixed(2)}`, () => new THREE.CylinderGeometry(0.02, 0.02, dM + 0.08, 8));
    const rodMat = _mat('hex_rodmat', () => new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 }));
    [-1, 1].forEach(sideX => {
      [-0.25, 0, 0.25].forEach(offY => {
        const rod = new THREE.Mesh(rodGeo, rodMat);
        rod.rotation.x = Math.PI / 2;
        rod.position.set(sideX * (wM * 0.42), hM * offY, 0);
        group.add(rod);
      });
    });

    // 6. 前端 4 個進出水接管法蘭 (4 Nozzles)
    const nozR = Math.min(0.12, wM * 0.12);
    const nozGeo = _geo(`hex_noz_${nozR.toFixed(2)}`, () => new THREE.CylinderGeometry(nozR, nozR, 0.22, 16));
    const flangeR = nozR * 1.5;
    const flangeGeo = _geo(`hex_flg_${flangeR.toFixed(2)}`, () => new THREE.CylinderGeometry(flangeR, flangeR, 0.03, 16));
    const fwsMat = _mat('hex_fwsmat', () => new THREE.MeshStandardMaterial({ color: 0x059669, metalness: 0.6, roughness: 0.4 }));
    const chwMat = _mat('hex_chwmat', () => new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.6, roughness: 0.4 }));

    const nozPositions = [
      { x: -wM * 0.25, y: hM * 0.25, mat: fwsMat },
      { x: -wM * 0.25, y: -hM * 0.25, mat: fwsMat },
      { x: wM * 0.25, y: hM * 0.25, mat: chwMat },
      { x: wM * 0.25, y: -hM * 0.25, mat: chwMat }
    ];
    nozPositions.forEach(p => {
      const noz = new THREE.Mesh(nozGeo, p.mat);
      noz.rotation.x = Math.PI / 2;
      noz.position.set(p.x, p.y, -dM / 2 - 0.06);
      const flg = new THREE.Mesh(flangeGeo, p.mat);
      flg.rotation.x = Math.PI / 2;
      flg.position.set(p.x, p.y, -dM / 2 - 0.16);
      group.add(noz); group.add(flg);
    });

    return { clickMesh: fixedPlate };
  }

  // ══════════════════════════════════════════════════
  //  Buffer Tank：立式圓柱保溫槽體 + 頂部封頭 + 支撐裙座 + 側面液位計 + 接口法蘭
  // ══════════════════════════════════════════════════
  function buildBufferTank(group, obj, wM, dM, hM) {
    const m = M();
    const radiusM = Math.min(wM, dM) / 2;
    const bodyH = hM * 0.76;

    // 1. 立式立體保溫罐體 (Insulated Cylindrical Body)
    const bodyGeo = _geo(`tank_body_${radiusM.toFixed(2)}_${bodyH.toFixed(2)}`, () => new THREE.CylinderGeometry(radiusM, radiusM, bodyH, 24));
    const bodyMat = _mat('tank_bodymat', () => new THREE.MeshStandardMaterial({ color: 0x083344, roughness: 0.4, metalness: 0.65 }));
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = -hM / 2 + hM * 0.12 + bodyH / 2;
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);

    // 2. 頂部蝶形封頭 (Dished Top Head)
    const headH = hM * 0.12;
    const headGeo = _geo(`tank_head_${radiusM.toFixed(2)}`, () => new THREE.SphereGeometry(radiusM, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const head = new THREE.Mesh(headGeo, bodyMat);
    head.scale.set(1, headH / radiusM, 1);
    head.position.y = body.position.y + bodyH / 2;
    head.castShadow = true;
    group.add(head);

    // 3. 底部金屬支撐裙座 (Support Skirt)
    const skirtH = hM * 0.12;
    const skirtGeo = _geo(`tank_skirt_${radiusM.toFixed(2)}`, () => new THREE.CylinderGeometry(radiusM * 0.95, radiusM * 0.98, skirtH, 20, 1, true));
    const skirtMat = _mat('tank_skirtmat', () => new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.4, side: THREE.DoubleSide }));
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.y = -hM / 2 + skirtH / 2;
    group.add(skirt);

    // 4. 側面透明液位計 (Sight Level Gauge)
    const gaugeH = bodyH * 0.65;
    const gaugeGeo = _geo(`tank_lgauge_${gaugeH.toFixed(2)}`, () => new THREE.CylinderGeometry(0.02, 0.02, gaugeH, 8));
    const gaugeMat = _mat('tank_lgaugemat', () => new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, transparent: true, opacity: 0.85 }));
    const gauge = new THREE.Mesh(gaugeGeo, gaugeMat);
    gauge.position.set(radiusM + 0.04, body.position.y, 0);
    group.add(gauge);

    // 5. 冷水進出水法蘭管嘴 (Top & Bottom Nozzles)
    const nozR = Math.min(0.12, radiusM * 0.2);
    const nozGeo = _geo(`tank_noz_${nozR.toFixed(2)}`, () => new THREE.CylinderGeometry(nozR, nozR, 0.24, 12));
    const pipeMat = _mat('tank_pipemat', () => new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.7, roughness: 0.3 }));

    // 下部出水嘴
    const botNoz = new THREE.Mesh(nozGeo, pipeMat);
    botNoz.rotation.z = Math.PI / 2;
    botNoz.position.set(radiusM + 0.1, body.position.y - bodyH * 0.35, 0);
    group.add(botNoz);

    // 上部回水嘴
    const topNoz = new THREE.Mesh(nozGeo, pipeMat);
    topNoz.rotation.z = Math.PI / 2;
    topNoz.position.set(-radiusM - 0.1, body.position.y + bodyH * 0.35, 0);
    group.add(topNoz);

    // 6. 頂部人孔蓋 (Manhole Cover)
    const manholeGeo = _geo('tank_manhole', () => new THREE.CylinderGeometry(0.22, 0.22, 0.05, 16));
    const manhole = new THREE.Mesh(manholeGeo, m.chrome);
    manhole.position.set(0, head.position.y + headH * 0.85, 0);
    group.add(manhole);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  Transformer（散熱鰭片，辨識度優先）
  // ══════════════════════════════════════════════════
  function buildTransformer(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM * 0.6, hM, dM * 0.6);
    const body = new THREE.Mesh(bodyGeo, _mat('tx_body', () => new THREE.MeshStandardMaterial({ color: 0x34373a, roughness: 0.5, metalness: 0.5 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('tx_edge', () => new THREE.LineBasicMaterial({ color: 0xce9178, transparent: true, opacity: 0.6 }))));

    const finMat = _mat('tx_fin', () => new THREE.MeshStandardMaterial({ color: 0x4c5054, roughness: 0.4, metalness: 0.6 }));
    const finGeo = _geo(`tx_fingeo_${hM.toFixed(2)}_${dM.toFixed(2)}`, () => new THREE.BoxGeometry(0.02, hM * 0.7, dM * 0.55));
    const finCount = Math.max(3, Math.round(wM / 0.15));
    for (let i = 0; i < finCount; i++) {
      const x = -wM / 2 + (i + 0.5) * (wM / finCount);
      if (Math.abs(x) < wM * 0.3) continue; // 中間留給本體，鰭片裝在兩側
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.position.set(x, 0, 0);
      group.add(fin);
    }

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  UPS（面板分割線 + 狀態燈條 EmissiveMaterial）
  // ══════════════════════════════════════════════════
  function buildUps(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('ups_body', () => new THREE.MeshStandardMaterial({ color: 0x1c1100, map: _powderCoat(0x1c1100), roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('ups_edge', () => new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.6 }))));

    const lineMat = _mat('panel_split', () => new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 }));
    const rows = 3;
    for (let i = 1; i < rows; i++) {
      const y = -hM / 2 + (hM / rows) * i;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-wM / 2 + 0.02, y, dM / 2 + 0.001),
        new THREE.Vector3(wM / 2 - 0.02, y, dM / 2 + 0.001),
      ]);
      group.add(new THREE.Line(geo, lineMat));
    }

    const ledBar = new THREE.Mesh(
      _geo(`ups_led_${wM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.5, hM * 0.04, 0.01)),
      _mat('ups_ledmat', () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfbbf24, emissiveIntensity: 1.2 })));
    ledBar.position.set(0, hM * 0.32, dM / 2 + 0.006);
    group.add(ledBar);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  電池櫃（層架 + 狀態燈條）
  // ══════════════════════════════════════════════════
  function buildBattery(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('bat_body', () => new THREE.MeshStandardMaterial({ color: 0x022c22, map: _powderCoat(0x022c22), roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('bat_edge', () => new THREE.LineBasicMaterial({ color: 0x059669, transparent: true, opacity: 0.6 }))));

    const shelfGeo = _geo(`bat_shelf_${wM.toFixed(2)}_${dM.toFixed(2)}`, () => new THREE.BoxGeometry(wM - 0.04, 0.015, dM - 0.04));
    const shelfMat = _mat('bat_shelfmat', () => new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.6, metalness: 0.3 }));
    const shelves = 4;
    for (let i = 1; i < shelves; i++) {
      const y = -hM / 2 + (hM / shelves) * i;
      const shelf = new THREE.Mesh(shelfGeo, shelfMat);
      shelf.position.set(0, y, 0);
      group.add(shelf);
    }

    const led = new THREE.Mesh(
      _geo(`bat_led_${wM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.3, hM * 0.03, 0.01)),
      _mat('bat_ledmat', () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x34d399, emissiveIntensity: 1.2 })));
    led.position.set(0, hM * 0.4, dM / 2 + 0.006);
    group.add(led);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  PDU（狀態燈條）
  // ══════════════════════════════════════════════════
  function buildPdu(group, obj, wM, dM, hM) {
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const body = new THREE.Mesh(bodyGeo, _mat('pdu_body', () => new THREE.MeshStandardMaterial({ color: 0x1a0800, roughness: 0.5, metalness: 0.4 })));
    body.castShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo),
      _mat('pdu_edge', () => new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.6 }))));

    const led = new THREE.Mesh(
      _geo(`pdu_led_${wM.toFixed(2)}_${hM.toFixed(2)}`, () => new THREE.BoxGeometry(wM * 0.4, hM * 0.04, 0.01)),
      _mat('pdu_ledmat', () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xea580c, emissiveIntensity: 1.2 })));
    led.position.set(0, hM * 0.3, dM / 2 + 0.006);
    group.add(led);

    return { clickMesh: body };
  }

  // ══════════════════════════════════════════════════
  //  In-Row Cooling（列間空調）
  //  主體機箱 + 前面板水平百葉片 + 頂部出風格柵 + 進出水管 + 狀態LED + 觸控螢幕
  // ══════════════════════════════════════════════════
  function buildInrow(group, obj, wM, dM, hM) {
    const m = M();

    // ── 主機箱（深藍金屬殼） ──
    const bodyGeo = new THREE.BoxGeometry(wM, hM, dM);
    const bodyMat = _mat('irc_body', () => new THREE.MeshStandardMaterial({
      color: 0x0b1f2f, roughness: 0.4, metalness: 0.55,
    }));
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData = { objId: obj.id };
    group.add(body);

    // 外框線
    group.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      _mat('irc_edge', () => new THREE.LineBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.5 }))
    ));

    // ── 前面板：百葉窗層（水平薄片，回風進氣側） ──
    const louverCount = Math.max(6, Math.round(hM / 0.04));
    const louverH = (hM * 0.88) / louverCount;
    const louverGeo = _geo(`irc_louver_${louverH.toFixed(3)}_${wM.toFixed(2)}`,
      () => new THREE.BoxGeometry(wM * 0.92, louverH * 0.55, 0.007)
    );
    const louverMat = _mat('irc_louver', () => new THREE.MeshStandardMaterial({
      color: 0x122535, roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide,
    }));
    for (let i = 0; i < louverCount; i++) {
      const lv = new THREE.Mesh(louverGeo, louverMat);
      lv.rotation.x = Math.PI * 0.12;
      lv.position.set(0, -hM * 0.44 + louverH * (i + 0.5), -dM / 2 - 0.002);
      group.add(lv);
    }

    // ── 頂部出風口：細長氣流格柵 ──
    const topSlotW = wM * 0.9;
    const slotCount = Math.max(3, Math.round(topSlotW / 0.04));
    const slotW = (topSlotW / slotCount) * 0.55;
    const slotD = dM * 0.7;
    const slotGeo = _geo(`irc_slot_${slotW.toFixed(3)}`,
      () => new THREE.BoxGeometry(slotW, 0.01, slotD)
    );
    const slotMat = _mat('irc_slot', () => new THREE.MeshStandardMaterial({
      color: 0x0c3a55, roughness: 0.5, metalness: 0.5,
    }));
    for (let i = 0; i < slotCount; i++) {
      const sl = new THREE.Mesh(slotGeo, slotMat);
      sl.position.set(-topSlotW / 2 + (i + 0.5) * (topSlotW / slotCount), hM / 2 + 0.005, 0);
      group.add(sl);
    }
    // 頂部邊框
    const topFrameGeo = new THREE.BoxGeometry(wM, 0.022, dM);
    const topFrame = new THREE.Mesh(topFrameGeo, _mat('irc_topframe', () => new THREE.MeshStandardMaterial({
      color: 0x0e2a40, roughness: 0.45, metalness: 0.65,
    })));
    topFrame.position.set(0, hM / 2 + 0.011, 0);
    group.add(topFrame);

    // 頂部出風光暈（天藍色微光，示意冷氣出風）
    const haloGeo = _geo('irc_halo', () => new THREE.PlaneGeometry(1, 1));
    const haloMat = _mat('irc_halo', () => new THREE.MeshBasicMaterial({
      color: 0x0ea5e9, transparent: true, opacity: 0.07, side: THREE.DoubleSide,
    }));
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.scale.set(wM * 0.88, dM * 0.7, 1);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0, hM / 2 + 0.04, 0);
    group.add(halo);

    // ── 左側面板：進出水管 ──
    const pipeH = hM * 0.82;
    const pipeGeo = _geo(`irc_pipe_${pipeH.toFixed(2)}`,
      () => new THREE.CylinderGeometry(0.016, 0.016, pipeH, 8)
    );
    const supplyPipe = new THREE.Mesh(pipeGeo, m.hoseBlue);
    supplyPipe.position.set(-wM / 2 - 0.025, 0, -dM * 0.22);
    group.add(supplyPipe);
    const returnPipe = new THREE.Mesh(pipeGeo, m.hoseRed);
    returnPipe.position.set(-wM / 2 - 0.025, 0, dM * 0.22);
    group.add(returnPipe);

    // 管頂彎頭
    const elbowGeo = _geo('irc_elbow', () => new THREE.TorusGeometry(0.022, 0.016, 6, 10, Math.PI / 2));
    [-dM * 0.22, dM * 0.22].forEach((z, i) => {
      const el = new THREE.Mesh(elbowGeo, i === 0 ? m.hoseBlue : m.hoseRed);
      el.rotation.z = Math.PI;
      el.position.set(-wM / 2 - 0.025, pipeH / 2 + 0.022, z);
      group.add(el);
    });

    // ── 前面板：觸控顯示螢幕（上部） ──
    const panelW = wM * 0.72, panelH = Math.min(0.12, hM * 0.09);
    const panelGeo = _geo(`irc_panel_${panelW.toFixed(2)}`,
      () => new THREE.BoxGeometry(panelW, panelH, 0.005)
    );
    const panel = new THREE.Mesh(panelGeo, _mat('irc_panel', () => new THREE.MeshStandardMaterial({
      color: 0x071520, roughness: 0.25, metalness: 0.65,
    })));
    panel.position.set(0, hM / 2 - panelH * 0.7, -dM / 2 - 0.007);
    group.add(panel);

    // 螢幕發光面
    const screenGeo = _geo(`irc_screen_${panelW.toFixed(2)}`,
      () => new THREE.PlaneGeometry(panelW * 0.84, panelH * 0.62)
    );
    const screen = new THREE.Mesh(screenGeo, _mat('irc_screen', () => new THREE.MeshBasicMaterial({ color: 0x0a3a5c })));
    screen.position.set(0, hM / 2 - panelH * 0.7, -dM / 2 - 0.012);
    group.add(screen);

    // ── 前面板左緣：狀態 LED 密條 ──
    const ledH = hM * 0.82;
    const ledGeo = _geo(`irc_led_${ledH.toFixed(2)}`,
      () => new THREE.BoxGeometry(0.007, ledH, 0.005)
    );
    const ledStrip = new THREE.Mesh(ledGeo, m.ledCyan);
    ledStrip.position.set(-wM / 2 + 0.008, -hM / 2 + ledH / 2 + hM * 0.04, -dM / 2 - 0.008);
    group.add(ledStrip);

    // 右緣小 LED（運行指示燈，綠色）
    const ledDotGeo = _geo('irc_leddot', () => new THREE.SphereGeometry(0.007, 6, 6));
    const ledDot = new THREE.Mesh(ledDotGeo, m.ledGreen);
    ledDot.position.set(wM / 2 - 0.018, hM / 2 - panelH * 1.5, -dM / 2 - 0.012);
    group.add(ledDot);

    return { clickMesh: body };
  }

  function disposeAll() {
    Object.values(_mats).forEach(m => m && m.dispose && m.dispose());
    Object.values(_geos).forEach(g => g && g.dispose && g.dispose());
    Object.values(_texs).forEach(t => t && t.dispose && t.dispose());
    for (const k in _mats) delete _mats[k];
    for (const k in _geos) delete _geos[k];
    for (const k in _texs) delete _texs[k];
  }

  return {
    buildRack, buildCdu, buildContainer,
    buildFanwall, buildSidecar, buildGenset, buildChiller, buildDrycooler,
    buildCoolingTower, buildPumpStation, buildFireCab, buildRowManifold, buildL2aCdu, buildValve, buildPlateHex, buildBufferTank,
    buildTransformer, buildUps, buildBattery, buildPdu, buildInrow,
    disposeAll,
  };

})();
