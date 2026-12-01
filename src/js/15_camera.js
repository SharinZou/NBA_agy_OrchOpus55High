const CAMERA = (() => {
  const cam = RENDERER.camera;
  AUDIO.setCamera(cam);

  const lookTarget = new THREE.Vector3(0, 1.4, 0);
  const desiredPos = new THREE.Vector3(0, 7.5, 17);
  const desiredLook = new THREE.Vector3(0, 1.4, 0);

  let shakeTimer = 0;
  let shakeMag = 0;
  let dunkZoomTimer = 0;
  let dunkZoomRimX = 12.725;
  let menuAngle = 0;

  function triggerShake(mag = 0.28, dur = 0.32) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTimer = Math.max(shakeTimer, dur);
  }

  function triggerDunkZoom(rimX) {
    dunkZoomTimer = 1.05;
    dunkZoomRimX = rimX;
  }

  function update(dt, isReplay, replayOrbitAngle, replayTargetPos) {
    const gState = GAME.getState();

    if (isReplay && replayTargetPos) {
      const r = 6.2;
      desiredPos.set(
        replayTargetPos.x + Math.cos(replayOrbitAngle) * r,
        3.2,
        replayTargetPos.z + Math.sin(replayOrbitAngle) * r
      );
      desiredLook.set(replayTargetPos.x, 1.8, replayTargetPos.z);
      cam.fov = UTILS.damp(cam.fov, 40, 8, dt);
    } else if (gState === GAME.STATES.MENU || gState === GAME.STATES.INTRO) {
      const spd = gState === GAME.STATES.INTRO ? 0.55 : 0.14;
      menuAngle += dt * spd;
      const rad = gState === GAME.STATES.INTRO ? 15.5 : 19.0;
      const y = gState === GAME.STATES.INTRO ? 5.6 : 8.2;
      desiredPos.set(Math.sin(menuAngle) * rad, y, Math.cos(menuAngle) * rad);
      desiredLook.set(0, 1.6, 0);
      cam.fov = UTILS.damp(cam.fov, 46, 6, dt);
    } else if (dunkZoomTimer > 0) {
      dunkZoomTimer -= dt;
      const side = Math.sign(dunkZoomRimX) || 1;
      desiredPos.set(dunkZoomRimX - side * 4.2, 3.6, 4.8);
      desiredLook.set(dunkZoomRimX, 2.75, 0);
      cam.fov = UTILS.damp(cam.fov, 38, 10, dt);
    } else {
      const mode = CONFIG.settings.camera;
      const bx = BALL.pos.x;
      const bz = BALL.pos.z;

      if (mode === 'low') {
        desiredPos.set(UTILS.clamp(bx * 0.72, -9.5, 9.5), 3.6, 11.4);
        desiredLook.set(UTILS.clamp(bx * 0.85, -12, 12), 1.5, bz * 0.35);
        cam.fov = UTILS.damp(cam.fov, 37, 6, dt);
      } else if (mode === 'baseline') {
        const poss = GAME.getPossession();
        const atkDir = poss === 0 ? (GAME.getQuarter() <= 2 ? 1 : -1) : (GAME.getQuarter() <= 2 ? -1 : 1);
        const holder = BALL.state.holder;
        const hx = holder ? holder.x : bx;
        const hz = holder ? holder.z : bz;
        desiredPos.set(UTILS.clamp(hx - atkDir * 8.2, -16.5, 16.5), 4.6, hz * 0.55);
        desiredLook.set(atkDir * CONFIG.RIM_X * 0.75, 1.8, hz * 0.25);
        cam.fov = UTILS.damp(cam.fov, 48, 6, dt);
      } else {
        // Default Broadcast view: z=+17, y=7.5, smooth x offset & dynamic FOV
        desiredPos.set(UTILS.clamp(bx * 0.65, -8.5, 8.5), 7.5, 17.0);
        desiredLook.set(UTILS.clamp(bx * 0.88, -12.2, 12.2), 1.55, bz * 0.32);
        const dynamicFov = 42 + Math.abs(bx) * 0.28 + (bz < 0 ? 2.5 : 0);
        cam.fov = UTILS.damp(cam.fov, UTILS.clamp(dynamicFov, 40, 49), 5, dt);
      }
    }

    cam.updateProjectionMatrix();
    cam.position.x = UTILS.damp(cam.position.x, desiredPos.x, 7.5, dt);
    cam.position.y = UTILS.damp(cam.position.y, desiredPos.y, 7.5, dt);
    cam.position.z = UTILS.damp(cam.position.z, desiredPos.z, 7.5, dt);

    lookTarget.x = UTILS.damp(lookTarget.x, desiredLook.x, 9, dt);
    lookTarget.y = UTILS.damp(lookTarget.y, desiredLook.y, 9, dt);
    lookTarget.z = UTILS.damp(lookTarget.z, desiredLook.z, 9, dt);

    if (shakeTimer > 0) {
      shakeTimer -= dt;
      const sx = (Math.random() - 0.5) * shakeMag;
      const sy = (Math.random() - 0.5) * shakeMag;
      cam.position.x += sx;
      cam.position.y += sy;
      shakeMag *= Math.exp(-6 * dt);
    } else {
      shakeMag = 0;
    }

    cam.lookAt(lookTarget);
  }

  return { update, triggerShake, triggerDunkZoom };
})();
