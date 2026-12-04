const CROWD = (() => {
  const group = new THREE.Group();
  RENDERER.scene.add(group);

  const CASUAL_COLORS = [
    '#e2e8f0', '#334155', '#1e293b', '#7c2d12', '#1e3a8a',
    '#14532d', '#a16207', '#f8fafc', '#52525b',
  ];
  const SKIN_COLORS = ['#f0c1a0', '#d89b72', '#a86942', '#6c4228', '#3e2416'];
  const HAIR_COLORS = ['#141110', '#2e1d12', '#5c3c24', '#b89448', '#8a8f98'];
  const PANTS_COLORS = ['#172554', '#18181b', '#786852', '#3f3f46'];

  const uniforms = {
    uTime: { value: 0 },
    uExcite: { value: 0 },
    uStandBias: { value: 0 },
  };

  let excite = 0;
  let exciteTarget = 0;
  let currentTeam = CONFIG.TEAMS[0];

  // Build identical-topology humanoid mesh for three poses: 'sit', 'stand', 'cheer'
  function buildPoseGeometry(pose) {
    const parts = [];
    const add = (geo, partId, opts) => {
      HUMAN.xform(geo, opts);
      HUMAN.setPart(geo, partId);
      parts.push(geo);
    };

    const yOff = pose === 'sit' ? 0 : 0.45;
    // 1. Torso (part 0 = shirt)
    add(HUMAN.lathe([[0.15, 0], [0.14, 0.12], [0.17, 0.30], [0.13, 0.42]], 10), 0, {
      pos: [0, 0.45 + yOff, 0],
      scale: [1, 1, 0.7],
    });
    // 2. Head (part 1 = skin)
    add(new THREE.SphereGeometry(0.1, 8, 6), 1, {
      pos: [0, 1.0 + yOff, 0.02],
    });
    // 3. Hair cap (part 3 = hair)
    add(new THREE.SphereGeometry(0.104, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), 3, {
      pos: [0, 1.005 + yOff, 0.015],
    });

    // 4 & 5. Upper arms (part 0 = sleeves) & 6 & 7. Forearms (part 1 = skin)
    for (const s of [-1, 1]) {
      if (pose === 'sit') {
        add(new THREE.CapsuleGeometry(0.045, 0.22, 3, 6), 0, {
          pos: [s * 0.19, 0.74, 0.03],
        });
        add(new THREE.CapsuleGeometry(0.038, 0.20, 3, 6), 1, {
          pos: [s * 0.17, 0.56, 0.16],
          rot: [-1.3, 0, 0],
        });
      } else if (pose === 'stand') {
        add(new THREE.CapsuleGeometry(0.045, 0.22, 3, 6), 0, {
          pos: [s * 0.19, 0.74 + yOff, 0.07],
          rot: [-0.6, 0, 0],
        });
        add(new THREE.CapsuleGeometry(0.038, 0.20, 3, 6), 1, {
          pos: [s * 0.07, 1.25, 0.25],
          rot: [-1.4, 0, s * -0.25],
        });
      } else {
        // cheer: arms raised in a V
        add(new THREE.CapsuleGeometry(0.045, 0.22, 3, 6), 0, {
          pos: [s * 0.24, 1.42, 0],
          rot: [0, 0, s * 2.6],
        });
        add(new THREE.CapsuleGeometry(0.038, 0.20, 3, 6), 1, {
          pos: [s * 0.33, 1.68, 0],
          rot: [0, 0, s * 2.8],
        });
      }
    }

    // 8 & 9. Thighs & 10 & 11. Shins (part 2 = pants)
    for (const s of [-1, 1]) {
      if (pose === 'sit') {
        add(new THREE.CapsuleGeometry(0.065, 0.30, 3, 6), 2, {
          pos: [s * 0.09, 0.47, 0.17],
          rot: [Math.PI / 2, 0, 0],
        });
        add(new THREE.CapsuleGeometry(0.05, 0.32, 3, 6), 2, {
          pos: [s * 0.09, 0.22, 0.34],
        });
      } else {
        add(new THREE.CapsuleGeometry(0.065, 0.30, 3, 6), 2, {
          pos: [s * 0.09, 0.72, 0],
        });
        add(new THREE.CapsuleGeometry(0.05, 0.32, 3, 6), 2, {
          pos: [s * 0.09, 0.28, 0.02],
        });
      }
    }

    return HUMAN.merge(parts);
  }

  // Build shared base crowd geometry once
  const baseSit = buildPoseGeometry('sit');
  const baseStand = buildPoseGeometry('stand');
  const baseCheer = buildPoseGeometry('cheer');
  if (
    baseSit.attributes.position.count !== baseStand.attributes.position.count ||
    baseSit.attributes.position.count !== baseCheer.attributes.position.count
  ) {
    throw new Error('Crowd pose vertex count mismatch');
  }
  baseSit.setAttribute('aPosStand', baseStand.attributes.position.clone());
  baseSit.setAttribute('aPosCheer', baseCheer.attributes.position.clone());
  baseStand.dispose();
  baseCheer.dispose();

  // Shared chair geometry
  const chairGeo = HUMAN.merge([
    HUMAN.xform(new THREE.BoxGeometry(0.46, 0.06, 0.42), { pos: [0, 0.24, 0.04] }),
    HUMAN.xform(new THREE.BoxGeometry(0.46, 0.40, 0.05), { pos: [0, 0.47, -0.16] }),
  ]);

  // Shared crowd material with vertex morphing + per-part color
  const crowdMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  crowdMat.customProgramCacheKey = () => 'crowd-humanoid-v1';
  crowdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.uniforms.uStandBias = uniforms.uStandBias;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aPart;
         attribute vec3 aPosStand;
         attribute vec3 aPosCheer;
         attribute vec3 aShirt;
         attribute vec3 aSkin;
         attribute vec3 aHair;
         attribute vec3 aPants;
         attribute float aSeed;
         attribute float aPhase;
         uniform float uTime;
         uniform float uExcite;
         uniform float uStandBias;
         varying vec3 vCrowdCol;`
      )
      .replace(
        '#include <begin_vertex>',
        `float standW = smoothstep(aSeed * 0.8, aSeed * 0.8 + 0.2, max(uExcite, uStandBias));
         float cheerW = standW * (0.5 + 0.5 * sin(uTime * 5.0 + aPhase)) * step(0.55, uExcite);
         vec3 p = mix(position, aPosStand, standW);
         p = mix(p, aPosCheer, cheerW);
         if (standW > 0.01 && aPart < 1.5 && p.y > 1.1 && p.z > 0.1) {
           p.x *= 1.0 + 0.35 * sin(uTime * 14.0 + aPhase);
         }
         p.y += sin(uTime * 2.2 + aPhase) * 0.02 + abs(sin(uTime * 7.0 + aPhase * 1.7)) * 0.12 * standW * uExcite;
         vec3 transformed = p;
         vCrowdCol = aPart < 0.5 ? aShirt : (aPart < 1.5 ? aSkin : (aPart < 2.5 ? aPants : aHair));`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCrowdCol;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( diffuse * vCrowdCol, opacity );'
      );
  };

  const chairMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });

  let crowdMesh = null;
  let chairMesh = null;
  let signMeshes = [];
  let signHolders = []; // { meshIdx, instIdx, x, y, z, rotY, phase }

  function makeSignTexture(text, bg, fg, border) {
    return UTILS.makeCanvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 12;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = fg;
      ctx.font = '900 58px "Bebas Neue", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 4);
    }).tex;
  }

  function clearMeshes() {
    if (crowdMesh) {
      group.remove(crowdMesh);
      crowdMesh.geometry.dispose();
      crowdMesh = null;
    }
    if (chairMesh) {
      group.remove(chairMesh);
      chairMesh = null;
    }
    for (const sm of signMeshes) {
      group.remove(sm);
      sm.geometry.dispose();
      if (sm.material.map) sm.material.map.dispose();
      sm.material.dispose();
    }
    signMeshes = [];
    signHolders = [];
  }

  function build(team) {
    currentTeam = team;
    clearMeshes();

    const q = RENDERER.getQuality();
    const maxRows = q === 'low' ? 6 : q === 'medium' ? 9 : ARENA.ROWS;
    const maxPeople = q === 'low' ? 1300 : q === 'medium' ? 2600 : 4200;

    const rng = UTILS.mulberry32(991122);
    const allSeats = [];
    const occupied = [];

    // Deterministic row-by-row layout with aisles every 9 seats
    for (let r = 0; r < maxRows; r++) {
      const y = 0.8 + r * 0.56 + 0.275;
      for (let sIdx = 0; sIdx < ARENA.standConfigs.length; sIdx++) {
        const st = ARENA.standConfigs[sIdx];
        const dist = st.baseDist + r * 0.95;
        const rowLen = st.len + r * 0.5;
        const numSlots = Math.floor(rowLen / 0.56);
        const startAlong = -((numSlots - 1) * 0.56) * 0.5;

        for (let k = 0; k < numSlots; k++) {
          if (k % 9 === 4) continue; // Stair aisle gap
          const along = startAlong + k * 0.56;
          const x = st.dirX !== 0 ? st.dirX * dist : along;
          const z = st.dirZ !== 0 ? st.dirZ * dist : along;
          const seat = { x, y, z, rotY: st.rotY, row: r };
          allSeats.push(seat);

          if (rng() < 0.92) {
            occupied.push({
              x, y, z, rotY: st.rotY, row: r,
              scale: 0.92 + rng() * 0.16,
              seed: rng(),
              phase: rng() * Math.PI * 2,
              shirtRoll: rng(),
              skinIdx: Math.floor(rng() * SKIN_COLORS.length),
              hairIdx: Math.floor(rng() * HAIR_COLORS.length),
              pantsIdx: Math.floor(rng() * PANTS_COLORS.length),
              casualIdx: Math.floor(rng() * CASUAL_COLORS.length),
            });
          }
        }
      }
    }

    // Trim from back rows if over quality cap
    if (occupied.length > maxPeople) {
      occupied.length = maxPeople;
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. Chairs InstancedMesh
    chairMesh = new THREE.InstancedMesh(chairGeo, chairMat, allSeats.length);
    chairMesh.frustumCulled = false;
    chairMesh.layers.set(1);
    const homeDark = new THREE.Color(team.primary).multiplyScalar(0.6);
    const seatGray = new THREE.Color('#273142');
    for (let i = 0; i < allSeats.length; i++) {
      const s = allSeats[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chairMesh.setMatrixAt(i, dummy.matrix);
      chairMesh.setColorAt(i, (i % 5 === 0) ? seatGray : homeDark);
    }
    chairMesh.instanceMatrix.needsUpdate = true;
    if (chairMesh.instanceColor) chairMesh.instanceColor.needsUpdate = true;
    group.add(chairMesh);

    // 2. Spectators InstancedMesh
    const count = occupied.length;
    const instGeo = baseSit.clone();
    const aShirt = new Float32Array(count * 3);
    const aSkin = new Float32Array(count * 3);
    const aHair = new Float32Array(count * 3);
    const aPants = new Float32Array(count * 3);
    const aSeed = new Float32Array(count);
    const aPhase = new Float32Array(count);

    crowdMesh = new THREE.InstancedMesh(instGeo, crowdMat, count);
    crowdMesh.frustumCulled = false;
    crowdMesh.layers.set(1);

    for (let i = 0; i < count; i++) {
      const o = occupied[i];
      dummy.position.set(o.x, o.y, o.z);
      dummy.rotation.set(0, o.rotY, 0);
      dummy.scale.setScalar(o.scale);
      dummy.updateMatrix();
      crowdMesh.setMatrixAt(i, dummy.matrix);

      if (o.shirtRoll < 0.30) col.set(team.primary);
      else if (o.shirtRoll < 0.40) col.set(team.secondary);
      else col.set(CASUAL_COLORS[o.casualIdx]);
      aShirt[i * 3] = col.r;
      aShirt[i * 3 + 1] = col.g;
      aShirt[i * 3 + 2] = col.b;

      col.set(SKIN_COLORS[o.skinIdx]);
      aSkin[i * 3] = col.r;
      aSkin[i * 3 + 1] = col.g;
      aSkin[i * 3 + 2] = col.b;

      col.set(HAIR_COLORS[o.hairIdx]);
      aHair[i * 3] = col.r;
      aHair[i * 3 + 1] = col.g;
      aHair[i * 3 + 2] = col.b;

      col.set(PANTS_COLORS[o.pantsIdx]);
      aPants[i * 3] = col.r;
      aPants[i * 3 + 1] = col.g;
      aPants[i * 3 + 2] = col.b;

      aSeed[i] = o.seed;
      aPhase[i] = o.phase;
    }

    instGeo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(aShirt, 3));
    instGeo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(aSkin, 3));
    instGeo.setAttribute('aHair', new THREE.InstancedBufferAttribute(aHair, 3));
    instGeo.setAttribute('aPants', new THREE.InstancedBufferAttribute(aPants, 3));
    instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1));
    instGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
    crowdMesh.instanceMatrix.needsUpdate = true;
    group.add(crowdMesh);

    // 3. Fan Signs (up to 3% of spectators, max 120, split across 4 sign designs)
    const signDefs = [
      { text: 'DEFENSE!', bg: '#facc15', fg: '#0f172a', border: '#111827' },
      { text: 'MVP', bg: team.primary, fg: team.text, border: team.secondary },
      { text: team.id, bg: '#f8fafc', fg: team.primary, border: team.secondary },
      { text: '♥ HOOPS', bg: '#ef4444', fg: '#ffffff', border: '#fde047' },
    ];
    const buckets = [[], [], [], []];
    const maxSigns = Math.min(120, Math.floor(count * 0.03));
    let picked = 0;
    for (let i = 0; i < count && picked < maxSigns; i++) {
      if (rng() < 0.04) {
        const bIdx = picked % 4;
        buckets[bIdx].push(occupied[i]);
        picked++;
      }
    }

    for (let b = 0; b < 4; b++) {
      const list = buckets[b];
      if (!list.length) continue;
      const def = signDefs[b];
      const tex = makeSignTexture(def.text, def.bg, def.fg, def.border);
      const geo = new THREE.PlaneGeometry(0.9, 0.55);
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
      const sm = new THREE.InstancedMesh(geo, mat, list.length);
      sm.frustumCulled = false;
      sm.layers.set(1);

      const meshIdx = signMeshes.length;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        dummy.position.set(o.x, o.y + 1.55, o.z);
        dummy.rotation.set(0, o.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sm.setMatrixAt(i, dummy.matrix);
        signHolders.push({ meshIdx, instIdx: i, x: o.x, y: o.y, z: o.z, rotY: o.rotY, phase: o.phase });
      }
      sm.instanceMatrix.needsUpdate = true;
      signMeshes.push(sm);
      group.add(sm);
    }
  }

  const signDummy = new THREE.Object3D();
  function update(dt, time) {
    excite = UTILS.damp(excite, exciteTarget, 4.5, dt);
    exciteTarget = Math.max(0, exciteTarget - dt * 0.35);
    uniforms.uTime.value = time;
    uniforms.uExcite.value = excite;

    if (signHolders.length > 0) {
      const lift = excite > 0.4 ? 0.4 : 0.0;
      for (let i = 0; i < signHolders.length; i++) {
        const h = signHolders[i];
        const bob = Math.sin(time * (3.5 + excite * 4.5) + h.phase) * (0.06 + excite * 0.08);
        const tilt = Math.sin(time * 2.8 + h.phase) * 0.08;
        signDummy.position.set(h.x, h.y + 1.55 + lift + bob, h.z);
        signDummy.rotation.set(0, h.rotY, tilt);
        signDummy.scale.set(1, 1, 1);
        signDummy.updateMatrix();
        signMeshes[h.meshIdx].setMatrixAt(h.instIdx, signDummy.matrix);
      }
      for (let m = 0; m < signMeshes.length; m++) {
        signMeshes[m].instanceMatrix.needsUpdate = true;
      }
    }
  }

  function setExcite(v) {
    exciteTarget = Math.max(exciteTarget, UTILS.clamp(v, 0, 1));
  }

  function setHomeTeam(team) {
    build(team);
  }

  function onQualityChange() {
    build(currentTeam);
  }

  build(CONFIG.TEAMS[0]);

  return { group, update, setExcite, setHomeTeam, onQualityChange };
})();
