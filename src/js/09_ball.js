const BALL = (() => {
  const { tex } = UTILS.makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d95d16';
    ctx.fillRect(0, 0, w, h);

    // Subtle leather pebble dots
    const rng = UTILS.mulberry32(777);
    ctx.fillStyle = 'rgba(90, 30, 5, 0.22)';
    for (let i = 0; i < 4500; i++) {
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }

    // Black basketball seams
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(w * 0.25, h * 0.5, w * 0.16, h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(w * 0.75, h * 0.5, w * 0.16, h * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  const geo = new THREE.SphereGeometry(CONFIG.BALL_RADIUS, 24, 18);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.04 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(0, 1.5, 0);
  RENDERER.scene.add(mesh);

  const pos = mesh.position;
  const vel = new THREE.Vector3();
  const prevPos = new THREE.Vector3();

  const state = {
    mode: 'free', // 'held' | 'free'
    holder: null,
    lastTouchTeam: null,
    shooter: null,
    shotInFlight: false,
    shotPendingResult: false,
    shotIsThree: false,
    shotTargetSign: 1,
    guidedMake: false,
    touchedRim: false,
    touchedBackboard: false,
    isPass: false,
    passTarget: null,
    passTimer: 0,
    assistCandidate: null,
    assistTimer: 0,
    onScore: null,
    onOutOfBounds: null,
    dribblePhase: 0,
    lastBounceSound: false,
  };

  function setHolder(player) {
    if (!player) {
      state.mode = 'free';
      state.holder = null;
      return;
    }
    if (state.holder && state.holder.teamIndex === player.teamIndex && state.holder !== player) {
      state.assistCandidate = state.holder;
      state.assistTimer = 4.0;
    } else if (state.lastTouchTeam !== null && state.lastTouchTeam !== player.teamIndex) {
      state.assistCandidate = null;
      state.assistTimer = 0;
    }
    state.mode = 'held';
    state.holder = player;
    state.lastTouchTeam = player.teamIndex;
    state.shotInFlight = false;
    state.shotPendingResult = false;
    state.guidedMake = false;
    state.isPass = false;
    state.passTarget = null;
    vel.set(0, 0, 0);
  }

  function releaseFree(velocity, shooter = null, isShot = false, isThree = false, targetSign = 1) {
    state.mode = 'free';
    state.holder = null;
    vel.copy(velocity);
    state.shooter = shooter;
    state.shotInFlight = isShot;
    state.shotPendingResult = isShot;
    state.shotIsThree = isThree;
    state.shotTargetSign = targetSign;
    state.guidedMake = false;
    state.touchedRim = false;
    state.touchedBackboard = false;
    if (shooter) state.lastTouchTeam = shooter.teamIndex;
  }

  function collideRim(hoop, dt) {
    const rx = hoop.rimX;
    const ry = hoop.rimY;
    const R = CONFIG.RIM_RADIUS;
    const tubeR = CONFIG.RIM_TUBE;
    const minDist = CONFIG.BALL_RADIUS + tubeR;

    const dx = pos.x - rx;
    const dz = pos.z;
    const horiz = Math.hypot(dx, dz) || 1e-5;
    // Closest point on the horizontal circle of radius R at height ry
    const cx = rx + (dx / horiz) * R;
    const cz = (dz / horiz) * R;

    const nx = pos.x - cx;
    const ny = pos.y - ry;
    const nz = pos.z - cz;
    const dist = Math.hypot(nx, ny, nz);

    if (dist < minDist && dist > 1e-5) {
      const inv = 1 / dist;
      const ux = nx * inv;
      const uy = ny * inv;
      const uz = nz * inv;

      // Push out along normal
      pos.x = cx + ux * minDist;
      pos.y = ry + uy * minDist;
      pos.z = cz + uz * minDist;

      const vn = vel.x * ux + vel.y * uy + vel.z * uz;
      if (vn < 0) {
        const rest = 0.55;
        const j = -(1 + rest) * vn;
        // Reflect normal component, damp tangential
        const vxT = (vel.x - vn * ux) * 0.85;
        const vyT = (vel.y - vn * uy) * 0.85;
        const vzT = (vel.z - vn * uz) * 0.85;
        vel.x = vxT + (vn + j) * ux;
        vel.y = vyT + (vn + j) * uy;
        vel.z = vzT + (vn + j) * uz;

        state.touchedRim = true;
        AUDIO.rimClank(pos.x, Math.abs(vn) / 6);
        hoop.rimShake(UTILS.clamp(Math.abs(vn) / 8, 0.18, 0.8));
      }
    }
  }

  function collideBackboard(hoop) {
    const bx = hoop.bbX;
    const halfThick = 0.025 + CONFIG.BALL_RADIUS;
    const minY = CONFIG.BACKBOARD_BOTTOM - CONFIG.BALL_RADIUS;
    const maxY = CONFIG.BACKBOARD_BOTTOM + CONFIG.BACKBOARD_H + CONFIG.BALL_RADIUS;
    const halfW = CONFIG.BACKBOARD_W / 2 + CONFIG.BALL_RADIUS;

    if (Math.abs(pos.x - bx) < halfThick && pos.y > minY && pos.y < maxY && Math.abs(pos.z) < halfW) {
      const side = pos.x < bx ? -1 : 1;
      pos.x = bx + side * halfThick;
      if (vel.x * side < 0) {
        vel.x = -vel.x * 0.65;
        vel.y *= 0.88;
        vel.z *= 0.88;
        state.touchedBackboard = true;
        AUDIO.backboardHit(pos.x);
      }
    }

    // Stanchion cylinder collision
    const postX = hoop.sign * 15.15;
    const dx = pos.x - postX;
    const dz = pos.z;
    const d = Math.hypot(dx, dz);
    const minD = 0.14 + CONFIG.BALL_RADIUS;
    if (d < minD && pos.y < 3.4) {
      const ux = dx / (d || 1);
      const uz = dz / (d || 1);
      pos.x = postX + ux * minD;
      pos.z = uz * minD;
      const vn = vel.x * ux + vel.z * uz;
      if (vn < 0) {
        vel.x -= 1.5 * vn * ux;
        vel.z -= 1.5 * vn * uz;
      }
    }
  }

  function update(dt, gameState) {
    if (state.assistTimer > 0) {
      state.assistTimer = Math.max(0, state.assistTimer - dt);
      if (state.assistTimer === 0) state.assistCandidate = null;
    }

    if (state.mode === 'held' && state.holder) {
      const p = state.holder;
      const model = p.model;
      const handPos = UTILS.v1;
      model.getHandWorldPos(true, handPos);

      if (p.action === 'shooting' || p.action === 'dunking') {
        pos.copy(handPos);
        pos.y += 0.05;
      } else if (p.action === 'passing' || gameState === 'INBOUND' || gameState === 'DEADBALL') {
        pos.copy(handPos);
      } else {
        // Dribbling curve synced with player movement
        const spd = Math.hypot(p.vx, p.vz);
        state.dribblePhase += dt * (spd > 0.5 ? 9.5 : 6.2);
        const s = Math.sin(state.dribblePhase);
        const bounceH = Math.abs(s) * 0.92 + CONFIG.BALL_RADIUS;
        const fwdX = Math.sin(p.facing) * 0.28 + Math.cos(p.facing) * 0.24;
        const fwdZ = Math.cos(p.facing) * 0.28 - Math.sin(p.facing) * 0.24;
        pos.set(p.x + fwdX, Math.min(bounceH, handPos.y), p.z + fwdZ);

        // Bounce sound at bottom of dribble arc
        const atBottom = Math.abs(s) < 0.2;
        if (atBottom && !state.lastBounceSound && gameState === 'LIVE') {
          AUDIO.dribble(pos.x);
        }
        state.lastBounceSound = atBottom;
      }
      // Subtle ball spin while dribbling
      mesh.rotation.x += dt * 4;
      return;
    }

    // Free ball substepped physics (8 substeps)
    const SUBSTEPS = 8;
    const h = dt / SUBSTEPS;

    if (state.isPass) {
      state.passTimer += dt;
      if (state.passTimer > 2.2) {
        state.isPass = false;
        state.passTarget = null;
      }
    }

    for (let s = 0; s < SUBSTEPS; s++) {
      prevPos.copy(pos);
      vel.y -= CONFIG.GRAVITY * h;
      pos.addScaledVector(vel, h);

      // Floor collision
      if (pos.y <= CONFIG.BALL_RADIUS) {
        pos.y = CONFIG.BALL_RADIUS;
        if (vel.y < -0.5) {
          vel.y = -vel.y * 0.78;
          vel.x *= 0.92;
          vel.z *= 0.92;
          if (Math.abs(vel.y) > 1.2) AUDIO.dribble(pos.x);
        } else {
          vel.y = 0;
          vel.x *= 1 - 1.6 * h;
          vel.z *= 1 - 1.6 * h;
        }
        if (state.shotInFlight && pos.y <= CONFIG.BALL_RADIUS + 0.02) {
          state.shotInFlight = false;
          state.shotPendingResult = false;
        }
      }

      // Prevent ball balancing on top of rim or backboard
      if (pos.y > 2.85 && vel.lengthSq() < 0.08) {
        vel.x -= Math.sign(pos.x || 1) * 1.2;
        vel.y -= 0.8;
      }

      if (state.guidedMake && pos.y < CONFIG.RIM_Y - 0.6 && vel.y < 0) {
        state.guidedMake = false;
      }

      // Rim & backboard collisions for both hoops
      for (const hoop of HOOPS.hoops) {
        if (!state.guidedMake) collideRim(hoop, h);
        collideBackboard(hoop);

        // Score detection: crossing downward through y = RIM_Y inside rim radius
        if (
          state.shotPendingResult &&
          prevPos.y >= CONFIG.RIM_Y &&
          pos.y < CONFIG.RIM_Y &&
          vel.y < 0
        ) {
          const distToCenter = Math.hypot(pos.x - hoop.rimX, pos.z);
          if (distToCenter < CONFIG.RIM_RADIUS - 0.05) {
            state.shotPendingResult = false;
            state.shotInFlight = false;
            state.guidedMake = false;
            // Dampen ball drop through net
            vel.x *= 0.25;
            vel.z *= 0.25;
            vel.y *= 0.65;
            if (!state.touchedRim) AUDIO.swish(pos.x);
            if (state.onScore) {
              state.onScore({
                hoopSign: hoop.sign,
                shooter: state.shooter,
                isThree: state.shotIsThree,
                swish: !state.touchedRim,
                assistPlayer: state.assistCandidate,
              });
            }
          }
        }
      }
    }

    // Visual ball spin from velocity (rolling / backspin)
    const speedXZ = Math.hypot(vel.x, vel.z);
    if (speedXZ > 0.05) {
      const axisX = vel.z / speedXZ;
      const axisZ = -vel.x / speedXZ;
      const ang = (speedXZ / CONFIG.BALL_RADIUS) * dt;
      mesh.rotateOnWorldAxis(UTILS.v2.set(axisX, 0, axisZ), ang);
    }

    // Out-of-bounds check (only during LIVE play)
    if (gameState === 'LIVE' && pos.y < 3.6) {
      if (Math.abs(pos.x) > CONFIG.HALF_LEN + 0.05 || Math.abs(pos.z) > CONFIG.HALF_WID + 0.05) {
        if (state.onOutOfBounds) {
          state.onOutOfBounds(pos.x, pos.z, state.lastTouchTeam);
        }
      }
    }
  }

  return {
    mesh, pos, vel, state,
    setHolder, releaseFree, update,
  };
})();
