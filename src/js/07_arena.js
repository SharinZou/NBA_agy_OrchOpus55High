const ARENA = (() => {
  const group = new THREE.Group();
  RENDERER.scene.add(group);

  // 1. Lighting Setup
  const hemi = new THREE.HemisphereLight('#7fa6e8', '#1f1916', 0.42);
  group.add(hemi);

  const mainLight = new THREE.DirectionalLight('#fff5e6', 2.4);
  mainLight.position.set(4, 21, 9);
  mainLight.castShadow = true;
  mainLight.shadow.camera.left = -17;
  mainLight.shadow.camera.right = 17;
  mainLight.shadow.camera.top = 10;
  mainLight.shadow.camera.bottom = -10;
  mainLight.shadow.camera.near = 4;
  mainLight.shadow.camera.far = 42;
  mainLight.shadow.bias = -0.0005;
  const smSize = RENDERER.getQuality() === 'low' ? 1024 : 2048;
  mainLight.shadow.mapSize.set(smSize, smSize);
  group.add(mainLight);

  // 4 Overhead SpotLights focused on court (no shadow casting)
  const spotPositions = [
    [-8, 17, -4],
    [8, 17, -4],
    [-8, 17, 4],
    [8, 17, 4],
  ];
  for (const [sx, sy, sz] of spotPositions) {
    const sp = new THREE.SpotLight('#fff8eb', 65, 36, Math.PI / 4, 0.55, 1.5);
    sp.position.set(sx, sy, sz);
    sp.target.position.set(sx * 0.7, 0, 0);
    sp.castShadow = false;
    group.add(sp);
    group.add(sp.target);
  }

  // 2. Courtside Seats & LED Perimeter Ad Boards
  const ledMat = (() => {
    const { tex } = UTILS.makeCanvasTexture(1024, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f59e0b';
      ctx.font = '900 54px "Bebas Neue", Impact, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('HOOPS LEGENDS  ★  NBA ARENA  ★  LIVE BROADCAST  ★  ', 20, h / 2);
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return {
      tex,
      mat: new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.9,
        roughness: 0.4,
      }),
    };
  })();

  const adSides = [
    { pos: [0, 0.42, -9.3], rotY: 0, w: 30 },
    { pos: [-16.3, 0.42, 0], rotY: Math.PI / 2, w: 17 },
    { pos: [16.3, 0.42, 0], rotY: -Math.PI / 2, w: 17 },
  ];
  for (const s of adSides) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.84, 0.16), ledMat.mat);
    m.position.set(...s.pos);
    m.rotation.y = s.rotY;
    group.add(m);
  }

  // Courtside seat blocks
  const seatMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.7 });
  for (let i = -12; i <= 12; i++) {
    if (Math.abs(i) < 2) continue; // scorer's table gap
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.62), seatMat);
    chair.position.set(i * 1.1, 0.36, -10.1);
    group.add(chair);
  }

  // 3. Tiered Stands (4 sides, 12 rows each)
  const standMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 });
  const standConfigs = [
    { dirX: 0, dirZ: -1, baseDist: 11.4, len: 36, rotY: 0 },
    { dirX: 0, dirZ: 1, baseDist: 11.4, len: 36, rotY: Math.PI },
    { dirX: -1, dirZ: 0, baseDist: 17.5, len: 22, rotY: Math.PI / 2 },
    { dirX: 1, dirZ: 0, baseDist: 17.5, len: 22, rotY: -Math.PI / 2 },
  ];
  const ROWS = 12;
  for (const st of standConfigs) {
    for (let r = 0; r < ROWS; r++) {
      const dist = st.baseDist + r * 0.95;
      const y = 0.8 + r * 0.56;
      const step = new THREE.Mesh(new THREE.BoxGeometry(st.len + r * 0.6, 0.55, 0.96), standMat);
      step.position.set(st.dirX * dist, y, st.dirZ * dist);
      step.rotation.y = st.rotY;
      group.add(step);
    }
  }

  // 4. Camera Flashes in Stands (layer 1 so Reflector skips them)
  const FLASH_COUNT = 55;
  const flashPositions = new Float32Array(FLASH_COUNT * 3);
  const flashGeo = new THREE.BufferGeometry();
  flashGeo.setAttribute('position', new THREE.BufferAttribute(flashPositions, 3));
  const { tex: flashTex } = UTILS.makeCanvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,245,220,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const flashMat = new THREE.PointsMaterial({
    map: flashTex,
    size: 0.9,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flashPoints = new THREE.Points(flashGeo, flashMat);
  flashPoints.frustumCulled = false;
  flashPoints.layers.set(1);
  group.add(flashPoints);

  let flashTimer = 0;
  function triggerCameraFlashes(duration = 1.4) {
    flashTimer = duration;
    const arr = flashGeo.attributes.position.array;
    for (let i = 0; i < FLASH_COUNT; i++) {
      const st = standConfigs[Math.floor(Math.random() * standConfigs.length)];
      const r = Math.floor(Math.random() * ROWS);
      const along = (Math.random() - 0.5) * st.len;
      const dist = st.baseDist + r * 0.95;
      arr[i * 3] = st.dirX !== 0 ? st.dirX * dist : along;
      arr[i * 3 + 1] = 1.6 + r * 0.56;
      arr[i * 3 + 2] = st.dirZ !== 0 ? st.dirZ * dist : along;
    }
    flashGeo.attributes.position.needsUpdate = true;
  }

  // 6. Center Overhead Jumbotron (4 faces + LED ring)
  const jumboGroup = new THREE.Group();
  jumboGroup.position.set(0, 8.9, 0);
  group.add(jumboGroup);

  const { tex: jTex, ctx: jCtx, canvas: jCanvas } = UTILS.makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);
  });
  const jMat = new THREE.MeshStandardMaterial({
    map: jTex,
    emissiveMap: jTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });
  const jFrameMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.7 });
  const jCore = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.3, 5.2), [
    jMat, jMat, jFrameMat, jFrameMat, jMat, jMat,
  ]);
  jumboGroup.add(jCore);

  const jRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.8, 0.14, 10, 48),
    new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 1.4 })
  );
  jRing.rotation.x = Math.PI / 2;
  jRing.position.y = -1.35;
  jumboGroup.add(jRing);

  let jumbotronTimer = 0;
  function updateJumbotron(info) {
    const w = jCanvas.width;
    const h = jCanvas.height;
    jCtx.fillStyle = '#070b14';
    jCtx.fillRect(0, 0, w, h);

    jCtx.fillStyle = info.homePrimary || '#552583';
    jCtx.fillRect(0, 0, w / 2, 16);
    jCtx.fillStyle = info.awayPrimary || '#007A33';
    jCtx.fillRect(w / 2, 0, w / 2, 16);

    jCtx.fillStyle = '#f8fafc';
    jCtx.font = '900 54px "Bebas Neue", Impact, sans-serif';
    jCtx.textAlign = 'center';
    jCtx.fillText(`${info.homeAbbr || 'HOME'}  ${info.homeScore ?? 0}  -  ${info.awayScore ?? 0}  ${info.awayAbbr || 'AWAY'}`, w / 2, 84);

    jCtx.fillStyle = '#f59e0b';
    jCtx.font = '700 38px "Bebas Neue", Impact, sans-serif';
    jCtx.fillText(`Q${info.quarter || 1}   ${UTILS.fmtClock(info.clock ?? 120)}`, w / 2, 146);

    jCtx.fillStyle = '#94a3b8';
    jCtx.font = '700 26px sans-serif';
    jCtx.fillText(info.banner || 'NBA LIVE · HOOPS LEGENDS', w / 2, 208);
    jTex.needsUpdate = true;
  }

  // 7. Roof Trusses & Championship Banners
  const trussMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.5 });
  for (let x = -16; x <= 16; x += 8) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 34), trussMat);
    beam.position.set(x, 17.5, 0);
    group.add(beam);
  }
  const { tex: bannerTex } = UTILS.makeCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#f59e0b';
    ctx.font = '900 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WORLD', w / 2, 70);
    ctx.fillText('CHAMPS', w / 2, 108);
    ctx.fillStyle = '#fff';
    ctx.font = '900 44px sans-serif';
    ctx.fillText('★', w / 2, 178);
  });
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide });
  for (let i = -2; i <= 2; i++) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.5), bannerMat);
    b.position.set(i * 4.5, 14.5, -18.5);
    group.add(b);
  }

  // 8. Confetti Particles (Halftime / Game Over)
  const CONFETTI_COUNT = 260;
  const confettiGeo = new THREE.PlaneGeometry(0.14, 0.24);
  const confettiMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT);
  confettiMesh.visible = false;
  confettiMesh.frustumCulled = false;
  group.add(confettiMesh);

  const confettiData = [];
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    confettiData.push({
      x: (Math.random() - 0.5) * 26,
      y: 8 + Math.random() * 10,
      z: (Math.random() - 0.5) * 14,
      vy: -(1.6 + Math.random() * 2.2),
      rx: Math.random() * 6,
      ry: Math.random() * 6,
      vrx: (Math.random() - 0.5) * 8,
      vry: (Math.random() - 0.5) * 8,
    });
    const col = new THREE.Color().setHSL(Math.random(), 0.9, 0.6);
    confettiMesh.setColorAt(i, col);
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;

  let confettiActive = false;
  function setConfetti(active) {
    confettiActive = active;
    confettiMesh.visible = active;
    if (active) {
      for (const c of confettiData) c.y = 8 + Math.random() * 10;
    }
  }

  function setCrowdExcite(val) {
    CROWD.setExcite(val);
  }

  function setHomeTeam(team) {
    CROWD.setHomeTeam(team);
  }

  function onQualityChange() {
    const size = RENDERER.getQuality() === 'low' ? 1024 : 2048;
    if (mainLight.shadow.mapSize.x !== size) {
      mainLight.shadow.mapSize.set(size, size);
      if (mainLight.shadow.map) {
        mainLight.shadow.map.dispose();
        mainLight.shadow.map = null;
      }
    }
    CROWD.onQualityChange();
  }

  const confDummy = new THREE.Object3D();
  function update(dt, time, jumbotronInfo) {
    CROWD.update(dt, time);

    // Scroll perimeter LED boards
    ledMat.tex.offset.x = (time * 0.08) % 1;

    // Camera flashes flicker
    if (flashTimer > 0) {
      flashTimer -= dt;
      flashMat.opacity = Math.random() > 0.35 ? 0.85 : 0.15;
    } else {
      flashMat.opacity = 0;
    }

    // Update Jumbotron every 0.25s
    jumbotronTimer += dt;
    if (jumbotronTimer >= 0.25 && jumbotronInfo) {
      jumbotronTimer = 0;
      updateJumbotron(jumbotronInfo);
    }

    // Confetti update
    if (confettiActive) {
      for (let i = 0; i < CONFETTI_COUNT; i++) {
        const c = confettiData[i];
        c.y += c.vy * dt;
        c.rx += c.vrx * dt;
        c.ry += c.vry * dt;
        if (c.y < 0.05) c.y = 14 + Math.random() * 4;
        confDummy.position.set(c.x, c.y, c.z);
        confDummy.rotation.set(c.rx, c.ry, 0);
        confDummy.updateMatrix();
        confettiMesh.setMatrixAt(i, confDummy.matrix);
      }
      confettiMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group, standConfigs, ROWS,
    update, setHomeTeam, setCrowdExcite,
    triggerCameraFlashes, setConfetti, onQualityChange,
  };
})();
