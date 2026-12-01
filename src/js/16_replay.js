const REPLAY = (() => {
  const MAX_FRAMES = 150; // 5s at 30Hz
  const SAMPLE_DT = 1 / 30;
  const ring = [];
  let sampleAcc = 0;

  let playing = false;
  let playIdx = 0;
  let savedPlayerSnapshots = null;
  let savedBallPos = new THREE.Vector3();
  let returnGameState = null;
  let orbitAngle = 0;

  function captureFrame() {
    const players = GAME.getAllPlayers();
    if (players.length !== 10) return;
    const frame = {
      ball: [BALL.pos.x, BALL.pos.y, BALL.pos.z],
      players: players.map((p) => ({
        x: p.model.root.position.x,
        y: p.model.root.position.y,
        z: p.model.root.position.z,
        ry: p.model.root.rotation.y,
        hipsY: p.model.joints.hips.position.y,
        joints: p.model.jointList.map((j) => [j.quaternion.x, j.quaternion.y, j.quaternion.z, j.quaternion.w]),
      })),
    };
    ring.push(frame);
    if (ring.length > MAX_FRAMES) ring.shift();
  }

  function applyFrame(frame) {
    const players = GAME.getAllPlayers();
    if (!frame || players.length !== 10) return;
    BALL.pos.set(frame.ball[0], frame.ball[1], frame.ball[2]);
    for (let i = 0; i < 10; i++) {
      const ps = frame.players[i];
      const p = players[i];
      p.model.root.position.set(ps.x, ps.y, ps.z);
      p.model.root.rotation.y = ps.ry;
      p.model.joints.hips.position.y = ps.hipsY;
      for (let j = 0; j < p.model.jointList.length; j++) {
        const q = ps.joints[j];
        p.model.jointList[j].quaternion.set(q[0], q[1], q[2], q[3]);
      }
    }
  }

  function start() {
    if (playing || ring.length < 30) return false;
    const gState = GAME.getState();
    if (gState !== GAME.STATES.DEADBALL && gState !== GAME.STATES.INBOUND) return false;

    returnGameState = gState;
    savedBallPos.copy(BALL.pos);
    const players = GAME.getAllPlayers();
    savedPlayerSnapshots = players.map((p) => ({
      x: p.model.root.position.x,
      y: p.model.root.position.y,
      z: p.model.root.position.z,
      ry: p.model.root.rotation.y,
      hipsY: p.model.joints.hips.position.y,
      joints: p.model.jointList.map((j) => [j.quaternion.x, j.quaternion.y, j.quaternion.z, j.quaternion.w]),
    }));

    playing = true;
    playIdx = Math.max(0, ring.length - 105); // replay last ~3.5s
    orbitAngle = 0.5;
    GAME.setState(GAME.STATES.REPLAY);
    return true;
  }

  function stop() {
    if (!playing) return;
    playing = false;
    if (savedPlayerSnapshots) {
      applyFrame({
        ball: [savedBallPos.x, savedBallPos.y, savedBallPos.z],
        players: savedPlayerSnapshots,
      });
    }
    savedPlayerSnapshots = null;
    GAME.setState(returnGameState || GAME.STATES.DEADBALL);
  }

  function update(dt) {
    if (playing) {
      if (INPUT.anyKeyPressed() && playIdx > 8) {
        stop();
        return;
      }
      orbitAngle += dt * 0.45;
      playIdx += dt * 30 * 0.5; // 0.5x slow motion
      const idx = Math.floor(playIdx);
      if (idx >= ring.length) {
        stop();
        return;
      }
      applyFrame(ring[idx]);
      return;
    }

    const gState = GAME.getState();
    if (gState === GAME.STATES.LIVE || gState === GAME.STATES.DEADBALL) {
      sampleAcc += dt;
      if (sampleAcc >= SAMPLE_DT) {
        sampleAcc -= SAMPLE_DT;
        captureFrame();
      }
    }

    if ((gState === GAME.STATES.DEADBALL || gState === GAME.STATES.INBOUND) && INPUT.pressed('replay')) {
      start();
    }
  }

  return {
    start,
    stop,
    update,
    isPlaying: () => playing,
    getOrbitAngle: () => orbitAngle,
  };
})();
