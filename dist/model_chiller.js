/**
 * HVAC & Semiconductor 3D Digital Twin - Water-Cooled Chiller Model Generator
 * Extracted & refined from: C:\Users\user\OneDrive\桌面\HVAC-Pro\public\chiller-plant\app.js
 *
 * Generates an ultra-detailed Water-Cooled Centrifugal Chiller:
 * - Dual vessels: Evaporator (-Z, blue insulated) + Condenser (+Z, green insulated)
 * - Heavy structural I-beam skid base with cross beams & anchor bolts
 * - Water boxes with outward dished hemispherical heads & 12-bolt flange rings
 * - Evaporator CHW nozzles on -X end; Condenser CW nozzles on +X end
 * - Structural saddle pedestals supporting elevated compressor & TEFC motor barrel
 * - Continuous CurvePath suction riser & discharge expander piping loops
 * - Vertical oil separator on -Z rear; starter HMI cabinet & nameplate on +Z front
 * - Exposes exact local connection coordinates via group.userData.ports
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['three'], factory);
    } else if (typeof exports === 'object') {
        module.exports = factory(require('three'));
    } else {
        root.createWaterCooledChiller = factory(root.THREE);
    }
}(typeof self !== 'undefined' ? self : this, function (THREE) {
    'use strict';

    if (!THREE) {
        throw new Error('Three.js is required for createWaterCooledChiller');
    }

    /**
     * Helper to build an ANSI bolted flange facing along X or Y axis.
     */
    let chillerBoltGeo = null;
    function createPipeFlange(radius, thickness, mat, boltMat, axis = 'x') {
        if (!chillerBoltGeo) chillerBoltGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
        const fg = new THREE.Group();
        const disk = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 18), mat);
        if (axis === 'x') disk.rotation.z = Math.PI / 2;
        else if (axis === 'z') disk.rotation.x = Math.PI / 2;
        fg.add(disk);

        const boltCount = 8;
        const bolts = new THREE.InstancedMesh(chillerBoltGeo, boltMat, boltCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < boltCount; i++) {
            const ang = (i / boltCount) * Math.PI * 2;
            const br = radius * 0.78;
            dummy.scale.set(1, thickness + 0.02, 1);
            if (axis === 'x') {
                dummy.rotation.set(0, 0, Math.PI / 2);
                dummy.position.set(0, Math.cos(ang) * br, Math.sin(ang) * br);
            } else if (axis === 'z') {
                dummy.rotation.set(Math.PI / 2, 0, 0);
                dummy.position.set(Math.cos(ang) * br, Math.sin(ang) * br, 0);
            } else {
                dummy.rotation.set(0, 0, 0);
                dummy.position.set(Math.cos(ang) * br, 0, Math.sin(ang) * br);
            }
            dummy.updateMatrix();
            bolts.setMatrixAt(i, dummy.matrix);
        }
        bolts.instanceMatrix.needsUpdate = true;
        fg.add(bolts);
        return fg;
    }

    /**
     * Creates an ultra-detailed 3D Water-Cooled Centrifugal Chiller.
     * @param {Object} options Configuration parameters
     * @returns {THREE.Group} Chiller group
     */
    function createWaterCooledChiller(options = {}) {
        const {
            x = 0,
            y = 0,
            z = 0,
            rotY = 0,
            name = 'CH-01 (800 RT)',
            cop = 6.20,
            load = 75.5,
            chws = 12.0,
            chwr = 18.0,
            cws = 28.5,
            cwr = 34.0
        } = options;

        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'Chiller', name: name };

        // Materials
        const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.35 });
        const chillerBody = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.6, roughness: 0.3 });
        const chwSupplyMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.75, roughness: 0.28 });
        const chwReturnMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.75, roughness: 0.28 });
        const cwSupplyMat = new THREE.MeshStandardMaterial({ color: 0x15803d, metalness: 0.75, roughness: 0.28 });
        const cwReturnMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, metalness: 0.75, roughness: 0.28 });
        const compressorMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
        const alumMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 });
        const copperMat = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 0.9, roughness: 0.2 });
        const hxPlate = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
        const controlPanelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.4, roughness: 0.5 });
        const solenoidMat = new THREE.MeshStandardMaterial({ color: 0x645b4a, metalness: 0.7, roughness: 0.4 });

        const insulBlue = new THREE.MeshStandardMaterial({ color: 0x0c4a6e, metalness: 0.12, roughness: 0.68 });
        const insulGreen = new THREE.MeshStandardMaterial({ color: 0x064e3b, metalness: 0.12, roughness: 0.68 });
        const motorMat = new THREE.MeshStandardMaterial({ color: 0x2d3566, metalness: 0.72, roughness: 0.35 });
        const steelRibMat = new THREE.MeshStandardMaterial({ color: 0x1e2952, metalness: 0.72, roughness: 0.35 });
        const flangeMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.82, roughness: 0.28 });

        // 1. Skid Base & Foundation Feet
        const skidL = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.12), darkMetal);
        skidL.position.set(0, 0.08, 0.54);
        skidL.castShadow = true;
        group.add(skidL);

        const skidR = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.12), darkMetal);
        skidR.position.set(0, 0.08, -0.54);
        skidR.castShadow = true;
        group.add(skidR);

        [-1.2, -0.4, 0.4, 1.2].forEach(bx => {
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.08), darkMetal);
            beam.position.set(bx, 0.08, 0);
            group.add(beam);
        });

        [[-1.38, -0.48], [1.38, -0.48], [-1.38, 0.48], [1.38, 0.48]].forEach(([fx, fz]) => {
            const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.04, 8), darkMetal);
            foot.position.set(fx, 0.02, fz);
            group.add(foot);

            const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.09, 8), alumMat);
            bolt.position.set(fx, 0.065, fz);
            group.add(bolt);
        });

        // 2. Evaporator Shell (CHW side, insulated blue, radius 0.39 at Z = -0.45)
        const evapShell = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 2.52, 32), insulBlue);
        evapShell.rotation.z = Math.PI / 2;
        evapShell.position.set(0, 0.57, -0.45);
        evapShell.castShadow = true;
        group.add(evapShell);

        for (let s = 0; s < 5; s++) {
            const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.396, 0.396, 0.028, 32), alumMat);
            strap.rotation.z = Math.PI / 2;
            strap.position.set(-0.95 + s * 0.5, 0.57, -0.45);
            group.add(strap);
        }

        const evapGlassOverlay = new THREE.Mesh(
            new THREE.CylinderGeometry(0.415, 0.415, 2.54, 32),
            new THREE.MeshStandardMaterial({ color: 0xbfd7ea, transparent: true, opacity: 0.14, roughness: 0.95 })
        );
        evapGlassOverlay.rotation.z = Math.PI / 2;
        evapGlassOverlay.position.set(0, 0.57, -0.45);
        group.add(evapGlassOverlay);

        // 3. Condenser Shell (CW side, insulated green, radius 0.44 at Z = +0.45)
        const condShell = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 2.52, 32), insulGreen);
        condShell.rotation.z = Math.PI / 2;
        condShell.position.set(0, 0.62, 0.45);
        condShell.castShadow = true;
        group.add(condShell);

        for (let s = 0; s < 5; s++) {
            const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.446, 0.446, 0.028, 32), alumMat);
            strap.rotation.z = Math.PI / 2;
            strap.position.set(-0.95 + s * 0.5, 0.62, 0.45);
            group.add(strap);
        }

        // Saddle supports under vessels
        [-0.76, 0.76].forEach(sx => {
            const saddleE = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.72), darkMetal);
            saddleE.position.set(sx, 0.26, -0.45);
            group.add(saddleE);

            const saddleC = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.82), darkMetal);
            saddleC.position.set(sx, 0.28, 0.45);
            group.add(saddleC);
        });

        // 4. Structural End Support Plates & Outward Domed Water Boxes
        [-1.3, 1.3].forEach(px => {
            const sign = Math.sign(px);
            const supportPlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 1.6), darkMetal);
            supportPlate.position.set(px, 0.58, 0);
            supportPlate.castShadow = true;
            group.add(supportPlate);

            // Circular water box heads
            const waterBoxEvap = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.395, 0.12, 24), chillerBody);
            waterBoxEvap.rotation.z = Math.PI / 2;
            waterBoxEvap.position.set(px + sign * 0.08, 0.57, -0.45);
            group.add(waterBoxEvap);

            const waterBoxCond = new THREE.Mesh(new THREE.CylinderGeometry(0.455, 0.455, 0.12, 24), chillerBody);
            waterBoxCond.rotation.z = Math.PI / 2;
            waterBoxCond.position.set(px + sign * 0.08, 0.62, 0.45);
            group.add(waterBoxCond);

            // Outward dished hemispherical covers (px > 0 bulges +X -> -PI/2; px < 0 bulges -X -> +PI/2)
            const domeEvap = new THREE.Mesh(
                new THREE.SphereGeometry(0.395, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
                chillerBody
            );
            domeEvap.scale.set(1, 0.45, 1);
            domeEvap.rotation.z = px > 0 ? -Math.PI / 2 : Math.PI / 2;
            domeEvap.position.set(px + sign * 0.14, 0.57, -0.45);
            group.add(domeEvap);

            const domeCond = new THREE.Mesh(
                new THREE.SphereGeometry(0.455, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
                chillerBody
            );
            domeCond.scale.set(1, 0.45, 1);
            domeCond.rotation.z = px > 0 ? -Math.PI / 2 : Math.PI / 2;
            domeCond.position.set(px + sign * 0.14, 0.62, 0.45);
            group.add(domeCond);

            // Flange bolt rings (48 bolts across 2 ends × 2 shells -> 1 InstancedMesh)
        });
        const wbBoltMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.015, 0.04, 6), alumMat, 48);
        const wbDummy = new THREE.Object3D();
        let wbi = 0;
        [-1.3, 1.3].forEach(px => {
            const sign = Math.sign(px);
            for (let b = 0; b < 12; b++) {
                const angle = (b / 12) * Math.PI * 2;
                wbDummy.rotation.set(0, 0, Math.PI / 2);
                wbDummy.position.set(px + sign * 0.14, 0.57 + Math.cos(angle) * 0.36, -0.45 + Math.sin(angle) * 0.36);
                wbDummy.updateMatrix();
                wbBoltMesh.setMatrixAt(wbi++, wbDummy.matrix);

                wbDummy.position.set(px + sign * 0.14, 0.62 + Math.cos(angle) * 0.42, 0.45 + Math.sin(angle) * 0.42);
                wbDummy.updateMatrix();
                wbBoltMesh.setMatrixAt(wbi++, wbDummy.matrix);
            }
        });
        wbBoltMesh.instanceMatrix.needsUpdate = true;
        group.add(wbBoltMesh);

        // 4.1 Evaporator CHW Nozzles on -X end (x = -1.82)
        // CHW Return (12°C, light blue) at y = 0.42, z = -0.45; CHW Supply (7°C, royal blue) at y = 0.72, z = -0.45
        [
            { y: 0.42, mat: chwReturnMat },
            { y: 0.72, mat: chwSupplyMat }
        ].forEach(({ y: ny, mat }) => {
            const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.32, 16), mat);
            nozzle.rotation.z = Math.PI / 2;
            nozzle.position.set(-1.66, ny, -0.45);
            group.add(nozzle);

            const fl = createPipeFlange(0.16, 0.04, flangeMat, alumMat, 'x');
            fl.position.set(-1.82, ny, -0.45);
            group.add(fl);
        });

        // 4.2 Condenser CW Nozzles on +X end (x = +1.85)
        // CW Supply (32°C, deep green) at y = 0.44, z = 0.45; CW Return (37°C, bright green) at y = 0.80, z = 0.45
        [
            { y: 0.44, mat: cwSupplyMat },
            { y: 0.80, mat: cwReturnMat }
        ].forEach(({ y: ny, mat }) => {
            const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.34, 16), mat);
            nozzle.rotation.z = Math.PI / 2;
            nozzle.position.set(1.68, ny, 0.45);
            group.add(nozzle);

            const fl = createPipeFlange(0.16, 0.04, flangeMat, alumMat, 'x');
            fl.position.set(1.85, ny, 0.45);
            group.add(fl);
        });

        // 5. Centrifugal Compressor Assembly & Structural Saddle Pedestals (elevated to y = 1.65)
        // Support pedestals bridging Evaporator & Condenser shells up to y = 1.44
        [-0.45, 0.55, 1.25].forEach((px, idx) => {
            const bridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 1.05), darkMetal);
            bridgeBeam.position.set(px, 0.96, 0);
            group.add(bridgeBeam);

            const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.14), darkMetal);
            legL.position.set(px, 0.86, -0.42);
            const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.14), darkMetal);
            legR.position.set(px, 0.86, 0.42);
            group.add(legL, legR);

            const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.24), darkMetal);
            pedestal.position.set(px, 1.22, 0);
            group.add(pedestal);

            const saddleCap = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, idx === 0 ? 0.46 : 0.38), hxPlate);
            saddleCap.position.set(px, 1.43, 0);
            group.add(saddleCap);
        });

        const compressor = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.44, 20), compressorMat);
        compressor.rotation.z = Math.PI / 2;
        compressor.position.set(-0.5, 1.65, 0);
        group.add(compressor);

        const igvCap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.13, 20), alumMat);
        igvCap.rotation.z = Math.PI / 2;
        igvCap.position.set(-0.77, 1.65, 0);
        group.add(igvCap);

        const igvBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.08), alumMat);
        igvBox.position.set(-0.76, 1.91, 0.08);
        group.add(igvBox);

        const compVolute = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.36, 20), compressorMat);
        compVolute.rotation.z = Math.PI / 2;
        compVolute.position.set(-0.1, 1.65, 0);
        group.add(compVolute);

        const sealBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.28), hxPlate);
        sealBox.position.set(-0.3, 1.43, -0.22);
        group.add(sealBox);

        const diffuser = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.32, 20), compressorMat);
        diffuser.rotation.z = Math.PI / 2;
        diffuser.position.set(0.22, 1.65, 0);
        group.add(diffuser);

        // Suction Connection: continuous CurvePath from Evap top (-0.77, 0.94, -0.45) to IGV (-0.77, 1.65, 0)
        const suctionPath = new THREE.CurvePath();
        suctionPath.add(new THREE.LineCurve3(
            new THREE.Vector3(-0.77, 0.94, -0.45),
            new THREE.Vector3(-0.77, 1.45, -0.45)
        ));
        suctionPath.add(new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-0.77, 1.45, -0.45),
            new THREE.Vector3(-0.77, 1.65, -0.45),
            new THREE.Vector3(-0.77, 1.65, -0.25)
        ));
        suctionPath.add(new THREE.LineCurve3(
            new THREE.Vector3(-0.77, 1.65, -0.25),
            new THREE.Vector3(-0.77, 1.65, -0.02)
        ));
        const suctionTube = new THREE.Mesh(new THREE.TubeGeometry(suctionPath, 32, 0.125, 16, false), compressorMat);
        suctionTube.castShadow = true;
        group.add(suctionTube);

        const sucFlangeBase = createPipeFlange(0.17, 0.04, alumMat, darkMetal, 'y');
        sucFlangeBase.position.set(-0.77, 0.96, -0.45);
        const sucFlangeTop = createPipeFlange(0.17, 0.04, alumMat, darkMetal, 'z');
        sucFlangeTop.position.set(-0.77, 1.65, -0.14);
        group.add(sucFlangeBase, sucFlangeTop);

        // Discharge Connection & Expander: Volute top (-0.10, 1.88, 0) -> Cond top (-0.10, 1.04, 0.45)
        const dischPath = new THREE.CurvePath();
        dischPath.add(new THREE.LineCurve3(
            new THREE.Vector3(-0.10, 1.88, 0.0),
            new THREE.Vector3(-0.10, 2.02, 0.0)
        ));
        dischPath.add(new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-0.10, 2.02, 0.0),
            new THREE.Vector3(-0.10, 2.16, 0.0),
            new THREE.Vector3(-0.10, 2.16, 0.14)
        ));
        dischPath.add(new THREE.LineCurve3(
            new THREE.Vector3(-0.10, 2.16, 0.14),
            new THREE.Vector3(-0.10, 2.16, 0.31)
        ));
        dischPath.add(new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-0.10, 2.16, 0.31),
            new THREE.Vector3(-0.10, 2.16, 0.45),
            new THREE.Vector3(-0.10, 2.02, 0.45)
        ));
        dischPath.add(new THREE.LineCurve3(
            new THREE.Vector3(-0.10, 2.02, 0.45),
            new THREE.Vector3(-0.10, 1.60, 0.45)
        ));
        const dischTube = new THREE.Mesh(new THREE.TubeGeometry(dischPath, 40, 0.09, 16, false), compressorMat);
        dischTube.castShadow = true;
        group.add(dischTube);

        const dischargeExpander = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.19, 0.56, 16), compressorMat);
        dischargeExpander.position.set(-0.10, 1.32, 0.45);
        group.add(dischargeExpander);

        const dischFlangeTop = createPipeFlange(0.14, 0.035, alumMat, darkMetal, 'y');
        dischFlangeTop.position.set(-0.10, 1.92, 0.0);
        const dischFlangeBot = createPipeFlange(0.22, 0.04, alumMat, darkMetal, 'y');
        dischFlangeBot.position.set(-0.10, 1.05, 0.45);
        group.add(dischFlangeTop, dischFlangeBot);

        // 6. High-Voltage Motor Barrel
        const motorBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 1.05, 20), motorMat);
        motorBarrel.rotation.z = Math.PI / 2;
        motorBarrel.position.set(0.9, 1.65, 0);
        motorBarrel.castShadow = true;
        group.add(motorBarrel);

        const motorRibs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.248, 0.248, 0.022, 18), steelRibMat, 10);
        for (let r = 0; r < 10; r++) {
            wbDummy.rotation.set(0, 0, Math.PI / 2);
            wbDummy.position.set(0.4 + r * 0.115, 1.65, 0);
            wbDummy.updateMatrix();
            motorRibs.setMatrixAt(r, wbDummy.matrix);
        }
        motorRibs.instanceMatrix.needsUpdate = true;
        group.add(motorRibs);

        [0.36, 1.44].forEach(fx => {
            const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.06, 20), flangeMat);
            fl.rotation.z = Math.PI / 2;
            fl.position.set(fx, 1.65, 0);
            group.add(fl);
        });

        const motorJunctionBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.14), darkMetal);
        motorJunctionBox.position.set(0.9, 1.93, 0.2);
        group.add(motorJunctionBox);

        const couplingShield = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.18, 16), alumMat);
        couplingShield.rotation.z = Math.PI / 2;
        couplingShield.position.set(0.37, 1.65, 0);
        group.add(couplingShield);

        // 7. Vertical Oil Separator Vessel (mounted on -Z rear side)
        const oilSeparator = new THREE.Group();
        oilSeparator.position.set(-0.6, 0.72, -1.05);

        const separatorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.68, 12), darkMetal);
        separatorBody.castShadow = true;
        oilSeparator.add(separatorBody);

        const separatorDomeT = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), darkMetal);
        separatorDomeT.position.y = 0.34;
        oilSeparator.add(separatorDomeT);

        const separatorDomeB = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), darkMetal);
        separatorDomeB.rotation.x = Math.PI;
        separatorDomeB.position.y = -0.34;
        oilSeparator.add(separatorDomeB);

        const sepBracketT = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.60), alumMat);
        sepBracketT.position.set(0.08, 0.2, 0.30);
        oilSeparator.add(sepBracketT);

        const sepBracketB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.60), alumMat);
        sepBracketB.position.set(0.08, -0.2, 0.30);
        oilSeparator.add(sepBracketB);

        group.add(oilSeparator);

        // Valve boxes
        [-1.0, 1.0].forEach(vx => {
            const vb = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.32, 0.35), darkMetal);
            vb.position.set(vx, 1.18, 0);
            vb.castShadow = true;
            group.add(vb);
        });

        // 8. Copper Lines, Solenoid & Expansion Valve
        const oilLineV = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5), copperMat);
        oilLineV.position.set(-0.5, 1.32, -0.26);
        group.add(oilLineV);

        const oilLineH = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3), copperMat);
        oilLineH.rotation.x = Math.PI / 2;
        oilLineH.position.set(-0.5, 1.57, -0.43);
        group.add(oilLineH);

        const liqLineV = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.48), copperMat);
        liqLineV.position.set(0.36, 1.29, 0.24);
        group.add(liqLineV);

        const liqLineH = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28), copperMat);
        liqLineH.rotation.x = Math.PI / 2;
        liqLineH.position.set(0.36, 1.53, 0.4);
        group.add(liqLineH);

        // Solenoid
        const solenoid = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.16), solenoidMat);
        solenoid.rotation.z = Math.PI / 2;
        solenoid.position.set(-0.4, 0.18, -0.05);
        group.add(solenoid);

        const solenoidBox = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), copperMat);
        solenoidBox.position.set(-0.4, 0.18, -0.12);
        group.add(solenoidBox);

        // Expansion device
        const expDevice = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 12), alumMat);
        expDevice.position.set(-0.8, 1.15, 0.1);
        group.add(expDevice);

        const expBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.32), hxPlate);
        expBox.position.set(-0.8, 0.75, 0.1);
        group.add(expBox);

        const expStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.46), copperMat);
        expStem.position.set(-0.74, 0.95, 0.04);
        group.add(expStem);

        // Sight glass
        const sightGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.16, 8), copperMat);
        sightGlass.position.set(0.45, 0.97, 0.3);
        group.add(sightGlass);

        // 9. Starter Control Cabinet with Dynamic HMI Canvas (facing +Z front)
        const cabShell = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.82, 0.14), controlPanelMat);
        cabShell.position.set(-0.3, 1.0, 0.97);
        cabShell.castShadow = true;
        group.add(cabShell);

        // Mounting struts connecting cabinet cleanly to Condenser side
        [-0.55, -0.05].forEach(bx => {
            const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.25), alumMat);
            strut.position.set(bx, 0.78, 0.82);
            group.add(strut);
        });

        // HMI Screen Canvas Texture
        const screenCanvas = document.createElement('canvas');
        screenCanvas.width = 512;
        screenCanvas.height = 256;
        const sCtx = screenCanvas.getContext('2d');
        sCtx.fillStyle = '#010c1a'; sCtx.fillRect(0, 0, 512, 256);
        sCtx.fillStyle = '#0c2d48'; sCtx.fillRect(0, 0, 512, 42);
        sCtx.fillStyle = '#38bdf8'; sCtx.font = 'bold 20px monospace';
        sCtx.fillText('● CHILLER CONTROL UNIT v4.1', 14, 28);
        sCtx.fillStyle = '#38bdf8'; sCtx.font = 'bold 30px monospace';
        sCtx.fillText(`CHWS: ${chws.toFixed(1)}°C   CHWR: ${chwr.toFixed(1)}°C`, 20, 90);
        sCtx.fillStyle = '#22c55e';
        sCtx.fillText(`CWS:  ${cws.toFixed(1)}°C   CWR: ${cwr.toFixed(1)}°C`, 20, 135);
        sCtx.fillStyle = '#e2e8f0'; sCtx.font = '20px monospace';
        sCtx.fillText(`COP: ${cop.toFixed(2)}   LOAD: ${load.toFixed(1)}%`, 20, 180);
        sCtx.fillStyle = '#22c55e'; sCtx.font = 'bold 18px monospace';
        sCtx.fillText('● COMPRESSOR RUNNING — AUTO MODE', 20, 225);

        const screenTexture = new THREE.CanvasTexture(screenCanvas);
        const screenMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.44, 0.23),
            new THREE.MeshBasicMaterial({ map: screenTexture })
        );
        screenMesh.position.set(-0.3, 1.1, 1.042);
        group.add(screenMesh);

        // Indicator LEDs
        [[-0.45, 0x22c5b0], [-0.37, 0x22c5b0], [-0.29, 0xfbbf24], [-0.21, 0x22c5b0]].forEach(([x_pos, col]) => {
            const led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
            led.position.set(x_pos, 1.3, 1.042);
            group.add(led);
        });

        // E-Stop Button
        const estopBtn = new THREE.Mesh(
            new THREE.CylinderGeometry(0.026, 0.026, 0.04, 12),
            new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
        );
        estopBtn.rotation.x = Math.PI / 2;
        estopBtn.position.set(-0.12, 1.3, 1.042);
        group.add(estopBtn);

        // Cabinet pedestal support
        const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.52, 0.1), darkMetal);
        lowerPanel.position.set(-0.3, 0.35, 0.97);
        group.add(lowerPanel);

        for (let sl = 0; sl < 6; sl++) {
            const slat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.01), alumMat);
            slat.position.set(-0.3, 0.18 + sl * 0.06, 1.022);
            group.add(slat);
        }

        // 10. Chiller Nameplate Canvas (facing +Z front, displaying parsed RT capacity)
        const rtMatch = String(name).match(/(\d+\s*RT)/i);
        const capLabel = rtMatch ? rtMatch[1].toUpperCase() : '800 RT';

        const npCanvas = document.createElement('canvas');
        npCanvas.width = 512; npCanvas.height = 128;
        const npCtx = npCanvas.getContext('2d');
        npCtx.fillStyle = '#0f172a'; npCtx.fillRect(0, 0, 512, 128);
        npCtx.strokeStyle = '#38bdf8'; npCtx.lineWidth = 4;
        npCtx.strokeRect(3, 3, 506, 122);
        npCtx.fillStyle = '#38bdf8'; npCtx.font = 'bold 26px monospace';
        npCtx.textAlign = 'center'; npCtx.textBaseline = 'middle';
        npCtx.fillText(name, 256, 46);
        npCtx.fillStyle = '#94a3b8'; npCtx.font = '18px monospace';
        npCtx.fillText(`Water-Cooled Centrifugal  ${capLabel}`, 256, 95);

        const npMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.1, 0.27),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(npCanvas) })
        );
        npMesh.position.set(0.55, 0.35, 0.91);
        group.add(npMesh);

        // Expose exact local connection port coordinates
        group.userData.ports = {
            chwReturn: new THREE.Vector3(-1.82, 0.42, -0.45),
            chwSupply: new THREE.Vector3(-1.82, 0.72, -0.45),
            cwSupply:  new THREE.Vector3(1.85, 0.44, 0.45),
            cwReturn:  new THREE.Vector3(1.85, 0.80, 0.45)
        };

        return group;
    }

    return createWaterCooledChiller;
}));
