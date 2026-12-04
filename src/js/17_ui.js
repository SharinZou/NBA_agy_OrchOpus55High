const UI = (() => {
  const el = (id) => document.getElementById(id);

  const loadScreen = el('loading-screen');
  const loadFill = el('load-bar-fill');
  const loadStatus = el('load-status');

  const mainMenu = el('main-menu');
  const teamSelect = el('team-select');
  const hud = el('hud');
  const toastEl = el('toast');
  const replayOverlay = el('replay-overlay');
  const pauseModal = el('pause-modal');
  const settingsModal = el('settings-modal');
  const controlsModal = el('controls-modal');
  const boxscoreModal = el('boxscore-modal');

  const sbHomeColor = el('sb-home-color');
  const sbHomeAbbr = el('sb-home-abbr');
  const sbHomePoss = el('sb-home-poss');
  const sbHomeScore = el('sb-home-score');
  const sbAwayColor = el('sb-away-color');
  const sbAwayAbbr = el('sb-away-abbr');
  const sbAwayPoss = el('sb-away-poss');
  const sbAwayScore = el('sb-away-score');
  const sbQuarter = el('sb-quarter');
  const sbClock = el('sb-clock');
  const sbShotClock = el('sb-shotclock');

  const playerTag = el('player-tag');
  const ptName = el('pt-name');
  const ptStaminaFill = el('pt-stamina-fill');
  const shotMeter = el('shot-meter');
  const smGreenZone = el('sm-green-zone');
  const smFill = el('sm-fill');
  const shotFeedback = el('shot-feedback');
  const commBox = el('commentary-box');
  const fpsBadge = el('fps-badge');

  let homeIdx = 0;
  let awayIdx = 1;
  let settingsReturnTarget = 'menu';
  let controlsReturnTarget = 'menu';
  const urlParams = new URLSearchParams(window.location.search);
  const isAutoplayUrl = urlParams.get('autoplay') === '1';
  const isInspectUrl = !!urlParams.get('inspect');
  let showFps = isAutoplayUrl;
  if (showFps) fpsBadge.classList.remove('hidden');

  const replayStinger = el('replay-stinger');
  const replaySpeedBadge = el('replay-speed-badge');
  const replayCaption = el('replay-caption');
  const rcPlayer = el('rc-player');
  const rcEvent = el('rc-event');

  let simDebugEl = null;
  let simDebugTimer = 0;
  if (isAutoplayUrl) {
    const hintEl = el('hud-controls-hint');
    if (hintEl) hintEl.classList.add('hidden');
    simDebugEl = document.createElement('div');
    simDebugEl.id = 'sim-debug';
    simDebugEl.style.cssText = 'position:fixed;top:12px;right:14px;padding:6px 10px;background:rgba(0,0,0,0.78);color:#e2e8f0;font-family:monospace;font-size:12px;border-radius:4px;z-index:50;pointer-events:none;white-space:nowrap;';
    el('ui-root').appendChild(simDebugEl);
  }

  function sumTeamStats(teamPlayers) {
    const t = { pts: 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0 };
    for (const p of teamPlayers) {
      for (const k in t) t[k] += p.stats[k];
    }
    return t;
  }

  const COMMENTARY = {
    score: [
      (d) => `#${d.shooter?.data.num ?? 0} ${d.shooter?.data.name ?? '球员'} 稳健中投命中！`,
      (d) => `${d.team.zh} 流畅配合，${d.shooter?.data.name ?? '球员'} 轻松得分！`,
    ],
    three: [
      (d) => `#${d.shooter?.data.num ?? 0} ${d.shooter?.data.name ?? '球员'} 外线张手三分——命中！`,
      (d) => `超远三分穿针！${d.shooter?.data.name ?? '射手'} 手感火热！`,
    ],
    dunk: [
      (d) => `#${d.shooter?.data.num ?? 0} ${d.shooter?.data.name ?? '球员'} 腾空而起，单臂劈扣炸框！`,
      (d) => `势不可挡的暴扣！${d.team.zh} 彻底点燃全场！`,
    ],
    block: [
      (d) => `#${d.player?.data.num ?? 0} ${d.player?.data.name ?? '内线'} 送出遮天蔽日的大帽！`,
    ],
    steal: [
      (d) => `${d.player?.data.name ?? '防守者'} 敏锐抢断，直接发动反击！`,
    ],
    ankle: [
      (d) => `${d.player?.data.name ?? '控卫'} 连续变向直接晃倒防守者！`,
    ],
    rebound: [
      (d) => `${d.player?.data.name ?? '球员'} 高高跃起拿下${d.off ? '关键前场' : '后场'}篮板！`,
    ],
    tipoff: [
      (d) => `跳球结束，${d.team.zh} 率先获得球权！`,
    ],
    oob: [
      (d) => (d.player ? `#${d.player.data.num} ${d.player.data.name} 踩线出界，球权交换！` : '球出界，球权交换！'),
    ],
  };

  function setLoadProgress(pct, msg) {
    loadFill.style.width = `${pct}%`;
    if (msg) loadStatus.textContent = msg;
    if (pct >= 100) {
      setTimeout(() => {
        loadScreen.classList.add('fade-out');
        setTimeout(() => loadScreen.classList.add('hidden'), 500);
      }, 220);
    }
  }

  function showToast(en, zh) {
    toastEl.innerHTML = `<div class="toast-inner"><div class="toast-en">${en}</div><div class="toast-zh">${zh}</div></div>`;
  }

  function addCommentary(type, data) {
    const list = COMMENTARY[type];
    if (!list) return;
    const text = list[Math.floor(Math.random() * list.length)](data || {});
    const line = document.createElement('div');
    line.className = 'comm-line';
    line.textContent = text;
    commBox.appendChild(line);
    while (commBox.children.length > 4) {
      commBox.removeChild(commBox.firstChild);
    }
  }

  function showShotFeedback(info) {
    const p = GAME.getControlledPlayer();
    if (!p) return;
    const v = UTILS.v1.set(p.x, p.y + 2.5, p.z).project(RENDERER.camera);
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    shotFeedback.style.left = `${sx}px`;
    shotFeedback.style.top = `${sy}px`;
    shotFeedback.style.color = info.color;
    shotFeedback.textContent = info.label;
    shotFeedback.classList.remove('hidden');
    // Restart CSS animation
    shotFeedback.style.animation = 'none';
    void shotFeedback.offsetWidth;
    shotFeedback.style.animation = '';
    setTimeout(() => shotFeedback.classList.add('hidden'), 1050);
  }

  function renderTeamCard(cardEl, teamIdx, isHome) {
    const t = CONFIG.TEAMS[teamIdx];
    cardEl.style.setProperty('--team-primary', t.primary);
    cardEl.style.setProperty('--team-secondary', t.secondary);
    cardEl.style.setProperty('--team-text', t.text);

    const rosterHtml = t.roster
      .map(
        (p) =>
          `<div class="roster-row"><span><span class="roster-pos">${p.pos}</span>#${p.num} ${p.name}</span><span>OVR ${p.ovr}</span></div>`
      )
      .join('');

    cardEl.innerHTML = `
      <div class="team-card-bg"></div>
      <div class="team-side-tag">${isHome ? 'HOME · 玩家控制 (主场)' : 'AWAY · CPU 对手 (客场)'}</div>
      <div class="team-switcher">
        <button class="arrow-btn" data-dir="-1">‹</button>
        <div class="team-identity">
          <div class="team-abbr-badge">${t.id}</div>
          <div class="team-fullname">${t.zh} · ${t.city} ${t.name}</div>
          <div class="team-ovr">OVR ${t.ovr}</div>
        </div>
        <button class="arrow-btn" data-dir="1">›</button>
      </div>
      <div class="stat-bars">
        <div class="stat-bar-row"><span class="stat-bar-label">进攻</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${t.offense}%"></div></div><span>${t.offense}</span></div>
        <div class="stat-bar-row"><span class="stat-bar-label">防守</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${t.defense}%"></div></div><span>${t.defense}</span></div>
        <div class="stat-bar-row"><span class="stat-bar-label">速度</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${t.pace}%"></div></div><span>${t.pace}</span></div>
      </div>
      <div class="roster-list">${rosterHtml}</div>
    `;

    cardEl.querySelectorAll('.arrow-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = parseInt(btn.dataset.dir, 10);
        if (isHome) {
          homeIdx = (homeIdx + d + CONFIG.TEAMS.length) % CONFIG.TEAMS.length;
          if (homeIdx === awayIdx) homeIdx = (homeIdx + d + CONFIG.TEAMS.length) % CONFIG.TEAMS.length;
          COURT.setHomeTeam(CONFIG.TEAMS[homeIdx]);
          ARENA.setHomeTeam(CONFIG.TEAMS[homeIdx]);
          renderTeamCard(el('card-home'), homeIdx, true);
        } else {
          awayIdx = (awayIdx + d + CONFIG.TEAMS.length) % CONFIG.TEAMS.length;
          if (awayIdx === homeIdx) awayIdx = (awayIdx + d + CONFIG.TEAMS.length) % CONFIG.TEAMS.length;
          renderTeamCard(el('card-away'), awayIdx, false);
        }
      });
    });
  }

  function renderBoxscore(state) {
    const hTeam = GAME.getHomeTeam();
    const aTeam = GAME.getAwayTeam();
    const sc = GAME.getScore();
    const teams = GAME.getTeams();

    const titleMap = {
      QUARTER_END: `第 ${GAME.getQuarter()} 节结束`,
      HALFTIME: 'HALFTIME · 中场休息',
      GAME_OVER: 'FINAL · 全场比赛结束',
    };
    el('box-title').textContent = titleMap[state] || 'MATCH STATS';
    el('box-score-summary').textContent = `${hTeam.zh} ${sc[0]}  :  ${sc[1]} ${aTeam.zh}`;

    const mvpEl = el('box-mvp');
    const menuBtn = el('btn-box-menu');
    const nextBtn = el('btn-box-next');

    if (state === GAME.STATES.GAME_OVER) {
      let bestP = null;
      let bestVal = -1;
      for (const p of GAME.getAllPlayers()) {
        const val = p.stats.pts + p.stats.reb + p.stats.ast + p.stats.stl + p.stats.blk;
        if (val > bestVal) {
          bestVal = val;
          bestP = p;
        }
      }
      const winTeam = sc[0] >= sc[1] ? hTeam : aTeam;
      mvpEl.innerHTML = `<strong>获胜球队：${winTeam.zh}</strong> &nbsp;|&nbsp; <strong>本场 MVP：</strong>#${bestP.data.num} ${bestP.data.name} (${bestP.stats.pts}分 ${bestP.stats.reb}板 ${bestP.stats.ast}助)`;
      mvpEl.classList.remove('hidden');
      menuBtn.classList.remove('hidden');
      nextBtn.textContent = '再来一场';
    } else {
      mvpEl.classList.add('hidden');
      menuBtn.classList.add('hidden');
      nextBtn.textContent = '继续下一节';
    }

    const buildTable = (team, players) => {
      const tot = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0 };
      const rows = players
        .map((p) => {
          const s = p.stats;
          for (const k in tot) tot[k] += s[k];
          return `<tr><td>#${p.data.num} ${p.data.name}</td><td>${s.pts}</td><td>${s.reb}</td><td>${s.ast}</td><td>${s.stl}</td><td>${s.blk}</td><td>${s.fgm}/${s.fga}</td><td>${s.tpm}/${s.tpa}</td></tr>`;
        })
        .join('');
      return `
        <div>
          <div style="font-weight:700;margin-bottom:6px;color:${team.secondary}">${team.zh} (${team.id})</div>
          <table class="box-table">
            <thead><tr><th>球员</th><th>得分</th><th>篮板</th><th>助攻</th><th>抢断</th><th>盖帽</th><th>投篮</th><th>三分</th></tr></thead>
            <tbody>${rows}
              <tr style="font-weight:700;color:#f5b82e;"><td>全队合计</td><td>${tot.pts}</td><td>${tot.reb}</td><td>${tot.ast}</td><td>${tot.stl}</td><td>${tot.blk}</td><td>${tot.fgm}/${tot.fga}</td><td>${tot.tpm}/${tot.tpa}</td></tr>
            </tbody>
          </table>
        </div>
      `;
    };
    el('box-tables').innerHTML = buildTable(hTeam, teams[0]) + buildTable(aTeam, teams[1]);
  }

  function syncSettingsUI() {
    el('set-quality').value = CONFIG.settings.quality;
    el('set-camera').value = CONFIG.settings.camera;
    el('set-volume').value = String(CONFIG.settings.volume);
    el('set-replay').value = CONFIG.settings.replayMode || 'all';
    el('sel-difficulty').value = CONFIG.settings.difficulty;
    el('sel-quarter').value = String(CONFIG.settings.quarterMin);
  }

  function showReplay(info) {
    const teamColor = info && info.team ? info.team.primary : '#f59e0b';
    replayOverlay.style.setProperty('--team-color', teamColor);
    if (rcPlayer) {
      rcPlayer.textContent = info && info.shooter
        ? `#${info.shooter.data.num} ${info.shooter.data.name.toUpperCase()}`
        : (info && info.team ? info.team.zh : 'HOOPS LEGENDS');
    }
    if (rcEvent) {
      rcEvent.textContent = !info
        ? '精彩进球'
        : info.isBuzzer
          ? '压哨绝杀'
          : info.wasDunk
            ? '暴扣'
            : info.isThree
              ? '三分命中'
              : info.isLayup
                ? '上篮得分'
                : '中投命中';
    }
    replayOverlay.classList.remove('hidden');
    if (replayStinger) {
      replayStinger.classList.remove('active');
      void replayStinger.offsetWidth;
      replayStinger.classList.add('active');
    }
    if (replayCaption) {
      replayCaption.style.animation = 'none';
      void replayCaption.offsetWidth;
      replayCaption.style.animation = '';
    }
  }

  function hideReplay() {
    if (replayStinger) replayStinger.classList.remove('active');
    replayOverlay.classList.add('hidden');
  }

  function setReplaySpeed(x) {
    if (replaySpeedBadge) {
      replaySpeedBadge.textContent = `x${Math.max(0.05, x).toFixed(2)}`;
    }
  }

  function syncPanelsToState(state) {
    const S = GAME.STATES;
    mainMenu.classList.toggle('hidden', state !== S.MENU || isInspectUrl);
    hud.classList.toggle('hidden', state === S.MENU || state === S.PAUSED || state === S.REPLAY);
    pauseModal.classList.toggle('hidden', state !== S.PAUSED);
    replayOverlay.classList.toggle('hidden', state !== S.REPLAY);

    const showBox = state === S.QUARTER_END || state === S.HALFTIME || state === S.GAME_OVER;
    boxscoreModal.classList.toggle('hidden', !showBox);
    if (showBox) renderBoxscore(state);

    if (INPUT.touchRoot) {
      const showTouch = INPUT.isTouch && !GAME.isAutoplay() && (state === S.LIVE || state === S.INBOUND);
      INPUT.touchRoot.classList.toggle('hidden', !showTouch);
    }

    if (state !== S.MENU) teamSelect.classList.add('hidden');
  }

  // Wire UI Events
  el('btn-quick-play').addEventListener('click', () => {
    AUDIO.unlock();
    mainMenu.classList.add('hidden');
    teamSelect.classList.remove('hidden');
    renderTeamCard(el('card-home'), homeIdx, true);
    renderTeamCard(el('card-away'), awayIdx, false);
  });

  el('btn-back-menu').addEventListener('click', () => {
    teamSelect.classList.add('hidden');
    mainMenu.classList.remove('hidden');
  });

  el('btn-start-match').addEventListener('click', () => {
    AUDIO.unlock();
    CONFIG.settings.difficulty = el('sel-difficulty').value;
    CONFIG.settings.quarterMin = parseInt(el('sel-quarter').value, 10);
    CONFIG.saveSettings(CONFIG.settings);
    teamSelect.classList.add('hidden');
    commBox.innerHTML = '';
    GAME.startMatch(CONFIG.TEAMS[homeIdx], CONFIG.TEAMS[awayIdx], false);
  });

  el('btn-controls').addEventListener('click', () => {
    controlsReturnTarget = 'menu';
    controlsModal.classList.remove('hidden');
  });
  el('btn-pause-controls').addEventListener('click', () => {
    controlsReturnTarget = 'pause';
    pauseModal.classList.add('hidden');
    controlsModal.classList.remove('hidden');
  });
  el('btn-close-controls').addEventListener('click', () => {
    controlsModal.classList.add('hidden');
    if (controlsReturnTarget === 'pause') pauseModal.classList.remove('hidden');
  });

  el('btn-settings').addEventListener('click', () => {
    settingsReturnTarget = 'menu';
    syncSettingsUI();
    settingsModal.classList.remove('hidden');
  });
  el('btn-pause-settings').addEventListener('click', () => {
    settingsReturnTarget = 'pause';
    syncSettingsUI();
    pauseModal.classList.add('hidden');
    settingsModal.classList.remove('hidden');
  });
  el('btn-close-settings').addEventListener('click', () => {
    const newQ = el('set-quality').value;
    if (newQ !== CONFIG.settings.quality) {
      CONFIG.settings.quality = newQ;
      RENDERER.setQuality(newQ);
      COURT.onQualityChange();
      ARENA.onQualityChange();
    }
    CONFIG.settings.camera = el('set-camera').value;
    CONFIG.settings.volume = parseFloat(el('set-volume').value);
    CONFIG.settings.replayMode = el('set-replay').value;
    AUDIO.setVolume(CONFIG.settings.volume);
    CONFIG.saveSettings(CONFIG.settings);

    settingsModal.classList.add('hidden');
    if (settingsReturnTarget === 'pause') pauseModal.classList.remove('hidden');
  });

  el('btn-resume').addEventListener('click', () => GAME.resume());
  el('btn-quit-menu').addEventListener('click', () => {
    pauseModal.classList.add('hidden');
    GAME.setupMenuShowcase();
  });

  el('btn-box-next').addEventListener('click', () => {
    if (GAME.getState() === GAME.STATES.GAME_OVER) {
      commBox.innerHTML = '';
      GAME.startMatch(GAME.getHomeTeam(), GAME.getAwayTeam(), false);
    } else {
      GAME.startNextQuarter();
    }
  });
  el('btn-box-menu').addEventListener('click', () => {
    boxscoreModal.classList.add('hidden');
    GAME.setupMenuShowcase();
  });

  // Connect GAME callbacks
  GAME.callbacks.onToast = showToast;
  GAME.callbacks.onCommentary = addCommentary;
  GAME.callbacks.onShotFeedback = showShotFeedback;
  GAME.callbacks.onStateChange = syncPanelsToState;
  GAME.callbacks.onReplayTrigger = (info) => REPLAY.start(info);
  GAME.callbacks.onScoreEffect = (wasDunk, shooter) => {
    if (wasDunk && shooter) {
      CAMERA.triggerShake(0.38, 0.42);
      CAMERA.triggerDunkZoom(Math.sign(shooter.x || 1) * CONFIG.RIM_X);
    }
  };

  function update(fps, dt = 0.016) {
    if (INPUT.pressed('fps')) {
      showFps = !showFps;
      fpsBadge.classList.toggle('hidden', !showFps);
    }
    if (showFps) {
      fpsBadge.textContent = `${Math.round(fps)} FPS · ${RENDERER.getQuality().toUpperCase()}`;
    }

    if (simDebugEl) {
      simDebugTimer += dt;
      if (simDebugTimer >= 0.25) {
        simDebugTimer = 0;
        const tms = GAME.getTeams();
        const pc = GAME.getPassCounts();
        const hTeam = GAME.getHomeTeam();
        const aTeam = GAME.getAwayTeam();
        if (tms[0].length === 5 && tms[1].length === 5) {
          const ht = sumTeamStats(tms[0]);
          const at = sumTeamStats(tms[1]);
          const q = GAME.getQuarter();
          const clk = UTILS.fmtClock(GAME.getClock());
          simDebugEl.textContent = `SIM x${GAME.getSimSpeed()} | Q${q} ${clk} | ${hTeam.id}: PTS ${ht.pts} FGA ${ht.fga} FGM ${ht.fgm} 3PA ${ht.tpa} STL ${ht.stl} TO ${ht.to} PASS ${pc[0]} | ${aTeam.id}: PTS ${at.pts} FGA ${at.fga} FGM ${at.fgm} 3PA ${at.tpa} STL ${at.stl} TO ${at.to} PASS ${pc[1]} | OOB ${GAME.getOobCount()}`;
        }
      }
    }

    const gState = GAME.getState();
    if (gState === GAME.STATES.MENU || gState === GAME.STATES.PAUSED) return;

    // Scoreboard bar
    const hTeam = GAME.getHomeTeam();
    const aTeam = GAME.getAwayTeam();
    const sc = GAME.getScore();
    const poss = GAME.getPossession();

    sbHomeColor.style.background = hTeam.primary;
    sbHomeAbbr.textContent = hTeam.id;
    sbHomeScore.textContent = sc[0];
    sbHomePoss.classList.toggle('active', poss === 0);

    sbAwayColor.style.background = aTeam.primary;
    sbAwayAbbr.textContent = aTeam.id;
    sbAwayScore.textContent = sc[1];
    sbAwayPoss.classList.toggle('active', poss === 1);

    const q = GAME.getQuarter();
    sbQuarter.textContent = q <= 4 ? `Q${q}` : `OT${q - 4}`;
    sbClock.textContent = UTILS.fmtClock(GAME.getClock());

    const scVal = Math.ceil(GAME.getShotClock());
    sbShotClock.textContent = String(Math.max(0, scVal)).padStart(2, '0');
    sbShotClock.classList.toggle('urgent', scVal <= 5);

    // Controlled player tag & shot meter
    const cp = GAME.getControlledPlayer();
    if (cp && (gState === GAME.STATES.LIVE || gState === GAME.STATES.INBOUND)) {
      const proj = UTILS.v1.set(cp.x, cp.y + 2.38, cp.z).project(RENDERER.camera);
      if (proj.z < 1) {
        const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        playerTag.classList.remove('hidden');
        playerTag.style.left = `${sx}px`;
        playerTag.style.top = `${sy}px`;
        ptName.textContent = `#${cp.data.num} ${cp.data.name}`;
        ptStaminaFill.style.width = `${cp.stamina}%`;

        if (GAME.isChargingShot()) {
          const gw = CONFIG.DIFFICULTY[CONFIG.settings.difficulty].greenWidth * 100;
          smGreenZone.style.height = `${gw}%`;
          smGreenZone.style.bottom = `${79 - gw / 2}%`;
          smFill.style.height = `${UTILS.clamp(GAME.getShotCharge() * 100, 0, 100)}%`;
          shotMeter.style.left = `${sx}px`;
          shotMeter.style.top = `${sy + 26}px`;
          shotMeter.classList.remove('hidden');
        } else {
          shotMeter.classList.add('hidden');
        }
      } else {
        playerTag.classList.add('hidden');
        shotMeter.classList.add('hidden');
      }
    } else {
      playerTag.classList.add('hidden');
      shotMeter.classList.add('hidden');
    }
  }

  syncSettingsUI();

  return { setLoadProgress, showToast, showReplay, hideReplay, setReplaySpeed, update, syncPanelsToState };
})();
