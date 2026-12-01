const MAIN = (() => {
  const params = new URLSearchParams(window.location.search);
  const isAutoplay = params.get('autoplay') === '1';
  const qParam = parseInt(params.get('q') || '0', 10);

  let smoothedFps = 60;
  let lowFpsTimer = 0;
  let autoDowngraded = false;
  let lastTime = performance.now();
  let totalTime = 0;

  // Expose debug state on window.__game
  window.__game = {
    get state() { return GAME.getState(); },
    get score() { return [...GAME.getScore()]; },
    get quarter() { return GAME.getQuarter(); },
    get clock() { return Number(GAME.getClock().toFixed(2)); },
    get shotClock() { return Number(GAME.getShotClock().toFixed(2)); },
    get possession() { return GAME.getPossession(); },
    get fps() { return Math.round(smoothedFps); },
    get quality() { return RENDERER.getQuality(); },
    get teamStats() {
      const tms = GAME.getTeams();
      const pc = GAME.getPassCounts();
      const sum = (arr, passCount) => {
        const s = { pts: 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, pass: passCount };
        for (const p of arr) for (const k in p.stats) s[k] += p.stats[k];
        return s;
      };
      return { home: sum(tms[0], pc[0]), away: sum(tms[1], pc[1]) };
    },
  };

  function boot() {
    UI.setLoadProgress(25, '正在构建渲染器与球场木地板...');
    setTimeout(() => {
      UI.setLoadProgress(55, '正在布置球馆看台、观众与大屏幕...');
      setTimeout(() => {
        UI.setLoadProgress(85, '正在初始化球队阵容与 AI 系统...');
        if (isAutoplay) {
          AUDIO.setMuted(true);
          const qMin = qParam > 0 ? qParam : 1;
          GAME.startMatch(CONFIG.TEAMS[0], CONFIG.TEAMS[1], true, qMin);
        } else {
          GAME.setupMenuShowcase();
        }
        UI.setLoadProgress(100, '准备就绪！');
        requestAnimationFrame(loop);
      }, 60);
    }, 60);
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    totalTime += dt;

    if (dt > 0.0001) {
      const instFps = 1 / dt;
      smoothedFps = UTILS.lerp(smoothedFps, instFps, 0.08);
    }

    // Auto-quality downgrade if FPS < 40 for 5 consecutive seconds during live play
    if (!autoDowngraded && GAME.getState() === GAME.STATES.LIVE && RENDERER.getQuality() !== 'low') {
      if (smoothedFps < 40) {
        lowFpsTimer += dt;
        if (lowFpsTimer >= 5.0) {
          lowFpsTimer = 0;
          const nextQ = RENDERER.getQuality() === 'high' ? 'medium' : 'low';
          CONFIG.settings.quality = nextQ;
          CONFIG.saveSettings(CONFIG.settings);
          RENDERER.setQuality(nextQ);
          COURT.onQualityChange();
          ARENA.onQualityChange();
          UI.showToast('AUTO QUALITY', `帧率偏低，已自动切换为${nextQ === 'medium' ? '中' : '低'}画质`);
          if (nextQ === 'low') autoDowngraded = true;
        }
      } else {
        lowFpsTimer = 0;
      }
    }

    if (!REPLAY.isPlaying()) {
      GAME.update(dt);
    }
    REPLAY.update(dt);

    CAMERA.update(dt, REPLAY.isPlaying(), REPLAY.getOrbitAngle(), BALL.pos);
    UI.update(smoothedFps, dt);
    RENDERER.render(totalTime, dt, REPLAY.isPlaying());
  }

  boot();
})();
