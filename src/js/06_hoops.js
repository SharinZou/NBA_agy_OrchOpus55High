const HOOPS = (() => {
  const group = new THREE.Group();
  RENDERER.scene.add(group);

  const hoops = [];

  function createSingleHoop(sign) {
    // sign = +1 for right hoop (+x), -1 for left hoop (-x)
    const hGroup = new THREE.Group();
    const rimX = sign * CONFIG.RIM_X;
    const rimY = CONFIG.RIM_Y;
    const bbX = sign * CONFIG.BACKBOARD_X;
    const baseX = sign * 15.15;

    // Padded base
    const baseMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.55, metalness: 0.2 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 1.05), baseMat);
    base.position.set(baseX, 0.575, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    hGroup.add(base);

    // Front pad
    const padMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 1.07), padMat);
    pad.position.set(baseX - sign * 0.58, 0.575, 0);
    pad.castShadow = true;
    hGroup.add(pad);

    // Vertical stanchion post
    const postMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.35, metalness: 0.75 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.35, 12), postMat);
    post.position.set(baseX, 2.25, 0);
    post.castShadow = true;
    hGroup.add(post);

    // Angled boom arm reaching backboard
    const armStart = new THREE.Vector3(baseX, 3.75, 0);
    const armEnd = new THREE.Vector3(bbX + sign * 0.12, 3.45, 0);
    const armDir = armEnd.clone().sub(armStart);
    const armLen = armDir.length();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.16, 0.16), postMat);
    arm.position.copy(armStart).addScaledVector(armDir, 0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), armDir.normalize());
    arm.castShadow = true;
    hGroup.add(arm);

    // Backboard glass (Physical transparent material, depthWrite false, higher renderOrder)
    const bbCenterY = CONFIG.BACKBOARD_BOTTOM + CONFIG.BACKBOARD_H / 2;
    const bbGeo = new THREE.BoxGeometry(0.035, CONFIG.BACKBOARD_H, CONFIG.BACKBOARD_W);
    const bbMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf6ff,
      transparent: true,
      opacity: 0.18,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.25,
      depthWrite: false,
    });
    const backboard = new THREE.Mesh(bbGeo, bbMat);
    backboard.position.set(bbX, bbCenterY, 0);
    backboard.renderOrder = 5;
    hGroup.add(backboard);

    // White border and shooter's square via canvas texture overlay plane
    const { tex: bbLinesTex } = UTILS.makeCanvasTexture(512, 300, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      // Shooter's square: 0.61m wide x 0.46m tall
      const sqW = (0.61 / CONFIG.BACKBOARD_W) * w;
      const sqH = (0.46 / CONFIG.BACKBOARD_H) * h;
      const sqY = h - ((0.15 + 0.46) / CONFIG.BACKBOARD_H) * h;
      ctx.lineWidth = 7;
      ctx.strokeRect((w - sqW) / 2, sqY, sqW, sqH);
    });
    const bbOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(CONFIG.BACKBOARD_W, CONFIG.BACKBOARD_H),
      new THREE.MeshBasicMaterial({ map: bbLinesTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    bbOverlay.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    bbOverlay.position.set(bbX - sign * 0.02, bbCenterY, 0);
    bbOverlay.renderOrder = 6;
    hGroup.add(bbOverlay);

    // Shot clock box above backboard
    const { tex: scTex, ctx: scCtx, canvas: scCanvas } = UTILS.makeCanvasTexture(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 84px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('24', w / 2, h / 2);
    });
    const scMat = new THREE.MeshStandardMaterial({
      map: scTex,
      emissiveMap: scTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 1.3,
      roughness: 0.4,
    });
    const scBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.64), [
      postMat, postMat, postMat, postMat, scMat, scMat,
    ]);
    // Orient front face toward court center
    scBox.rotation.y = Math.PI / 2;
    scBox.position.set(bbX, bbCenterY + CONFIG.BACKBOARD_H / 2 + 0.28, 0);
    hGroup.add(scBox);

    // Orange Rim Group (pivots/dips for dunk shake)
    const rimPivot = new THREE.Group();
    rimPivot.position.set(rimX, rimY, 0);
    hGroup.add(rimPivot);

    const rimMat = new THREE.MeshStandardMaterial({
      color: '#ff4d00',
      roughness: 0.35,
      metalness: 0.45,
    });
    const rimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(CONFIG.RIM_RADIUS, CONFIG.RIM_TUBE, 12, 32),
      rimMat
    );
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.castShadow = true;
    rimPivot.add(rimMesh);

    // Bracket connecting rim to backboard
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.14), rimMat);
    bracket.position.set(sign * (CONFIG.RIM_RADIUS + 0.07), -0.01, 0);
    rimPivot.add(bracket);

    // Verlet Net: 12 vertical strands x 6 nodes
    const STRANDS = 12;
    const RINGS = 6;
    const NET_LEN = 0.42;
    const nodes = [];
    const segLenY = NET_LEN / (RINGS - 1);

    for (let r = 0; r < RINGS; r++) {
      const frac = r / (RINGS - 1);
      const radius = UTILS.lerp(0.228, 0.145, frac);
      const y = rimY - r * segLenY;
      for (let s = 0; s < STRANDS; s++) {
        const ang = (s / STRANDS) * Math.PI * 2 + (r % 2) * (Math.PI / STRANDS);
        const x = rimX + Math.cos(ang) * radius;
        const z = Math.sin(ang) * radius;
        nodes.push({
          x, y, z,
          ox: x, oy: y, oz: z,
          pinned: r === 0,
          baseX: x - rimX,
          baseZ: z,
        });
      }
    }

    // Build edge pairs (vertical + diagonal diamond links)
    const links = [];
    const idx = (r, s) => r * STRANDS + ((s + STRANDS) % STRANDS);
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < STRANDS; s++) {
        const a = idx(r, s);
        const b = idx(r + 1, s);
        const c = idx(r + 1, r % 2 === 0 ? s - 1 : s + 1);
        for (const [p, q] of [[a, b], [a, c]]) {
          const dx = nodes[p].x - nodes[q].x;
          const dy = nodes[p].y - nodes[q].y;
          const dz = nodes[p].z - nodes[q].z;
          links.push({ a: p, b: q, rest: Math.hypot(dx, dy, dz) });
        }
      }
    }
    // Horizontal ring links on bottom two rows to keep shape
    for (let r = 1; r < RINGS; r++) {
      for (let s = 0; s < STRANDS; s++) {
        const a = idx(r, s);
        const b = idx(r, s + 1);
        const dx = nodes[a].x - nodes[b].x;
        const dy = nodes[a].y - nodes[b].y;
        const dz = nodes[a].z - nodes[b].z;
        links.push({ a, b, rest: Math.hypot(dx, dy, dz) * 0.96 });
      }
    }

    const linePos = new Float32Array(links.length * 6);
    const netGeo = new THREE.BufferGeometry();
    netGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    const netMat = new THREE.LineBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.88 });
    const netLines = new THREE.LineSegments(netGeo, netMat);
    netLines.frustumCulled = false;
    hGroup.add(netLines);

    group.add(hGroup);

    let shakeAmp = 0;
    let shakePhase = 0;
    let lastShotClockStr = '';

    const hoopObj = {
      sign,
      rimX,
      rimY,
      bbX,
      rimCenter: new THREE.Vector3(rimX, rimY, 0),
      rimShake(amount = 1) {
        shakeAmp = Math.max(shakeAmp, UTILS.clamp(amount, 0.1, 1.5));
        shakePhase = 0;
      },
      updateShotClock(val) {
        const str = String(Math.max(0, Math.ceil(val))).padStart(2, '0');
        if (str === lastShotClockStr) return;
        lastShotClockStr = str;
        scCtx.fillStyle = '#09090b';
        scCtx.fillRect(0, 0, scCanvas.width, scCanvas.height);
        scCtx.fillStyle = val <= 5 ? '#ff2a2a' : '#f59e0b';
        scCtx.font = 'bold 90px monospace';
        scCtx.textAlign = 'center';
        scCtx.textBaseline = 'middle';
        scCtx.fillText(str, scCanvas.width / 2, scCanvas.height / 2);
        scTex.needsUpdate = true;
      },
      update(dt, ballPos, ballVel) {
        // Rim spring oscillation
        let rimDip = 0;
        if (shakeAmp > 0.002) {
          shakePhase += dt * 32;
          shakeAmp *= Math.exp(-5.5 * dt);
          rimDip = -Math.sin(shakePhase) * shakeAmp * 0.065;
        } else {
          shakeAmp = 0;
        }
        rimPivot.position.y = rimY + rimDip;
        rimPivot.rotation.z = sign * rimDip * 0.6;

        // Verlet integration for net
        const damp = 0.94;
        const gStep = -CONFIG.GRAVITY * dt * dt * 0.65;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n.pinned) {
            n.x = rimX + n.baseX;
            n.y = rimY + rimDip;
            n.z = n.baseZ;
            n.ox = n.x;
            n.oy = n.y;
            n.oz = n.z;
            continue;
          }
          const vx = (n.x - n.ox) * damp;
          const vy = (n.y - n.oy) * damp;
          const vz = (n.z - n.oz) * damp;
          n.ox = n.x;
          n.oy = n.y;
          n.oz = n.z;
          n.x += vx;
          n.y += vy + gStep;
          n.z += vz;

          // Push net outward when ball passes through net zone
          if (ballPos) {
            const dx = n.x - ballPos.x;
            const dy = n.y - ballPos.y;
            const dz = n.z - ballPos.z;
            const distSq = dx * dx + dy * dy + dz * dz;
            const minR = CONFIG.BALL_RADIUS + 0.045;
            if (distSq < minR * minR && distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const push = (minR - dist) * 0.85;
              n.x += (dx / dist) * push;
              n.y += (dy / dist) * push + (ballVel ? ballVel.y * dt * 0.15 : 0);
              n.z += (dz / dist) * push;
            }
          }
        }

        // Distance constraints (3 iterations)
        for (let iter = 0; iter < 3; iter++) {
          for (let i = 0; i < links.length; i++) {
            const lk = links[i];
            const a = nodes[lk.a];
            const b = nodes[lk.b];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dz = b.z - a.z;
            const d = Math.hypot(dx, dy, dz) || 1e-5;
            const diff = (d - lk.rest) / d;
            if (a.pinned && !b.pinned) {
              b.x -= dx * diff;
              b.y -= dy * diff;
              b.z -= dz * diff;
            } else if (!a.pinned && b.pinned) {
              a.x += dx * diff;
              a.y += dy * diff;
              a.z += dz * diff;
            } else if (!a.pinned && !b.pinned) {
              const h = diff * 0.5;
              a.x += dx * h;
              a.y += dy * h;
              a.z += dz * h;
              b.x -= dx * h;
              b.y -= dy * h;
              b.z -= dz * h;
            }
          }
        }

        // Write vertex positions
        const attr = netGeo.attributes.position;
        const arr = attr.array;
        for (let i = 0; i < links.length; i++) {
          const a = nodes[links[i].a];
          const b = nodes[links[i].b];
          const o = i * 6;
          arr[o] = a.x;
          arr[o + 1] = a.y;
          arr[o + 2] = a.z;
          arr[o + 3] = b.x;
          arr[o + 4] = b.y;
          arr[o + 5] = b.z;
        }
        attr.needsUpdate = true;
      },
    };
    return hoopObj;
  }

  hoops.push(createSingleHoop(-1)); // index 0: -x (left)
  hoops.push(createSingleHoop(1));  // index 1: +x (right)

  function update(dt, ballPos, ballVel, shotClock) {
    for (const h of hoops) {
      h.update(dt, ballPos, ballVel);
      if (typeof shotClock === 'number') h.updateShotClock(shotClock);
    }
  }

  function getTargetHoop(attackDir) {
    return attackDir > 0 ? hoops[1] : hoops[0];
  }

  return { hoops, update, getTargetHoop };
})();
