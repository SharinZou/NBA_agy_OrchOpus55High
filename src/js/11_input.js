const INPUT = (() => {
  const keys = new Set();
  const pendingKeys = new Set();
  const prevActions = {};
  const currActions = {};
  let hasNewPress = false;
  const touchState = {
    active: false,
    dx: 0,
    dy: 0,
    actions: { shoot: false, pass: false, dribble: false, block: false },
  };

  const GAME_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
    'ShiftLeft', 'ShiftRight', 'Space',
    'KeyJ', 'KeyK', 'KeyL', 'KeyQ', 'KeyR', 'KeyP', 'KeyF', 'Escape',
  ]);

  window.addEventListener('keydown', (e) => {
    AUDIO.unlock();
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    keys.add(e.code);
    if (!e.repeat) {
      pendingKeys.add(e.code);
      hasNewPress = true;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('pointerdown', () => {
    AUDIO.unlock();
    hasNewPress = true;
  });

  window.addEventListener('touchstart', () => {
    AUDIO.unlock();
    hasNewPress = true;
  }, { passive: true });

  // Setup optional touch controls when coarse pointer is detected
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const touchRoot = document.getElementById('touch-controls');
  const stickArea = document.getElementById('touch-stick-area');
  const stickKnob = document.getElementById('touch-stick-knob');

  if (isTouch && touchRoot && stickArea && stickKnob) {
    let stickId = null;
    stickArea.addEventListener('touchstart', (e) => {
      e.preventDefault();
      AUDIO.unlock();
      const t = e.changedTouches[0];
      stickId = t.identifier;
      touchState.active = true;
    }, { passive: false });

    stickArea.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          const rect = stickArea.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const maxR = rect.width * 0.42;
          let dx = (t.clientX - cx) / maxR;
          let dy = (t.clientY - cy) / maxR;
          const len = Math.hypot(dx, dy);
          if (len > 1) {
            dx /= len;
            dy /= len;
          }
          touchState.dx = dx;
          touchState.dy = dy;
          stickKnob.style.transform = `translate(calc(-50% + ${dx * maxR}px), calc(-50% + ${dy * maxR}px))`;
        }
      }
    }, { passive: false });

    const endStick = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          stickId = null;
          touchState.active = false;
          touchState.dx = 0;
          touchState.dy = 0;
          stickKnob.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    stickArea.addEventListener('touchend', endStick);
    stickArea.addEventListener('touchcancel', endStick);

    touchRoot.querySelectorAll('.touch-btn').forEach((btn) => {
      const act = btn.dataset.act;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        AUDIO.unlock();
        touchState.actions[act] = true;
      }, { passive: false });
      const endBtn = (e) => {
        e.preventDefault();
        touchState.actions[act] = false;
      };
      btn.addEventListener('touchend', endBtn, { passive: false });
      btn.addEventListener('touchcancel', endBtn, { passive: false });
    });
  }

  function pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[0];
    if (!gp) return null;
    const dead = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    return {
      ax: dead(gp.axes[0] || 0),
      ay: dead(gp.axes[1] || 0),
      sprint: gp.buttons[7]?.pressed || false,
      shoot: gp.buttons[2]?.pressed || false,   // X
      pass: gp.buttons[0]?.pressed || false,    // A
      dribble: gp.buttons[1]?.pressed || false, // B
      block: gp.buttons[3]?.pressed || false,   // Y
      switch: gp.buttons[4]?.pressed || false,  // LB
      pause: gp.buttons[9]?.pressed || false,   // Start
    };
  }

  function update() {
    const gp = pollGamepad();
    const has = (code) => keys.has(code) || pendingKeys.has(code);
    const map = {
      sprint: has('ShiftLeft') || has('ShiftRight') || (gp?.sprint ?? false),
      shoot: has('KeyJ') || touchState.actions.shoot || (gp?.shoot ?? false),
      pass: has('KeyK') || touchState.actions.pass || (gp?.pass ?? false),
      dribble: has('KeyL') || touchState.actions.dribble || (gp?.dribble ?? false),
      block: has('Space') || touchState.actions.block || (gp?.block ?? false),
      switch: has('KeyQ') || (gp?.switch ?? false),
      pause: has('Escape') || has('KeyP') || (gp?.pause ?? false),
      replay: has('KeyR'),
      fps: has('KeyF'),
    };
    pendingKeys.clear();
    for (const k in map) {
      prevActions[k] = !!currActions[k];
      currActions[k] = !!map[k];
    }
    this._gp = gp;
  }

  function move(outVec2) {
    let sx = 0;
    let sy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) sx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) sx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) sy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) sy += 1;

    if (touchState.active) {
      sx += touchState.dx;
      sy += touchState.dy;
    }
    if (this._gp) {
      sx += this._gp.ax;
      sy += this._gp.ay;
    }

    const len = Math.hypot(sx, sy);
    if (len > 1) {
      sx /= len;
      sy /= len;
    }

    if (len < 0.05) {
      outVec2.set(0, 0);
      return outVec2;
    }

    // Transform screen-relative (sx, sy) to court XZ using camera yaw
    const cam = RENDERER.camera;
    const fwd = UTILS.v1;
    cam.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    // Right vector = fwd x up
    const rx = -fwd.z;
    const rz = fwd.x;

    // sy = -1 (W/Up) moves in fwd direction; sx = +1 (D/Right) moves in right direction
    const wx = rx * sx + fwd.x * (-sy);
    const wz = rz * sx + fwd.z * (-sy);
    outVec2.set(wx, wz);
    return outVec2;
  }

  const held = (act) => !!currActions[act];
  const pressed = (act) => !!currActions[act] && !prevActions[act];
  const released = (act) => !currActions[act] && !!prevActions[act];
  const anyKeyPressed = () => keys.size > 0;
  const consumeNewKeyPress = () => {
    const v = hasNewPress;
    hasNewPress = false;
    return v;
  };

  return {
    isTouch,
    touchRoot,
    update,
    move,
    held,
    pressed,
    released,
    anyKeyPressed,
    consumeNewKeyPress,
  };
})();
