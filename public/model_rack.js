/**
 * HVAC & Data Center 3D Digital Twin - Server Rack Model Generator (Memory & Draw-Call Optimized)
 *
 * Generates an ultra-detailed NVL72 / Oberon server rack with shared cached geometries,
 * shared materials, high-res procedural front-panel textures, and InstancedMesh details:
 * - Front doors & branding on -Z; Rear dual liquid manifolds & top QD stubs on +Z
 * - Exposes exact local connection coordinates via group.userData.ports
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['three'], factory);
    } else if (typeof exports === 'object') {
        module.exports = factory(require('three'));
    } else {
        root.createDetailedRack = factory(root.THREE);
    }
}(typeof self !== 'undefined' ? self : this, function (THREE) {
    'use strict';

    if (!THREE) {
        throw new Error('Three.js is required for createDetailedRack');
    }

    let cachedRackRes = null;

    function createFrontPanelTexture(role) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 768;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#0f1115';
        ctx.fillRect(0, 0, 256, 768);

        const totalU = 48;
        const uPx = 768 / totalU;

        if (role === 'compute') {
            // Lower power shelves (U0..U11)
            for (let u = 0; u < 12; u += 3) {
                const y = 768 - (u + 3) * uPx + 2;
                const h = uPx * 3 - 4;
                ctx.fillStyle = '#141c2c';
                ctx.fillRect(10, y, 236, h);
                ctx.strokeStyle = '#334155';
                ctx.lineWidth = 2;
                ctx.strokeRect(10, y, 236, h);
            }
            // Upper 18 compute nodes (U12..U46, 2U each)
            for (let u = 12; u <= 46; u += 2) {
                const y = 768 - (u + 2) * uPx + 2;
                const h = uPx * 2 - 4;
                ctx.fillStyle = '#8E7F68';
                ctx.fillRect(10, y, 236, h);

                // Heatsink fins in center
                ctx.fillStyle = '#cbd5e1';
                for (let f = 0; f < 10; f++) {
                    ctx.fillRect(76 + f * 10, y + 4, 4, h - 8);
                }

                // Quick-disconnect couplings
                ctx.fillStyle = '#e2e8f0';
                ctx.beginPath(); ctx.arc(44, y + h / 2, 7, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#fbb034';
                ctx.beginPath(); ctx.arc(212, y + h / 2, 7, 0, Math.PI * 2); ctx.fill();

                // Green status LEDs
                ctx.fillStyle = '#76b900';
                for (let l = 0; l < 3; l++) {
                    ctx.fillRect(16 + l * 6, y + 4, 4, 4);
                }
            }
        } else if (role === 'switch') {
            for (let u = 0; u < totalU; u += 2) {
                const y = 768 - (u + 2) * uPx + 2;
                const h = uPx * 2 - 4;
                ctx.fillStyle = '#111827';
                ctx.fillRect(10, y, 236, h);
                ctx.fillStyle = '#cbd5e1';
                for (let p = 0; p < 14; p++) {
                    ctx.fillRect(18 + p * 16, y + 6, 10, 8);
                }
                if (u % 4 === 2) {
                    ctx.strokeStyle = '#0ea5e9';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(48, y + h / 2);
                    ctx.quadraticCurveTo(24, y + h + 12, 8, y + h + 6);
                    ctx.stroke();

                    ctx.strokeStyle = '#22c55e';
                    ctx.beginPath();
                    ctx.moveTo(208, y + h / 2);
                    ctx.quadraticCurveTo(232, y + h + 12, 248, y + h + 6);
                    ctx.stroke();
                }
            }
        } else {
            for (let u = 0; u < totalU; u += 6) {
                const y = 768 - (u + 6) * uPx + 3;
                const h = uPx * 6 - 6;
                ctx.fillStyle = '#18202f';
                ctx.fillRect(10, y, 236, h);
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(18, y + 8, 220, h - 16);
                ctx.fillStyle = '#22c55e';
                ctx.fillRect(22, y + 12, 8, 6);
            }
        }

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    function getResources() {
        if (cachedRackRes) return cachedRackRes;

        // 1. Honeycomb mesh alpha texture
        const c1 = document.createElement('canvas');
        c1.width = 64; c1.height = 64;
        const ctx1 = c1.getContext('2d');
        ctx1.fillStyle = '#000'; ctx1.fillRect(0, 0, 64, 64);
        ctx1.strokeStyle = '#fff'; ctx1.lineWidth = 4;
        for (let y = 0; y < 64; y += 16) {
            for (let x = 0; x < 64; x += 16) {
                ctx1.beginPath();
                ctx1.arc(x + (y % 32 === 0 ? 0 : 8), y, 5, 0, Math.PI * 2);
                ctx1.stroke();
            }
        }
        const honeycomb = new THREE.CanvasTexture(c1);
        honeycomb.wrapS = honeycomb.wrapT = THREE.RepeatWrapping;
        honeycomb.repeat.set(10, 30);

        // 2. NVIDIA logo badge
        const c6 = document.createElement('canvas');
        c6.width = 320; c6.height = 100;
        const ctx6 = c6.getContext('2d');
        ctx6.fillStyle = '#1b2431';
        ctx6.fillRect(0, 0, 320, 100);
        ctx6.fillStyle = '#76b900';
        ctx6.beginPath();
        ctx6.moveTo(30, 21);
        ctx6.quadraticCurveTo(79, 10, 79, 50);
        ctx6.quadraticCurveTo(79, 90, 30, 79);
        ctx6.quadraticCurveTo(52, 50, 30, 21);
        ctx6.closePath();
        ctx6.fill();
        ctx6.fillStyle = '#eef1f5';
        ctx6.font = 'bold 36px Arial, sans-serif';
        ctx6.textAlign = 'left';
        ctx6.textBaseline = 'middle';
        ctx6.fillText('NVIDIA', 100, 52);
        const nvidiaLogo = new THREE.CanvasTexture(c6);

        // 3. Flow arrows for rear manifold pipes
        const c3 = document.createElement('canvas');
        c3.width = 32; c3.height = 64;
        const ctx3 = c3.getContext('2d');
        ctx3.fillStyle = '#1e293b'; ctx3.fillRect(0, 0, 32, 64);
        ctx3.strokeStyle = '#ffffff'; ctx3.lineWidth = 4;
        ctx3.lineCap = 'round'; ctx3.lineJoin = 'round';
        ctx3.beginPath(); ctx3.moveTo(6, 18); ctx3.lineTo(16, 8); ctx3.lineTo(26, 18); ctx3.stroke();
        ctx3.beginPath(); ctx3.moveTo(6, 48); ctx3.lineTo(16, 38); ctx3.lineTo(26, 48); ctx3.stroke();
        const flowTex = new THREE.CanvasTexture(c3);
        flowTex.wrapS = flowTex.wrapT = THREE.RepeatWrapping;
        flowTex.repeat.set(1, 4);

        const w = 0.6, h = 2.2, d = 1.2, t = 0.04;
        const mats = {
            darkMetal:     new THREE.MeshStandardMaterial({ color: 0x0f1115, metalness: 0.7, roughness: 0.5 }),
            chromeDetail:  new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.1 }),
            rubberBlack:   new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.95, metalness: 0.1 }),
            copperTube:    new THREE.MeshStandardMaterial({ color: 0xc47e4a, metalness: 0.85, roughness: 0.25 }),
            meshDoorMat:   new THREE.MeshStandardMaterial({
                color: 0x334155, metalness: 0.5, roughness: 0.5,
                alphaMap: honeycomb, transparent: true, side: THREE.DoubleSide, depthWrite: false
            }),
            pipeBlueM:     new THREE.MeshStandardMaterial({
                color: 0x0ea5e9, metalness: 0.6, roughness: 0.3,
                map: flowTex, emissive: 0x0c4a6e, emissiveIntensity: 0.5
            }),
            pipeRedM:      new THREE.MeshStandardMaterial({
                color: 0xef4444, metalness: 0.6, roughness: 0.3,
                map: flowTex, emissive: 0x7f1d1d, emissiveIntensity: 0.5
            }),
            fitMat:        new THREE.MeshStandardMaterial({ color: 0xcbd3da, metalness: 0.7, roughness: 0.35 }),
            nvidiaMat:     new THREE.MeshBasicMaterial({ map: nvidiaLogo }),
            sensorMat:     new THREE.MeshStandardMaterial({ color: 0xfacc15 }),
            leakMat:       new THREE.MeshStandardMaterial({ color: 0x22d3ee }),
            frontCompute:  new THREE.MeshStandardMaterial({ map: createFrontPanelTexture('compute'), metalness: 0.35, roughness: 0.45 }),
            frontSwitch:   new THREE.MeshStandardMaterial({ map: createFrontPanelTexture('switch'), metalness: 0.35, roughness: 0.45 }),
            frontPower:    new THREE.MeshStandardMaterial({ map: createFrontPanelTexture('power'), metalness: 0.35, roughness: 0.45 })
        };

        const geos = {
            coreCabinet: new THREE.BoxGeometry(w - 0.04, h - 0.06, d - 0.12),
            postV:       new THREE.BoxGeometry(t, h, t),
            roof:        new THREE.BoxGeometry(w, 0.02, d),
            grommet:     new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10),
            frontFace:   new THREE.PlaneGeometry(w - 0.08, h - 0.12),
            door:        new THREE.PlaneGeometry(w - 0.02, h - 0.08),
            handle:      new THREE.BoxGeometry(0.02, 0.15, 0.02),
            busbar:      new THREE.BoxGeometry(0.015, h - 0.2, 0.03),
            tube:        new THREE.CylinderGeometry(0.016, 0.016, h - 0.14, 12),
            collar:      new THREE.CylinderGeometry(0.023, 0.023, 0.025, 10),
            topQd:       new THREE.CylinderGeometry(0.020, 0.020, 0.02, 10),
            branch:      new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8),
            foot:        new THREE.BoxGeometry(0.03, 0.05, 0.05),
            dripTray:    new THREE.BoxGeometry(w - 0.04, 0.015, d - 0.06),
            leakSensor:  new THREE.BoxGeometry(0.04, 0.015, 0.04),
            trough:      new THREE.BoxGeometry(0.035, h * 0.7, 0.035),
            ring:        new THREE.TorusGeometry(0.02, 0.003, 6, 10),
            nvidiaPlate: new THREE.PlaneGeometry(0.18, 0.05),
            sensor:      new THREE.BoxGeometry(0.02, 0.02, 0.02)
        };

        cachedRackRes = { mats, geos };
        return cachedRackRes;
    }

    function createDetailedRack(options = {}) {
        const {
            x = 0,
            y = 0,
            z = 0,
            rotY = 0,
            name = 'Rack-01',
            type = 'compute',
            showDoor = true,
            showManifolds = true
        } = options;

        const isComputeRack = type === 'compute';
        const isPowerRack = type === 'power';
        const { mats, geos } = getResources();
        const w = 0.6, h = 2.2, d = 1.2, t = 0.04;

        const group = new THREE.Group();
        group.position.set(x, y + h / 2, z);
        group.rotation.y = rotY;
        group.userData = { type: 'Rack', name, rackRole: type };

        // Core cabinet + 4 vertical posts (InstancedMesh)
        const core = new THREE.Mesh(geos.coreCabinet, mats.darkMetal);
        group.add(core);

        const dummy = new THREE.Object3D();
        const posts = new THREE.InstancedMesh(geos.postV, mats.darkMetal, 4);
        [
            [-w / 2 + t / 2, d / 2 - t / 2], [w / 2 - t / 2, d / 2 - t / 2],
            [-w / 2 + t / 2, -d / 2 + t / 2], [w / 2 - t / 2, -d / 2 + t / 2]
        ].forEach((pos, idx) => {
            dummy.position.set(pos[0], 0, pos[1]);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            posts.setMatrixAt(idx, dummy.matrix);
        });
        posts.instanceMatrix.needsUpdate = true;
        group.add(posts);

        const roof = new THREE.Mesh(geos.roof, mats.darkMetal);
        roof.position.set(0, h / 2 - 0.01, 0);
        group.add(roof);

        const grommets = new THREE.InstancedMesh(geos.grommet, mats.rubberBlack, 4);
        for (let g = 0; g < 4; g++) {
            dummy.position.set(-0.15 + (g % 2) * 0.3, h / 2, -0.3 + Math.floor(g / 2) * 0.6);
            dummy.updateMatrix();
            grommets.setMatrixAt(g, dummy.matrix);
        }
        grommets.instanceMatrix.needsUpdate = true;
        group.add(grommets);

        // Front panel texture (-Z front face)
        const frontMat = isComputeRack ? mats.frontCompute : (isPowerRack ? mats.frontPower : mats.frontSwitch);
        const frontPanel = new THREE.Mesh(geos.frontFace, frontMat);
        frontPanel.position.set(0, 0, -d / 2 + 0.055);
        frontPanel.rotation.y = Math.PI;
        group.add(frontPanel);

        if (isPowerRack) {
            [-0.15, 0, 0.15].forEach(bx => {
                const busbar = new THREE.Mesh(geos.busbar, mats.copperTube);
                busbar.position.set(bx, 0, d / 2 - 0.105);
                group.add(busbar);
            });
        }

        // Front perforated door (-Z)
        if (showDoor) {
            const door = new THREE.Mesh(geos.door, mats.meshDoorMat);
            door.position.set(0, 0, -d / 2 - 0.005);
            door.rotation.y = Math.PI;
            group.add(door);

            const handle = new THREE.Mesh(geos.handle, mats.chromeDetail);
            handle.position.set(w / 2 - 0.06, 0, -d / 2 - 0.015);
            group.add(handle);
        }

        // Rear Liquid Manifolds (+Z)
        if (showManifolds && isComputeRack) {
            const tubeH = h - 0.14;
            const manifoldZ = d / 2 - 0.05;

            const tubeSupply = new THREE.Mesh(geos.tube, mats.pipeBlueM);
            tubeSupply.position.set(-0.12, 0.04, manifoldZ);
            group.add(tubeSupply);

            const tubeReturn = new THREE.Mesh(geos.tube, mats.pipeRedM);
            tubeReturn.position.set(0.12, 0.04, manifoldZ);
            group.add(tubeReturn);

            [-0.12, 0.12].forEach(tx => {
                const collar = new THREE.Mesh(geos.collar, mats.fitMat);
                collar.position.set(tx, h / 2 + 0.01, manifoldZ);
                const topQd = new THREE.Mesh(geos.topQd, mats.chromeDetail);
                topQd.position.set(tx, h / 2 + 0.07, manifoldZ);
                const foot = new THREE.Mesh(geos.foot, mats.fitMat);
                foot.position.set(tx, -tubeH / 2 - 0.025, manifoldZ);
                group.add(collar, topQd, foot);
            });

            // 16 distribution branches in 1 InstancedMesh
            const branches = new THREE.InstancedMesh(geos.branch, mats.fitMat, 16);
            let bi = 0;
            [-0.12, 0.12].forEach(tx => {
                for (let s = 0; s < 8; s++) {
                    const sy = -tubeH / 2 + 0.1 + s * (tubeH / 8);
                    dummy.position.set(tx, sy, manifoldZ - 0.025);
                    dummy.rotation.set(Math.PI / 2, 0, 0);
                    dummy.updateMatrix();
                    branches.setMatrixAt(bi++, dummy.matrix);
                }
            });
            branches.instanceMatrix.needsUpdate = true;
            group.add(branches);
        }

        // Bottom Drip Tray & Leak Sensor
        const dripTray = new THREE.Mesh(geos.dripTray, mats.darkMetal);
        dripTray.position.set(0, -h / 2 + 0.03, 0);
        const leakSensor = new THREE.Mesh(geos.leakSensor, mats.leakMat);
        leakSensor.position.set(0.1, -h / 2 + 0.04, 0.2);
        group.add(dripTray, leakSensor);

        // Rear cable management troughs & 10 rings (1 InstancedMesh)
        [-w / 2 + 0.03, w / 2 - 0.03].forEach(cx => {
            const trough = new THREE.Mesh(geos.trough, mats.darkMetal);
            trough.position.set(cx, 0.1, d / 2 - 0.06);
            group.add(trough);
        });
        const rings = new THREE.InstancedMesh(geos.ring, mats.darkMetal, 10);
        let ri = 0;
        [-w / 2 + 0.03, w / 2 - 0.03].forEach(cx => {
            for (let r = 0; r < 5; r++) {
                dummy.position.set(cx, -0.3 + r * 0.2, d / 2 - 0.06);
                dummy.rotation.set(0, Math.PI / 2, 0);
                dummy.updateMatrix();
                rings.setMatrixAt(ri++, dummy.matrix);
            }
        });
        rings.instanceMatrix.needsUpdate = true;
        group.add(rings);

        // Outward-facing NVIDIA Logo (-Z)
        const nvidiaPlate = new THREE.Mesh(geos.nvidiaPlate, mats.nvidiaMat);
        nvidiaPlate.position.set(0, h / 2 - 0.035, -d / 2 - 0.006);
        nvidiaPlate.rotation.y = Math.PI;
        group.add(nvidiaPlate);

        // Temperature sensors
        [
            [0, h / 2 - 0.08, d / 2 - 0.03],
            [0, h / 2 - 0.08, -d / 2 + 0.03]
        ].forEach(sp => {
            const sensor = new THREE.Mesh(geos.sensor, mats.sensorMat);
            sensor.position.set(sp[0], sp[1], sp[2]);
            group.add(sensor);
        });

        // Expose top-rear TCS manifold connection ports
        group.userData.ports = {
            tcsSupply: new THREE.Vector3(-0.12, h / 2 + 0.08, d / 2 - 0.05),
            tcsReturn: new THREE.Vector3(0.12, h / 2 + 0.08, d / 2 - 0.05)
        };

        return group;
    }

    return createDetailedRack;
}));
