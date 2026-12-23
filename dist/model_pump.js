/**
 * HVAC & Semiconductor 3D Digital Twin - Centrifugal Pump Model Generator
 * Extracted & refined from: C:\Users\user\OneDrive\桌面\HVAC-Pro\public\chiller-plant\app.js
 *
 * Generates an ultra-detailed End-Suction Centrifugal Pump (CHWP / CWP):
 * - Continuous centerline at Y = 0.40 with zero air gaps
 * - Heavy structural skid base with I-beam rails & anchor bolts (Y = 0.00..0.16)
 * - Ribbed TEFC motor with solid mounting feet bolted to rails & flush fan shroud
 * - Continuous steel shaft, OSHA yellow coupling guard & bearing frame pedestal
 * - Volute casing with flush cover plates, face-aligned bolts & support foot
 * - Flush axial suction assembly with elastomeric flex joint & bolted ANSI flange (Z = 0.67)
 * - Flush vertical discharge assembly with flex joint, check/butterfly valve & ANSI flange (Y = 0.96)
 * - Dual analog dial pressure gauges mounted directly onto suction & discharge spools
 * - Exposes exact local connection coordinates via group.userData.ports
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['three'], factory);
    } else if (typeof exports === 'object') {
        module.exports = factory(require('three'));
    } else {
        root.createCentrifugalPump = factory(root.THREE);
    }
}(typeof self !== 'undefined' ? self : this, function (THREE) {
    'use strict';

    if (!THREE) {
        throw new Error('Three.js is required for createCentrifugalPump');
    }

    /**
     * Helper to build an ANSI bolted flange with InstancedMesh bolts
     */
    let sharedUnitBoltGeo = null;
    function createBoltFlange(radius, thickness, flangeMat, boltMat, axis = 'z') {
        if (!sharedUnitBoltGeo) {
            sharedUnitBoltGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
        }
        const fg = new THREE.Group();
        const disk = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 16), flangeMat);
        if (axis === 'z') disk.rotation.x = Math.PI / 2;
        else if (axis === 'x') disk.rotation.z = Math.PI / 2;
        fg.add(disk);

        const bolts = 8;
        const boltMesh = new THREE.InstancedMesh(sharedUnitBoltGeo, boltMat, bolts);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < bolts; i++) {
            const ang = (i / bolts) * Math.PI * 2;
            const br = radius * 0.78;
            dummy.scale.set(1, thickness + 0.014, 1);
            if (axis === 'z') {
                dummy.rotation.set(Math.PI / 2, 0, 0);
                dummy.position.set(Math.cos(ang) * br, Math.sin(ang) * br, 0);
            } else if (axis === 'x') {
                dummy.rotation.set(0, 0, Math.PI / 2);
                dummy.position.set(0, Math.cos(ang) * br, Math.sin(ang) * br);
            } else {
                dummy.rotation.set(0, 0, 0);
                dummy.position.set(Math.cos(ang) * br, 0, Math.sin(ang) * br);
            }
            dummy.updateMatrix();
            boltMesh.setMatrixAt(i, dummy.matrix);
        }
        boltMesh.instanceMatrix.needsUpdate = true;
        fg.add(boltMesh);
        return fg;
    }

    /**
     * Helper to create dynamic canvas analog dial pressure gauges with continuous stem
     */
    function createPressureGauge(tapX, tapY, tapZ, offsetX, offsetY, rotY, valRatio, metalMat) {
        const g = new THREE.Group();
        g.position.set(tapX, tapY, tapZ);

        // Continuous vertical + horizontal stem connecting tap point to dial body
        const vLen = Math.max(0.04, offsetY);
        const vStem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, vLen, 8), metalMat);
        vStem.position.set(0, vLen / 2, 0);
        g.add(vStem);

        if (Math.abs(offsetX) > 0.005) {
            const hStem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, Math.abs(offsetX), 8), metalMat);
            hStem.rotation.z = Math.PI / 2;
            hStem.position.set(offsetX / 2, vLen, 0);
            g.add(hStem);
        }

        const dialHolder = new THREE.Group();
        dialHolder.position.set(offsetX, vLen + 0.036, 0);
        dialHolder.rotation.y = rotY;

        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.036, 8), metalMat);
        neck.position.set(0, -0.02, 0);
        dialHolder.add(neck);

        const gc = document.createElement('canvas');
        gc.width = 64; gc.height = 64;
        const gCtx = gc.getContext('2d');
        gCtx.fillStyle = '#fff'; gCtx.fillRect(0, 0, 64, 64);
        gCtx.strokeStyle = '#0f172a'; gCtx.lineWidth = 3;
        gCtx.beginPath(); gCtx.arc(32, 32, 28, 0, Math.PI * 2); gCtx.stroke();

        for (let a = 0; a < 8; a++) {
            const angle = Math.PI * 0.75 + (a / 7) * Math.PI * 1.5;
            gCtx.beginPath();
            gCtx.moveTo(32 + Math.cos(angle) * 22, 32 + Math.sin(angle) * 22);
            gCtx.lineTo(32 + Math.cos(angle) * 26, 32 + Math.sin(angle) * 26);
            gCtx.stroke();
        }

        const needleAngle = Math.PI * 0.75 + valRatio * Math.PI * 1.5;
        gCtx.strokeStyle = '#ef4444'; gCtx.lineWidth = 3;
        gCtx.beginPath(); gCtx.moveTo(32, 32);
        gCtx.lineTo(32 + Math.cos(needleAngle) * 20, 32 + Math.sin(needleAngle) * 20);
        gCtx.stroke();

        const gCase = new THREE.Mesh(
            new THREE.CylinderGeometry(0.038, 0.038, 0.024, 16),
            new THREE.MeshStandardMaterial({ color: 0xcab08a, metalness: 0.65, roughness: 0.3 })
        );
        gCase.rotation.x = Math.PI / 2;
        dialHolder.add(gCase);

        const gFace = new THREE.Mesh(
            new THREE.CircleGeometry(0.035, 16),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc) })
        );
        gFace.position.set(0, 0, 0.013);
        dialHolder.add(gFace);

        g.add(dialHolder);
        return g;
    }

    /**
     * Creates an ultra-detailed 3D Centrifugal Pump.
     * @param {Object} options Configuration parameters
     * @returns {THREE.Group} Pump group
     */
    function createCentrifugalPump(options = {}) {
        const {
            x = 0,
            y = 0,
            z = 0,
            rotY = 0,
            name = 'CHWP-01',
            type = 'chwp',
            suctionPressureRatio = 0.35,
            dischargePressureRatio = 0.72
        } = options;

        const isCHWP = type.toLowerCase().includes('chw');
        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'Pump', name: name, pumpType: type };

        const axisY = 0.40;

        // Materials
        const alumMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 });
        const ironPump = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.78, roughness: 0.38 });
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.15, roughness: 0.88 });
        const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.08, roughness: 0.92 });
        const couplingMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.4, roughness: 0.3 });
        const valveRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.5, roughness: 0.35 });
        const motorBodyMat = new THREE.MeshStandardMaterial({
            color: isCHWP ? 0x1d4ed8 : 0x065f46,
            metalness: 0.6,
            roughness: 0.35
        });

        // 1. Skid Base & I-Beam Mounting Rails (Y = 0.00..0.16, Z = -0.78..+0.78)
        const skid = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.11, 1.56), baseMat);
        skid.position.set(0, 0.055, 0);
        skid.castShadow = skid.receiveShadow = true;
        group.add(skid);

        [-0.22, 0.22].forEach(bx => {
            const web = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.035, 1.50), alumMat);
            web.position.set(bx, 0.1275, 0);
            group.add(web);

            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 1.50), alumMat);
            rail.position.set(bx, 0.1525, 0);
            group.add(rail);
        });

        [[-0.26, -0.64], [-0.26, 0.64], [0.26, -0.64], [0.26, 0.64]].forEach(([fx, fz]) => {
            const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.04, 12), alumMat);
            pad.position.set(fx, 0.13, fz);
            group.add(pad);

            const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8), alumMat);
            bolt.position.set(fx, 0.16, fz);
            group.add(bolt);
        });

        // 2. Electric Motor Barrel (Z = -0.75..-0.25) with solid mounting feet & flush shroud
        const motorBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.50, 20), motorBodyMat);
        motorBarrel.rotation.x = Math.PI / 2;
        motorBarrel.position.set(0, axisY, -0.50);
        motorBarrel.castShadow = true;
        group.add(motorBarrel);

        // Motor cooling fins (10 fins -> 1 InstancedMesh)
        const finInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 18), motorBodyMat, 10);
        const pDummy = new THREE.Object3D();
        for (let r = 0; r < 10; r++) {
            pDummy.position.set(0, axisY, -0.28 - r * 0.048);
            pDummy.rotation.set(Math.PI / 2, 0, 0);
            pDummy.updateMatrix();
            finInst.setMatrixAt(r, pDummy.matrix);
        }
        finInst.instanceMatrix.needsUpdate = true;
        group.add(finInst);

        // Solid motor mounting feet bolted down to I-beam rails (Y = 0.16..0.32)
        [-0.62, -0.38].forEach(fz => {
            [-0.17, 0.17].forEach(fx => {
                const footBlock = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.09), motorBodyMat);
                footBlock.position.set(fx, 0.24, fz);
                group.add(footBlock);

                const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.11), alumMat);
                footPad.position.set(fx, 0.172, fz);
                group.add(footPad);
            });
        });

        // Flush rear fan shroud (Z = -0.84..-0.72)
        const fanShroudEnd = new THREE.Mesh(
            new THREE.CylinderGeometry(0.162, 0.162, 0.12, 20),
            new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.5, roughness: 0.55 })
        );
        fanShroudEnd.rotation.x = Math.PI / 2;
        fanShroudEnd.position.set(0, axisY, -0.78);
        group.add(fanShroudEnd);

        const shroudCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.162, 0.03, 20), baseMat);
        shroudCap.rotation.x = Math.PI / 2;
        shroudCap.position.set(0, axisY, -0.855);
        group.add(shroudCap);

        // Terminal Junction Box on top of motor
        const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.16), alumMat);
        jBox.position.set(0, axisY + 0.17, -0.50);
        group.add(jBox);

        const jBoxLid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.17), ironPump);
        jBoxLid.position.set(0, axisY + 0.22, -0.50);
        group.add(jBoxLid);

        // VFD colored indicator band
        const indicator = new THREE.Mesh(
            new THREE.CylinderGeometry(0.154, 0.154, 0.032, 20),
            new THREE.MeshStandardMaterial({ color: isCHWP ? 0x3b82f6 : 0x22c55e, metalness: 0.3, roughness: 0.6 })
        );
        indicator.rotation.x = Math.PI / 2;
        indicator.position.set(0, axisY, -0.45);
        group.add(indicator);

        // 3. Continuous Shaft, OSHA Yellow Coupling Guard & Bearing Frame (Z = -0.25..+0.15)
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 12), alumMat);
        shaft.rotation.x = Math.PI / 2;
        shaft.position.set(0, axisY, -0.05);
        group.add(shaft);

        // OSHA safety yellow coupling guard (Z = -0.25..-0.09)
        const couplingGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 16), couplingMat);
        couplingGuard.rotation.x = Math.PI / 2;
        couplingGuard.position.set(0, axisY, -0.17);
        group.add(couplingGuard);

        // Bearing frame housing (Z = -0.09..+0.15)
        const bearingHsg = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.24, 18), ironPump);
        bearingHsg.rotation.x = Math.PI / 2;
        bearingHsg.position.set(0, axisY, 0.03);
        group.add(bearingHsg);

        // Bearing pedestal bolted down to skid (Y = 0.16..0.34)
        const bearingFoot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.14), ironPump);
        bearingFoot.position.set(0, 0.25, 0.03);
        const bearingFootPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.14), alumMat);
        bearingFootPlate.position.set(0, 0.172, 0.03);
        group.add(bearingFoot, bearingFootPlate);

        // 4. Pump Volute Casing (Z = +0.15..+0.39, center Z = 0.27, radius 0.23)
        const volute = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.22, 28), ironPump);
        volute.rotation.x = Math.PI / 2;
        volute.position.set(0, axisY, 0.27);
        volute.castShadow = true;
        group.add(volute);

        const frontPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.02, 28), ironPump);
        frontPlate.rotation.x = Math.PI / 2;
        frontPlate.position.set(0, axisY, 0.38);
        group.add(frontPlate);

        const backPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.02, 28), ironPump);
        backPlate.rotation.x = Math.PI / 2;
        backPlate.position.set(0, axisY, 0.16);
        group.add(backPlate);

        // Volute support foot bolted down to rails (Y = 0.16..0.24)
        const voluteFoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.18), ironPump);
        voluteFoot.position.set(0, 0.21, 0.27);
        const volutePlate = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.025, 0.18), alumMat);
        volutePlate.position.set(0, 0.172, 0.27);
        group.add(voluteFoot, volutePlate);

        // 8 Impeller casing bolts flush on front cover plate (1 InstancedMesh)
        const coverBolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6), alumMat, 8);
        for (let i = 0; i < 8; i++) {
            const angle = (i / 8) * Math.PI * 2;
            pDummy.position.set(Math.cos(angle) * 0.195, axisY + Math.sin(angle) * 0.195, 0.392);
            pDummy.rotation.set(Math.PI / 2, 0, 0);
            pDummy.updateMatrix();
            coverBolts.setMatrixAt(i, pDummy.matrix);
        }
        coverBolts.instanceMatrix.needsUpdate = true;
        group.add(coverBolts);

        // 5. Continuous Axial Suction Assembly (Z = 0.39..0.67 along Y = 0.40)
        const suctionNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.13, 16), ironPump);
        suctionNeck.rotation.x = Math.PI / 2;
        suctionNeck.position.set(0, axisY, 0.455);
        group.add(suctionNeck);

        const suctionMidFlange = createBoltFlange(0.125, 0.024, alumMat, ironPump, 'z');
        suctionMidFlange.position.set(0, axisY, 0.53);
        group.add(suctionMidFlange);

        const suctionFlex = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.09, 16), rubberMat);
        suctionFlex.rotation.x = Math.PI / 2;
        suctionFlex.position.set(0, axisY, 0.585);
        group.add(suctionFlex);

        const suctionEndFlange = createBoltFlange(0.135, 0.04, alumMat, ironPump, 'z');
        suctionEndFlange.position.set(0, axisY, 0.65);
        group.add(suctionEndFlange);

        // 6. Continuous Vertical Discharge Assembly (Y = 0.56..0.96 along Z = 0.27)
        const dischNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.14, 16), ironPump);
        dischNeck.position.set(0, 0.63, 0.27);
        group.add(dischNeck);

        const dischMidFlange = createBoltFlange(0.115, 0.024, alumMat, ironPump, 'y');
        dischMidFlange.position.set(0, 0.71, 0.27);
        group.add(dischMidFlange);

        const dischFlex = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.08, 16), rubberMat);
        dischFlex.position.set(0, 0.76, 0.27);
        group.add(dischFlex);

        // Isolation / check valve body & bright red handwheel
        const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 16), ironPump);
        valveBody.position.set(0, 0.86, 0.27);
        group.add(valveBody);

        const valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 8), alumMat);
        valveStem.rotation.z = Math.PI / 2;
        valveStem.position.set(0.11, 0.86, 0.27);
        const handwheel = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 8, 16), valveRedMat);
        handwheel.rotation.y = Math.PI / 2;
        handwheel.position.set(0.165, 0.86, 0.27);
        group.add(valveStem, handwheel);

        const dischEndFlange = createBoltFlange(0.13, 0.04, alumMat, ironPump, 'y');
        dischEndFlange.position.set(0, 0.94, 0.27);
        group.add(dischEndFlange);

        // 7. Analog Dial Pressure Gauges mounted directly onto Suction & Discharge spools
        group.add(createPressureGauge(-0.07, axisY + 0.03, 0.455, -0.06, 0.09, -Math.PI / 3, suctionPressureRatio, alumMat));
        group.add(createPressureGauge(0.065, 0.63, 0.27, 0.06, 0.08, Math.PI / 2, dischargePressureRatio, alumMat));

        // Expose exact local connection port coordinates (face centers of outer ANSI flanges)
        group.userData.ports = {
            suction:   new THREE.Vector3(0, axisY, 0.67),
            discharge: new THREE.Vector3(0, 0.96, 0.27)
        };

        return group;
    }

    return createCentrifugalPump;
}));
