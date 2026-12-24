/**
 * HVAC & Semiconductor 3D Digital Twin - Cooling Tower Model Generator
 * Extracted & refined from: C:\Users\user\OneDrive\桌面\HVAC-Pro\public\chiller-plant\app.js
 *
 * Generates an ultra-detailed 900 RT Induced Draft Cooling Tower:
 * - Cleanly separated vertical zones with zero overlap:
 *   1. Rubber pads & cold water collection basin (Y = 0.00..0.55)
 *   2. 4-sided angled air intake louvers exposing internal PVC fill pack (Y = 0.55..1.40)
 *   3. Crisp upper FRP casing enclosure panels & vertical battens (Y = 1.42..2.48)
 *   4. Top maintenance fan deck with 4-sided safety handrails (Y = 2.48..3.45)
 *   5. Flared Venturi fan shroud, 6-blade orange aerofoil fan rotor & safety wire grille
 * - Exterior caged access ladder with horizontal wrap-around safety cage hoops
 * - Hot water inlet (37°C) & Cold water outlet (32°C) flanged nozzles facing -X (toward plant)
 * - Exposes exact local connection coordinates via group.userData.ports & userData.fanRotator
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['three'], factory);
    } else if (typeof exports === 'object') {
        module.exports = factory(require('three'));
    } else {
        root.createCoolingTower = factory(root.THREE);
    }
}(typeof self !== 'undefined' ? self : this, function (THREE) {
    'use strict';

    if (!THREE) {
        throw new Error('Three.js is required for createCoolingTower');
    }

    /**
     * Helper to build an ANSI bolted flange facing along X axis.
     */
    let ctBoltGeo = null;
    function createXFlange(radius, thickness, flangeMat, boltMat) {
        if (!ctBoltGeo) ctBoltGeo = new THREE.CylinderGeometry(0.01, 0.01, 1, 6);
        const fg = new THREE.Group();
        const disk = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 16), flangeMat);
        disk.rotation.z = Math.PI / 2;
        fg.add(disk);

        const bolts = new THREE.InstancedMesh(ctBoltGeo, boltMat, 8);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            const br = radius * 0.78;
            dummy.scale.set(1, thickness + 0.016, 1);
            dummy.rotation.set(0, 0, Math.PI / 2);
            dummy.position.set(0, Math.cos(ang) * br, Math.sin(ang) * br);
            dummy.updateMatrix();
            bolts.setMatrixAt(i, dummy.matrix);
        }
        bolts.instanceMatrix.needsUpdate = true;
        fg.add(bolts);
        return fg;
    }

    /**
     * Creates an ultra-detailed 3D Induced Draft Cooling Tower.
     * @param {Object} options Configuration parameters
     * @returns {THREE.Group} Cooling Tower group (exposes userData.fanRotator & userData.ports)
     */
    function createCoolingTower(options = {}) {
        const {
            x = 0,
            y = 0,
            z = 0,
            rotY = 0,
            name = 'CT-01',
            capacity = '900 RT',
            ladderSide = 'right' // 'left' (-X) or 'right' (+X)
        } = options;

        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;
        group.userData = { type: 'CoolingTower', name: `Cooling Tower ${name} (${capacity})` };

        // Materials
        const casingMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.35, roughness: 0.55 });
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.82, roughness: 0.35 });
        const alumMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 });
        const fanMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.55, roughness: 0.3 });
        const gridMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.4 });
        const motorMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.7, roughness: 0.35 });
        const fillMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.05, roughness: 0.95 });
        const deckMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.58, roughness: 0.52 });
        const upperPanelMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, metalness: 0.18, roughness: 0.45 });
        const railYellowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 });
        const cwHotMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, metalness: 0.75, roughness: 0.28 });
        const cwColdMat = new THREE.MeshStandardMaterial({ color: 0x15803d, metalness: 0.75, roughness: 0.28 });

        // 1. Rubber Isolation Pads (Y = 0.00..0.06) & Cold Water Collection Basin (Y = 0.06..0.55)
        [[-1.65, -1.65], [1.65, -1.65], [-1.65, 1.65], [1.65, 1.65]].forEach(([px, pz]) => {
            const pad = new THREE.Mesh(
                new THREE.BoxGeometry(0.22, 0.06, 0.22),
                new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.15, roughness: 0.88 })
            );
            pad.position.set(px, 0.03, pz);
            group.add(pad);
        });

        const basinBase = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.49, 3.72), casingMat);
        basinBase.position.set(0, 0.305, 0);
        basinBase.castShadow = basinBase.receiveShadow = true;
        group.add(basinBase);

        const basinWater = new THREE.Mesh(
            new THREE.BoxGeometry(3.58, 0.03, 3.58),
            new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, transparent: true, opacity: 0.82 })
        );
        basinWater.position.set(0, 0.54, 0);
        group.add(basinWater);

        // 4 Heavy Corner Steel Support Pillars (Y = 0.55..2.50)
        [[-1.72, -1.72], [1.72, -1.72], [-1.72, 1.72], [1.72, 1.72]].forEach(([px, pz]) => {
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.96, 0.11), frameMat);
            pillar.position.set(px, 1.53, pz);
            pillar.castShadow = true;
            group.add(pillar);
        });

        // Horizontal Belt Frame dividing Louver Bay & Upper FRP Casing (Y = 1.41)
        [
            [3.52, 0.06, 0.08, 0, 1.41, 1.73],
            [3.52, 0.06, 0.08, 0, 1.41, -1.73],
            [0.08, 0.06, 3.52, 1.73, 1.41, 0],
            [0.08, 0.06, 3.52, -1.73, 1.41, 0]
        ].forEach(([w, h, d, px, py, pz]) => {
            const belt = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
            belt.position.set(px, py, pz);
            group.add(belt);
        });

        // 2. Air Intake Louvers (20 blades -> 1 InstancedMesh)
        const louverInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.32, 0.052, 0.11), frameMat, 20);
        const ctDummy = new THREE.Object3D();
        let lIdx = 0;
        for (let i = 0; i < 5; i++) {
            const ly = 0.64 + i * 0.17;
            ctDummy.position.set(0, ly, 1.72); ctDummy.rotation.set(0.26, 0, 0); ctDummy.updateMatrix();
            louverInst.setMatrixAt(lIdx++, ctDummy.matrix);

            ctDummy.position.set(0, ly, -1.72); ctDummy.rotation.set(-0.26, 0, 0); ctDummy.updateMatrix();
            louverInst.setMatrixAt(lIdx++, ctDummy.matrix);

            ctDummy.position.set(1.72, ly, 0); ctDummy.rotation.set(0, Math.PI / 2, -0.26); ctDummy.updateMatrix();
            louverInst.setMatrixAt(lIdx++, ctDummy.matrix);

            ctDummy.position.set(-1.72, ly, 0); ctDummy.rotation.set(0, Math.PI / 2, 0.26); ctDummy.updateMatrix();
            louverInst.setMatrixAt(lIdx++, ctDummy.matrix);
        }
        louverInst.instanceMatrix.needsUpdate = true;
        group.add(louverInst);

        // 3. Upper FRP Casing Panels (Y = 1.42..2.48, height 1.06, center 1.95)
        const panelS = new THREE.Mesh(new THREE.BoxGeometry(3.40, 1.06, 0.06), upperPanelMat);
        panelS.position.set(0, 1.95, 1.725); group.add(panelS);

        const panelN = new THREE.Mesh(new THREE.BoxGeometry(3.40, 1.06, 0.06), upperPanelMat);
        panelN.position.set(0, 1.95, -1.725); group.add(panelN);

        const panelE = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.06, 3.40), upperPanelMat);
        panelE.position.set(1.725, 1.95, 0); group.add(panelE);

        const panelW = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.06, 3.40), upperPanelMat);
        panelW.position.set(-1.725, 1.95, 0); group.add(panelW);

        // Vertical FRP panel seam battens
        [-0.85, 0, 0.85].forEach(bOff => {
            const bS = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.06, 0.03), casingMat);
            bS.position.set(bOff, 1.95, 1.755);
            const bN = bS.clone(); bN.position.set(bOff, 1.95, -1.755);
            const bE = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.06, 0.04), casingMat);
            bE.position.set(1.755, 1.95, bOff);
            const bW = bE.clone(); bW.position.set(-1.755, 1.95, bOff);
            group.add(bS, bN, bE, bW);
        });

        // Top Fan Deck Perimeter Plates (Y = 2.48..2.54) with central fan aperture
        const deckPlateN = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.06, 0.62), deckMat);
        deckPlateN.position.set(0, 2.51, 1.61); group.add(deckPlateN);

        const deckPlateS = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.06, 0.62), deckMat);
        deckPlateS.position.set(0, 2.51, -1.61); group.add(deckPlateS);

        const deckPlateE = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.60), deckMat);
        deckPlateE.position.set(1.61, 2.51, 0); group.add(deckPlateE);

        const deckPlateW = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 2.60), deckMat);
        deckPlateW.position.set(-1.61, 2.51, 0); group.add(deckPlateW);

        // Top Deck Perimeter Safety Handrail (Y = 2.54..3.45)
        const railEdge = 1.86;
        const postYs = [2.54, 3.00, 3.45];
        const railPositions = [-1.86, 0, 1.86];
        // Corner + Mid Posts
        railPositions.forEach(rx => {
            railPositions.forEach(rz => {
                if (rx === 0 && rz === 0) return;
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.92, 8), railYellowMat);
                post.position.set(rx, 3.00, rz);
                group.add(post);
            });
        });
        // Top & Mid Horizontal Rails on all 4 sides
        [3.00, 3.45].forEach(ry => {
            [-railEdge, railEdge].forEach(rz => {
                const hrX = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3.74, 8), railYellowMat);
                hrX.rotation.z = Math.PI / 2;
                hrX.position.set(0, ry, rz);
                group.add(hrX);
            });
            [-railEdge, railEdge].forEach(rx => {
                const hrZ = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3.74, 8), railYellowMat);
                hrZ.rotation.x = Math.PI / 2;
                hrZ.position.set(rx, ry, 0);
                group.add(hrZ);
            });
        });

        // 4. Exterior Access Ladder with Correctly Oriented Horizontal Safety Cage Hoops
        const ladderX = ladderSide === 'left' ? -1.88 : 1.88;
        const ladderSign = Math.sign(ladderX);
        const ladderZ = 0;

        [-0.2, 0.2].forEach(lz => {
            const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.10, 8), alumMat);
            rail.position.set(ladderX, 1.60, ladderZ + lz);
            rail.castShadow = true;
            group.add(rail);

            [0.5, 1.4, 2.3].forEach(by => {
                const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.026), frameMat);
                bracket.position.set(ladderX - ladderSign * 0.08, by, ladderZ + lz);
                group.add(bracket);
            });
        });

        const rungInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.4, 8), alumMat, 11);
        for (let r = 0; r < 11; r++) {
            ctDummy.position.set(ladderX, 0.25 + r * 0.26, ladderZ);
            ctDummy.rotation.set(Math.PI / 2, 0, 0);
            ctDummy.updateMatrix();
            rungInst.setMatrixAt(r, ctDummy.matrix);
        }
        rungInst.instanceMatrix.needsUpdate = true;
        group.add(rungInst);

        // Horizontal safety cage hoops wrapping outward around ladder
        for (let h = 0; h < 4; h++) {
            const hoopGroup = new THREE.Group();
            hoopGroup.position.set(ladderX, 1.75 + h * 0.42, ladderZ);
            hoopGroup.rotation.y = ladderX < 0 ? -Math.PI / 2 : Math.PI / 2;

            const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.011, 8, 24, Math.PI), alumMat);
            hoop.rotation.x = Math.PI / 2;
            hoop.castShadow = true;
            hoopGroup.add(hoop);
            group.add(hoopGroup);
        }

        // Vertical cage tie bars connecting the hoops
        [-0.22, 0, 0.22].forEach(lz => {
            const lxOffset = Math.sqrt(0.32 * 0.32 - lz * lz);
            const barX = ladderX + ladderSign * lxOffset;
            const verticalBar = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1.32, 6), alumMat);
            verticalBar.position.set(barX, 2.38, ladderZ + lz);
            verticalBar.castShadow = true;
            group.add(verticalBar);
        });

        // 5. Flared Venturi Hollow Fan Cowl / Shroud (Y = 2.54..3.40)
        const fanShroud = new THREE.Mesh(
            new THREE.CylinderGeometry(1.28, 1.44, 0.86, 32, 1, true),
            new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.55, roughness: 0.5, side: THREE.DoubleSide })
        );
        fanShroud.position.set(0, 2.97, 0);
        fanShroud.castShadow = true;
        group.add(fanShroud);

        const shroudRim = new THREE.Mesh(
            new THREE.TorusGeometry(1.29, 0.035, 10, 32),
            new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.55, roughness: 0.48 })
        );
        shroudRim.rotation.x = Math.PI / 2;
        shroudRim.position.set(0, 3.40, 0);
        group.add(shroudRim);

        // 6. Fan Hub & 6 Aerofoil Blades (Animatable Rotator at Y = 2.90)
        const fanRotator = new THREE.Group();
        fanRotator.position.set(0, 2.90, 0);

        const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 16), frameMat);
        fanRotator.add(fanHub);

        for (let b = 0; b < 6; b++) {
            const bladeGroup = new THREE.Group();
            bladeGroup.rotation.y = (b / 6) * Math.PI * 2;

            const bladeSegment = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 1.06), fanMat);
            bladeSegment.position.set(0, 0, 0.54);
            bladeSegment.rotation.z = 0.24;
            bladeSegment.castShadow = true;
            bladeGroup.add(bladeSegment);

            const tipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 6), alumMat);
            tipCap.rotation.z = Math.PI / 2;
            tipCap.position.set(0, 0, 1.07);
            bladeGroup.add(tipCap);

            fanRotator.add(bladeGroup);
        }
        group.add(fanRotator);
        group.userData.fanRotator = fanRotator;

        // 7. Top Safety Wire Mesh Grille (12 spokes -> 1 InstancedMesh)
        const grilleGroup = new THREE.Group();
        grilleGroup.position.set(0, 3.38, 0);

        const spokeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.56, 0.008, 0.008), gridMat, 12);
        for (let s = 0; s < 12; s++) {
            ctDummy.position.set(0, 0, 0);
            ctDummy.rotation.set(0, (s / 12) * Math.PI, 0);
            ctDummy.updateMatrix();
            spokeInst.setMatrixAt(s, ctDummy.matrix);
        }
        spokeInst.instanceMatrix.needsUpdate = true;
        grilleGroup.add(spokeInst);

        [0.4, 0.8, 1.15, 1.27].forEach(r => {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 32), gridMat);
            ring.rotation.x = Math.PI / 2;
            grilleGroup.add(ring);
        });
        group.add(grilleGroup);

        // 8. Pipe Nozzle Connections facing -X (toward plant & CWP pumps)
        // Hot Water Inlet (37°C, upper spray header) at (-2.05, 2.05, -0.55)
        const hotPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.34, 14), cwHotMat);
        hotPipe.rotation.z = Math.PI / 2;
        hotPipe.position.set(-1.88, 2.05, -0.55);
        group.add(hotPipe);

        const hotFlange = createXFlange(0.145, 0.036, alumMat, frameMat);
        hotFlange.position.set(-2.05, 2.05, -0.55);
        group.add(hotFlange);

        // Top vent valve on Hot Water Inlet
        const ventStemH = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), alumMat);
        ventStemH.position.set(-1.90, 2.19, -0.55);
        const ventRingH = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.011, 8, 14), alumMat);
        ventRingH.rotation.x = Math.PI / 2;
        ventRingH.position.set(-1.90, 2.26, -0.55);
        group.add(ventStemH, ventRingH);

        // Cold Water Outlet (32°C, basin sump) at (-2.05, 0.30, 0.55)
        const coldPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.34, 14), cwColdMat);
        coldPipe.rotation.z = Math.PI / 2;
        coldPipe.position.set(-1.88, 0.30, 0.55);
        group.add(coldPipe);

        const coldFlange = createXFlange(0.15, 0.036, alumMat, frameMat);
        coldFlange.position.set(-2.05, 0.30, 0.55);
        group.add(coldFlange);

        // 9. Internal PVC Fill Pack (Y = 0.60..1.38) & Water Spray Header
        const fillPack = new THREE.Mesh(new THREE.BoxGeometry(3.34, 0.72, 3.34), fillMat);
        fillPack.position.set(0, 0.98, 0);
        group.add(fillPack);

        const waterHeader = new THREE.Mesh(
            new THREE.CylinderGeometry(0.056, 0.056, 3.2, 12),
            new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.3, roughness: 0.5 })
        );
        waterHeader.rotation.x = Math.PI / 2;
        waterHeader.position.set(0, 1.54, 0);
        group.add(waterHeader);

        const sprayMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.2, roughness: 0.5 });
        const branchGeo = new THREE.CylinderGeometry(0.028, 0.028, 3.1, 8);
        const nozzleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.016, 0.038, 8), alumMat, 20);
        let ni = 0;
        [-0.8, -0.3, 0.3, 0.8].forEach(pz => {
            const branch = new THREE.Mesh(branchGeo, sprayMat);
            branch.rotation.z = Math.PI / 2;
            branch.position.set(0, 1.54, pz);
            group.add(branch);

            [-1.0, -0.5, 0, 0.5, 1.0].forEach(bx => {
                ctDummy.position.set(bx, 1.50, pz);
                ctDummy.rotation.set(0, 0, 0);
                ctDummy.updateMatrix();
                nozzleInst.setMatrixAt(ni++, ctDummy.matrix);
            });
        });
        nozzleInst.instanceMatrix.needsUpdate = true;
        group.add(nozzleInst);

        // Motor Support Beams (Y = 2.15)
        const beamH = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.09, 0.09), frameMat);
        beamH.position.set(0, 2.15, 0);
        group.add(beamH);

        const beamV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 3.38), frameMat);
        beamV.position.set(0, 2.15, 0);
        group.add(beamV);

        // Fan Motor
        const motorGroup = new THREE.Group();
        motorGroup.position.set(0, 2.32, 0);

        const motorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.28, 12), motorMat);
        motorBody.castShadow = true;
        motorGroup.add(motorBody);

        const motorJBox = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), frameMat);
        motorJBox.position.set(0.13, 0.04, 0.06);
        motorGroup.add(motorJBox);

        for (let f = 0; f < 6; f++) {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.28, 0.034), motorMat);
            fin.rotation.y = (f / 6) * Math.PI;
            motorGroup.add(fin);
        }
        group.add(motorGroup);

        const driveShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 8), alumMat);
        driveShaft.position.set(0, 2.68, 0);
        group.add(driveShaft);

        // 10. Cooling Tower Nameplate Canvas (facing +Z front)
        const infoCanvas = document.createElement('canvas');
        infoCanvas.width = 512; infoCanvas.height = 64;
        const infoCtx = infoCanvas.getContext('2d');
        infoCtx.fillStyle = '#0f172a'; infoCtx.fillRect(0, 0, 512, 64);
        infoCtx.strokeStyle = '#64748b'; infoCtx.lineWidth = 3;
        infoCtx.strokeRect(2, 2, 508, 60);
        infoCtx.fillStyle = '#e2e8f0'; infoCtx.font = 'bold 20px "Segoe UI", sans-serif';
        infoCtx.textAlign = 'center';
        infoCtx.fillText('INDUCED DRAFT COOLING TOWER', 256, 28);
        infoCtx.fillStyle = '#94a3b8'; infoCtx.font = '14px monospace';
        infoCtx.fillText(`${name}  |  ${capacity}  |  FRP Construction`, 256, 52);

        const infoMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.85, 0.25),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(infoCanvas) })
        );
        infoMesh.position.set(0, 1.95, 1.762);
        group.add(infoMesh);

        // Expose exact local connection coordinates facing -X
        group.userData.ports = {
            hotInlet:   new THREE.Vector3(-2.05, 2.05, -0.55),
            coldOutlet: new THREE.Vector3(-2.05, 0.30, 0.55)
        };

        return group;
    }

    return createCoolingTower;
}));
