const REPLAY = (() => {
  const RING = 360; // 6s at 60Hz
  const SAMPLE_DT = 1 / 60;

  let J = 0;
  let STRIDE = 0;
  let buf = null;
  let fcs = null;
  let snapBuf = null;

  let fc = 0;
  let sampleAcc = 0;
  let shotFc = -1;
  let scoreFc = -1;
  let shooterIdx = -1;
  let shotDist = 5;
  let lastScoreInfo = null;

  let playing = false;
  let playInfo = null;
  let returnGameState = null;
  let startFc = 0;
  let endFc = 0;
  let playT = 0;
  let realElapsed = 0;
  let speed = 0;

  // Reusable scratch objects (zero per-frame allocations)
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const qc = new THREE.Quaternion();
  const prevBall = new THREE.Vector3();
  const estVel = new THREE.Vector3();
  const shooterPos = new THREE.Vector3();
  let shooterRotY = 0;
  const shotPos = new THREE.Vector3();
  const shotLook = new THREE.Vector3();
  const shotOut = { pos: shotPos, look: shotLook, fov: 34, cut: 0 };

  function ensureBuffers(players) {
    if (players.length !== 10) return false;
    const jLen = players[0].model.jointList.length;
    if (!buf || J !== jLen) {
      J = jLen;
      STRIDE = 7 + 10 * (5 + J * 4);
      buf = new Float32Array(RING * STRIDE);
      fcs = new Int32Array(RING);
      fcs.fill(-1);
      snapBuf = new Float32Array(STRIDE);
    }
    return true;
  }

  function writeStateToBuffer(targetArr, offset, players) {
    let o = offset;
    targetArr[o++] = BALL.pos.x;
    targetArr[o++] = BALL.pos.y;
    targetArr[o++] = BALL.pos.z;
    targetArr[o++] = BALL.mesh.quaternion.x;
    targetArr[o++] = BALL.mesh.quaternion.y;
    targetArr[o++] = BALL.mesh.quaternion.z;
    targetArr[o++] = BALL.mesh.quaternion.w;

    for (let i = 0; i < 10; i++) {
      const m = players[i].model;
      targetArr[o++] = m.root.position.x;
      targetArr[o++] = m.root.position.y;
      targetArr[o++] = m.root.position.z;
      targetArr[o++] = m.root.rotation.y;
      targetArr[o++] = m.joints.hips.position.y;
      const jl = m.jointList;
      for (let j = 0; j < J; j++) {
        const q = jl[j].quaternion;
        targetArr[o++] = q.x;
        targetArr[o++] = q.y;
        targetArr[o++] = q.z;
        targetArr[o++] = q.w;
      }
    }
  }

  function applySingleBuffer(srcArr, offset, players) {
    let o = offset;
    BALL.pos.set(srcArr[o++], srcArr[o++], srcArr[o++]);
    BALL.mesh.quaternion.set(srcArr[o++], srcArr[o++], srcArr[o++], srcArr[o++]);

    for (let i = 0; i < 10; i++) {
      const m = players[i].model;
      m.root.position.set(srcArr[o++], srcArr[o++], srcArr[o++]);
      m.root.rotation.y = srcArr[o++];
      m.joints.hips.position.y = srcArr[o++];
      const jl = m.jointList;
      for (let j = 0; j < J; j++) {
        jl[j].quaternion.set(srcArr[o++], srcArr[o++], srcArr[o++], srcArr[o++]);
      }
    }
  }

  function applyInterpolated(fcA, fcB, f, players) {
    const oa = (fcA % RING) * STRIDE;
    const ob = (fcB % RING) * STRIDE;

    prevBall.copy(BALL.pos);
    BALL.pos.set(
      UTILS.lerp(buf[oa], buf[ob], f),
      UTILS.lerp(buf[oa + 1], buf[ob + 1], f),
      UTILS.lerp(buf[oa + 2], buf[ob + 2], f)
    );
    qa.set(buf[oa + 3], buf[oa + 4], buf[oa + 5], buf[oa + 6]);
    qb.set(buf[ob + 3], buf[ob + 4], buf[ob + 5], buf[ob + 6]);
    BALL.mesh.quaternion.slerpQuaternions(qa, qb, f);

    const pStride = 5 + J * 4;
    for (let i = 0; i < 10; i++) {
      const pa = oa + 7 + i * pStride;
      const pb = ob + 7 + i * pStride;
      const m = players[i].model;

      const rx = UTILS.lerp(buf[pa], buf[pb], f);
      const ry = UTILS.lerp(buf[pa + 1], buf[pb + 1], f);
      const rz = UTILS.lerp(buf[pa + 2], buf[pb + 2], f);
      const rotY = UTILS.lerpAngle(buf[pa + 3], buf[pb + 3], f);
      const hipsY = UTILS.lerp(buf[pa + 4], buf[pb + 4], f);

      m.root.position.set(rx, ry, rz);
      m.root.rotation.y = rotY;
      m.joints.hips.position.y = hipsY;

      if (i === shooterIdx) {
        shooterPos.set(rx, ry, rz);
        shooterRotY = rotY;
      }

      const jl = m.jointList;
      let ja = pa + 5;
      let jb = pb + 5;
      for (let j = 0; j < J; j++) {
        qa.set(buf[ja], buf[ja + 1], buf[ja + 2], buf[ja + 3]);
        qb.set(buf[jb], buf[jb + 1], buf[jb + 2], buf[jb + 3]);
        qc.slerpQuaternions(qa, qb, f);
        jl[j].quaternion.copy(qc);
        ja += 4;
        jb += 4;
      }
    }
  }

  function reset() {
    fc = 0;
    sampleAcc = 0;
    shotFc = -1;
    scoreFc = -1;
    shooterIdx = -1;
    shotDist = 5;
    lastScoreInfo = null;
    playing = false;
    playInfo = null;
    if (fcs) fcs.fill(-1);
  }

  function record(simDt) {
    if (playing || simDt <= 0) return;
    const players = GAME.getAllPlayers();
    if (!ensureBuffers(players)) return;

    sampleAcc += simDt;
    let written = 0;
    while (sampleAcc >= SAMPLE_DT && written < 6) {
      sampleAcc -= SAMPLE_DT;
      const slot = fc % RING;
      writeStateToBuffer(buf, slot * STRIDE, players);
      fcs[slot] = fc;
      fc++;
      written++;
    }
    if (sampleAcc >= SAMPLE_DT) sampleAcc = 0;
  }

  function markShotStart(player) {
    const players = GAME.getAllPlayers();
    const idx = players.indexOf(player);
    if (idx < 0) return;
    shotFc = Math.max(0, fc - 1);
    shooterIdx = idx;
    const rimX = (player.shotAttackDir || 1) * CONFIG.RIM_X;
    shotDist = Math.hypot(player.x - rimX, player.z);
  }

  function markScore(info) {
    scoreFc = Math.max(0, fc - 1);
    lastScoreInfo = info;
    if (info && info.shooter) {
      const idx = GAME.getAllPlayers().indexOf(info.shooter);
      if (idx >= 0) shooterIdx = idx;
    }
  }

  function start(info) {
    if (playing) return false;
    const gState = GAME.getState();
    if (gState !== GAME.STATES.DEADBALL && gState !== GAME.STATES.INBOUND) return false;

    const activeInfo = info || lastScoreInfo;
    if (!activeInfo || scoreFc < 0 || !buf || fc < 10) return false;

    const newestFc = fc - 1;
    const oldestFc = Math.max(0, fc - RING);
    if (scoreFc < oldestFc || scoreFc > newestFc) return false;

    const players = GAME.getAllPlayers();
    if (players.length !== 10) return false;

    startFc = Math.max(
      oldestFc,
      (shotFc >= 0 && scoreFc - shotFc < 240 && shotFc >= oldestFc) ? shotFc - 30 : scoreFc - 150
    );
    endFc = Math.min(newestFc, scoreFc + 45);
    if (endFc <= startFc + 4) return false;

    // Save current live snapshot
    writeStateToBuffer(snapBuf, 0, players);

    returnGameState = gState;
    playInfo = activeInfo;
    playing = true;
    playT = startFc;
    realElapsed = 0;
    speed = 0;

    INPUT.consumeNewKeyPress();
    CROWD.setExcite(1);
    GAME.setState(GAME.STATES.REPLAY);
    UI.showReplay(playInfo);

    applyInterpolated(startFc, Math.min(endFc, startFc + 1), 0, players);
    return true;
  }

  function stop() {
    if (!playing) return;
    playing = false;
    const players = GAME.getAllPlayers();
    if (snapBuf && players.length === 10) {
      applySingleBuffer(snapBuf, 0, players);
    }
    UI.hideReplay();
    RENDERER.setDof(false);
    GAME.setState(returnGameState || GAME.STATES.DEADBALL);
  }

  function update(dt) {
    if (!playing) return;
    realElapsed += dt;

    // Allow skipping with any new key press or canvas click/touch
    if (realElapsed > 0.15 && INPUT.consumeNewKeyPress()) {
      stop();
      return;
    }

    const dist = scoreFc - playT;
    let targetSpd;
    if (realElapsed < 0.25) targetSpd = 0;
    else if (dist >= -12 && dist <= 18) targetSpd = 0.22;
    else targetSpd = 0.50;

    speed = UTILS.damp(speed, targetSpd, 6, dt);
    playT += dt * 60 * speed;

    if (playT >= endFc) {
      stop();
      return;
    }

    const players = GAME.getAllPlayers();
    const a = Math.floor(playT);
    const b = Math.min(endFc, a + 1);
    const f = playT - a;
    applyInterpolated(a, b, f, players);

    const stepDt = Math.max(dt * speed, 0.004);
    estVel.subVectors(BALL.pos, prevBall).divideScalar(stepDt);

    UI.setReplaySpeed(speed);
    HOOPS.update(dt * Math.max(0.05, speed), BALL.pos, estVel, null);
    ARENA.update(dt, performance.now() / 1000, undefined);
  }

  function getShot() {
    const info = playInfo || lastScoreInfo || { hoopSign: 1, wasDunk: false, isLayup: false };
    const sign = info.hoopSign || 1;
    const rimX = sign * CONFIG.RIM_X;
    const S = shooterIdx >= 0 ? shooterPos : BALL.pos;
    const rotY = shooterIdx >= 0 ? shooterRotY : 0;
    const isClose = !!(info.wasDunk || info.isLayup || shotDist < 3.4);

    const cut0End = isClose
      ? (scoreFc - 22)
      : ((shotFc >= startFc ? shotFc : startFc + 30) + 35);
    const cut1End = scoreFc - 20;

    if (playT < cut0End) {
      // Cut 0: Shooter close-up
      const prog = UTILS.clamp((playT - startFc) / Math.max(1, cut0End - startFc), 0, 1);
      const ang = rotY + (35 * Math.PI) / 180;
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const d = UTILS.lerp(2.6, 2.0, prog);
      shotPos.set(S.x + dx * d, 1.45 + S.y, S.z + dz * d);
      shotLook.set(S.x, 1.55 + S.y, S.z);
      shotOut.fov = 32;
      shotOut.cut = 0;
    } else if (!isClose && playT < cut1End) {
      // Cut 1: Ball tracking (jump shots)
      const rx = rimX - BALL.pos.x;
      const rz = -BALL.pos.z;
      const rLen = Math.hypot(rx, rz) || 1;
      const dx = rx / rLen;
      const dz = rz / rLen;
      const px = -dz;
      const pz = dx;
      shotPos.set(
        BALL.pos.x - dx * 2.3 + px * 1.1,
        BALL.pos.y + 0.5,
        BALL.pos.z - dz * 2.3 + pz * 1.1
      );
      shotLook.set(
        UTILS.lerp(BALL.pos.x, rimX, 0.45),
        UTILS.lerp(BALL.pos.y, CONFIG.RIM_Y, 0.45),
        UTILS.lerp(BALL.pos.z, 0, 0.45)
      );
      shotOut.fov = 40;
      shotOut.cut = 1;
    } else {
      // Cut 2: Rim close-up
      if (isClose) {
        shotPos.set(rimX - sign * 2.3, 1.0, 1.3);
        shotLook.set(rimX, 3.0, 0);
        shotOut.fov = 42;
      } else {
        shotPos.set(rimX - sign * 1.9, 2.5, 1.6);
        shotLook.set(rimX - sign * 0.1, 2.9, 0);
        shotOut.fov = 34;
      }
      shotOut.cut = 2;
    }
    return shotOut;
  }

  return {
    reset,
    record,
    markShotStart,
    markScore,
    start,
    stop,
    update,
    getShot,
    isPlaying: () => playing,
  };
})();
