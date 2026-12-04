const GAME = (() => {
  const STATES = {
    MENU: 'MENU',
    INTRO: 'INTRO',
    TIPOFF: 'TIPOFF',
    LIVE: 'LIVE',
    DEADBALL: 'DEADBALL',
    INBOUND: 'INBOUND',
    QUARTER_END: 'QUARTER_END',
    HALFTIME: 'HALFTIME',
    GAME_OVER: 'GAME_OVER',
    PAUSED: 'PAUSED',
    REPLAY: 'REPLAY',
  };

  let state = STATES.MENU;
  let prevStateBeforePause = STATES.LIVE;
  let homeTeam = CONFIG.TEAMS[0];
  let awayTeam = CONFIG.TEAMS[1];
  let teams = [[], []]; // [homePlayers, awayPlayers]
  let allPlayers = [];
  let score = [0, 0];
  let quarter = 1;
  let matchQuarterMin = 2;
  let clock = 120;
  let shotClock = 24;
  let possession = 0; // 0 = home, 1 = away
  let controlledPlayer = null;
  let autoplay = false;
  let stateTimer = 0;
  let tipoffTossed = false;

  // Slow-motion & shot timing
  let timeScale = 1.0;
  let slowMoTimer = 0;
  let shotElapsed = 0;
  let chargingShot = false;
  let shotCharge = 0;

  // Inbound state
  let inboundTeam = 0;
  let inboundPos = { x: -CONFIG.HALF_LEN - 0.45, z: 0 };
  let inbounder = null;
  let inboundReceiver = null;
  let inboundPassFired = false;

  // Jumbotron banner
  let jumbotronBanner = 'HOOPS LEGENDS · NBA ARENA';
  let bannerTimer = 0;

  const SIM_SPEED = UTILS.clamp(parseFloat(new URLSearchParams(location.search).get('speed') || '1') || 1, 1, 6);
  let lastPossSeen = -1;
  let passCounts = [0, 0];
  let oobCount = 0;
  let pendingReplay = null;
  let pendingReplayDelay = 0;
  let lastReplaySimTime = -99;

  // Out-of-bounds floor marker ring (reused)
  const oobMarkerMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const oobMarker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.50, 32), oobMarkerMat);
  oobMarker.rotation.x = -Math.PI / 2;
  oobMarker.position.y = 0.025;
  RENDERER.scene.add(oobMarker);
  let oobMarkerTimer = 0;

  const teamAIs = [new AI.TeamAI(), new AI.TeamAI()];
  const callbacks = {
    onToast: null,
    onCommentary: null,
    onShotFeedback: null,
    onStateChange: null,
    onReplayTrigger: null,
    onScoreEffect: null,
  };

  function getAttackDir(teamIdx) {
    // Home attacks +x in Q1-Q2, -x in Q3-Q4
    const firstHalf = quarter <= 2;
    return teamIdx === 0 ? (firstHalf ? 1 : -1) : (firstHalf ? -1 : 1);
  }

  function clearPlayers() {
    for (const p of allPlayers) {
      RENDERER.scene.remove(p.model.root);
    }
    teams = [[], []];
    allPlayers = [];
    controlledPlayer = null;
  }

  function spawnTeams(hTeam, aTeam) {
    clearPlayers();
    homeTeam = hTeam;
    awayTeam = aTeam;
    COURT.setHomeTeam(homeTeam);
    ARENA.setHomeTeam(homeTeam);

    for (let i = 0; i < 5; i++) {
      const hp = new PLAYER_LOGIC.Player(0, homeTeam, homeTeam.roster[i], true);
      const ap = new PLAYER_LOGIC.Player(1, awayTeam, awayTeam.roster[i], false);
      teams[0].push(hp);
      teams[1].push(ap);
      allPlayers.push(hp, ap);
    }
    controlledPlayer = autoplay ? null : teams[0][0];
    if (typeof REPLAY !== 'undefined' && REPLAY.reset) REPLAY.reset();
  }

  function placeTipoffFormation() {
    const spotsHome = [
      [-5.2, 0], [-4.2, 4.2], [-4.2, -4.2], [-2.5, -2.5], [-0.95, 0],
    ];
    const spotsAway = [
      [5.2, 0], [4.2, -4.2], [4.2, 4.2], [2.5, 2.5], [0.95, 0],
    ];
    for (let i = 0; i < 5; i++) {
      teams[0][i].setPosition(spotsHome[i][0], spotsHome[i][1], Math.PI / 2);
      teams[1][i].setPosition(spotsAway[i][0], spotsAway[i][1], -Math.PI / 2);
    }
    BALL.setHolder(null);
    BALL.pos.set(0, 1.4, 0);
    BALL.vel.set(0, 0, 0);
    tipoffTossed = false;
  }

  function setBanner(txt, dur = 3.5) {
    jumbotronBanner = txt;
    bannerTimer = dur;
  }

  function emitToast(en, zh) {
    setBanner(`${en} · ${zh}`, 3.5);
    if (callbacks.onToast) callbacks.onToast(en, zh);
  }

  function emitComm(type, data) {
    if (callbacks.onCommentary) callbacks.onCommentary(type, data);
  }

  function triggerSlowMo(scale = 0.35, duration = 0.7) {
    timeScale = scale;
    slowMoTimer = duration;
  }

  function setState(next) {
    state = next;
    if (callbacks.onStateChange) callbacks.onStateChange(next);
  }

  function startMatch(hTeam, aTeam, isAutoplay = false, quarterMinutes = null) {
    autoplay = isAutoplay;
    matchQuarterMin = quarterMinutes || CONFIG.settings.quarterMin || 2;
    spawnTeams(hTeam, aTeam);
    score = [0, 0];
    quarter = 1;
    clock = matchQuarterMin * 60;
    shotClock = 24;
    possession = 0;
    lastPossSeen = -1;
    passCounts = [0, 0];
    oobCount = 0;
    pendingReplay = null;
    pendingReplayDelay = 0;
    lastReplaySimTime = -99;
    oobMarkerTimer = 0;
    oobMarkerMat.opacity = 0;
    chargingShot = false;
    shotCharge = 0;
    ARENA.setConfetti(false);
    placeTipoffFormation();
    stateTimer = autoplay ? 0.4 : 3.8;
    setState(autoplay ? STATES.TIPOFF : STATES.INTRO);
  }

  function setupMenuShowcase() {
    spawnTeams(CONFIG.TEAMS[0], CONFIG.TEAMS[1]);
    placeTipoffFormation();
    BALL.pos.set(0, 1.2, 0);
    setState(STATES.MENU);
  }

  function beginInbound(teamIdx, x, z) {
    possession = teamIdx;
    teamAIs[teamIdx].resetPossession();
    lastPossSeen = teamIdx;
    inboundTeam = teamIdx;
    const defDir = -getAttackDir(teamIdx);
    const atkDir = getAttackDir(teamIdx);
    const isSideline = z !== null && Math.abs(z) > CONFIG.HALF_WID;

    let ix, iz, recX, recZ;
    if (isSideline) {
      const zSign = Math.sign(z);
      ix = UTILS.clamp(x !== null ? x : 0, -(CONFIG.HALF_LEN - 1.0), CONFIG.HALF_LEN - 1.0);
      iz = zSign * (CONFIG.HALF_WID + 0.42);
      recX = UTILS.clamp(ix + atkDir * 1.5, -(CONFIG.HALF_LEN - 1.2), CONFIG.HALF_LEN - 1.2);
      recZ = zSign * (CONFIG.HALF_WID - 2.0);
    } else {
      ix = x !== null ? x : defDir * (CONFIG.HALF_LEN + 0.42);
      iz = z !== null ? UTILS.clamp(z, -(CONFIG.HALF_WID - 0.6), CONFIG.HALF_WID - 0.6) : 0;
      recX = UTILS.clamp(ix + atkDir * 2.4, -(CONFIG.HALF_LEN - 1.2), CONFIG.HALF_LEN - 1.2);
      recZ = iz * 0.6;
    }
    inboundPos = { x: ix, z: iz };

    inbounder = teams[teamIdx][3]; // PF inbounds
    inboundReceiver = teams[teamIdx][0]; // PG receives
    inboundPassFired = false;

    inbounder.setPosition(ix, iz, Math.atan2(recX - ix, recZ - iz));
    inboundReceiver.setPosition(recX, recZ, Math.atan2(ix - recX, iz - recZ));

    // Place other teammates & defenders
    for (let i = 0; i < 5; i++) {
      const p = teams[teamIdx][i];
      if (p !== inbounder && p !== inboundReceiver) {
        const sp = AI.getOffensiveSpot(i, atkDir);
        p.setPosition(UTILS.lerp(sp.x, 0, 0.3), sp.z, Math.atan2(atkDir, 0));
      }
      const def = teams[1 - teamIdx][i];
      const spD = AI.getOffensiveSpot(i, -atkDir);
      def.setPosition(UTILS.lerp(spD.x, 0, 0.25), spD.z * 0.8, Math.atan2(-atkDir, 0));
    }

    BALL.setHolder(inbounder);
    shotClock = 24;
    stateTimer = 0.85;
    if (!autoplay) {
      controlledPlayer = teamIdx === 0 ? inboundReceiver : findClosestDefender(inboundReceiver.x, inboundReceiver.z, 0);
    }
    setState(STATES.INBOUND);
  }

  function findClosestDefender(tx, tz, teamIdx) {
    let best = teams[teamIdx][0];
    let bestD = 999;
    for (const p of teams[teamIdx]) {
      const d = Math.hypot(p.x - tx, p.z - tz);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function switchUserPlayer() {
    if (autoplay) return;
    if (possession === 0 && BALL.state.holder && BALL.state.holder.teamIndex === 0) {
      controlledPlayer = BALL.state.holder;
      return;
    }
    // Cycle / pick closest player to ball that isn't currently controlled
    let best = null;
    let bestD = 999;
    for (const p of teams[0]) {
      if (p === controlledPlayer) continue;
      const d = Math.hypot(p.x - BALL.pos.x, p.z - BALL.pos.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) controlledPlayer = best;
  }

  // Ball callbacks
  BALL.state.onScore = ({ hoopSign, shooter, isThree, swish, assistPlayer }) => {
    // Determine which team gets points based on hoopSign
    let scoringTeam = 0;
    if (getAttackDir(0) === hoopSign) scoringTeam = 0;
    else scoringTeam = 1;

    const pts = isThree ? 3 : 2;
    score[scoringTeam] += pts;

    if (shooter && shooter.teamIndex === scoringTeam) {
      shooter.stats.pts += pts;
      shooter.stats.fgm += 1;
      if (isThree) shooter.stats.tpm += 1;
      if (assistPlayer && assistPlayer !== shooter && assistPlayer.teamIndex === scoringTeam) {
        assistPlayer.stats.ast += 1;
      }
    }

    const isBuzzer = clock <= 0.6;
    const wasDunk = shooter && shooter.action === 'dunking';

    if (isBuzzer) {
      emitToast('BUZZER BEATER!', '压哨绝杀！');
      triggerSlowMo(0.35, 0.7);
    } else if (wasDunk) {
      emitToast('SLAM DUNK!', '惊天暴扣！');
    } else if (isThree) {
      emitToast('3 POINTER!', '三分命中！');
    } else if (swish) {
      emitToast('AND... SWISH!', '空心入网！');
    }

    emitComm(wasDunk ? 'dunk' : isThree ? 'three' : 'score', {
      shooter,
      team: scoringTeam === 0 ? homeTeam : awayTeam,
      swish,
    });

    AUDIO.crowd.swell(wasDunk || isThree || isBuzzer ? 1.0 : 0.75, 1.9);
    ARENA.setCrowdExcite(wasDunk || isThree || isBuzzer ? 1.0 : 0.75);
    ARENA.triggerCameraFlashes(wasDunk || isBuzzer ? 1.6 : 0.9);
    if (callbacks.onScoreEffect) callbacks.onScoreEffect(wasDunk, shooter);

    if (shooter) shooter.startAction('celebrating', 1.1);

    const scoreInfo = {
      shooter,
      hoopSign,
      wasDunk,
      isThree,
      isBuzzer,
      isLayup: !!(shooter && shooter.shotIsLayup),
      teamIdx: scoringTeam,
      team: scoringTeam === 0 ? homeTeam : awayTeam,
    };
    if (typeof REPLAY !== 'undefined' && REPLAY.markScore) {
      REPLAY.markScore(scoreInfo);
    }

    // Possession switches to conceded team (baseline inbound)
    possession = 1 - scoringTeam;
    inboundPos = null;

    const mode = CONFIG.settings.replayMode;
    const highlight = wasDunk || isThree || isBuzzer;
    const want = mode === 'all' || (mode === 'highlights' && highlight);
    const allowed = !autoplay || SIM_SPEED === 1;
    if (want && allowed && (totalSimTime - lastReplaySimTime > 5.0)) {
      pendingReplay = scoreInfo;
      pendingReplayDelay = 0.85;
    } else {
      pendingReplay = null;
    }
    stateTimer = pendingReplay ? Math.max(1.25, pendingReplayDelay + 0.3) : 1.25;
    setState(STATES.DEADBALL);
  };

  function callOutOfBounds(x, z, lastTeam, culprit) {
    if (state !== STATES.LIVE) return;
    AUDIO.whistle();
    oobCount += 1;
    const nextTeam = lastTeam === 0 ? 1 : 0;
    if (culprit) culprit.stats.to += 1;
    const nextAbbr = nextTeam === 0 ? homeTeam.id : awayTeam.id;
    emitToast('OUT OF BOUNDS', '出界 · 球权归 ' + nextAbbr);
    emitComm('oob', { player: culprit });

    let ix, iz;
    if (Math.abs(x) > CONFIG.HALF_LEN) {
      ix = Math.sign(x) * (CONFIG.HALF_LEN + 0.42);
      iz = UTILS.clamp(z, -(CONFIG.HALF_WID - 0.8), CONFIG.HALF_WID - 0.8);
    } else {
      iz = Math.sign(z || 1) * (CONFIG.HALF_WID + 0.42);
      ix = UTILS.clamp(x, -(CONFIG.HALF_LEN - 1.0), CONFIG.HALF_LEN - 1.0);
    }

    oobMarker.position.set(
      UTILS.clamp(x, -CONFIG.HALF_LEN, CONFIG.HALF_LEN),
      0.025,
      UTILS.clamp(z, -CONFIG.HALF_WID, CONFIG.HALF_WID)
    );
    oobMarkerTimer = 1.5;

    BALL.setHolder(null);
    BALL.vel.set(0, 0, 0);
    possession = nextTeam;
    inboundPos = { x: ix, z: iz };
    pendingReplay = null;
    stateTimer = 0.9;
    setState(STATES.DEADBALL);
  }

  BALL.state.onOutOfBounds = (bx, bz, lastTeam) => callOutOfBounds(bx, bz, lastTeam, null);

  function handleUserInput(dt) {
    if (autoplay || !controlledPlayer) return;

    if (INPUT.pressed('pause')) {
      prevStateBeforePause = state;
      setState(STATES.PAUSED);
      return;
    }

    if (state !== STATES.LIVE) {
      chargingShot = false;
      shotCharge = 0;
      return;
    }

    if (INPUT.pressed('switch')) {
      switchUserPlayer();
    }

    const mv = UTILS.v4;
    INPUT.move(mv);
    controlledPlayer.moveDirX = mv.x;
    controlledPlayer.moveDirZ = mv.y;
    controlledPlayer.wantsSprint = INPUT.held('sprint');
    controlledPlayer.defensiveStance = possession !== 0 && Math.hypot(mv.x, mv.y) < 0.2;
    controlledPlayer.lookTargetX = null;
    controlledPlayer.lookTargetZ = null;

    if (controlledPlayer.hasBall()) {
      // Hold J to charge shot, release to shoot
      if (INPUT.held('shoot') && controlledPlayer.action === 'locomotion') {
        chargingShot = true;
        shotCharge += dt * 1.35;
        if (shotCharge >= 1.0) {
          // Auto release if held past 100%
          const diffCfg = CONFIG.DIFFICULTY[CONFIG.settings.difficulty];
          const info = SHOT.evaluateTiming(1.0, diffCfg.greenWidth);
          chargingShot = false;
          shotCharge = 0;
          if (callbacks.onShotFeedback) callbacks.onShotFeedback(info);
          controlledPlayer.startShot(getAttackDir(0), teams[1], info);
        }
      } else if (chargingShot) {
        const diffCfg = CONFIG.DIFFICULTY[CONFIG.settings.difficulty];
        const info = SHOT.evaluateTiming(shotCharge, diffCfg.greenWidth);
        chargingShot = false;
        shotCharge = 0;
        if (callbacks.onShotFeedback) callbacks.onShotFeedback(info);
        controlledPlayer.startShot(getAttackDir(0), teams[1], info);
      }

      // Pass (K) toward move direction or openest teammate
      if (INPUT.pressed('pass') && controlledPlayer.action === 'locomotion') {
        let bestMate = null;
        let bestScore = -999;
        const aimX = Math.abs(mv.x) + Math.abs(mv.y) > 0.1 ? mv.x : Math.sin(controlledPlayer.facing);
        const aimZ = Math.abs(mv.x) + Math.abs(mv.y) > 0.1 ? mv.y : Math.cos(controlledPlayer.facing);
        const aimLen = Math.hypot(aimX, aimZ) || 1;
        for (const m of teams[0]) {
          if (m === controlledPlayer) continue;
          const dx = m.x - controlledPlayer.x;
          const dz = m.z - controlledPlayer.z;
          const d = Math.hypot(dx, dz) || 1;
          const align = (dx / d) * (aimX / aimLen) + (dz / d) * (aimZ / aimLen);
          const sc = align * 2.0 - d * 0.06;
          if (sc > bestScore) {
            bestScore = sc;
            bestMate = m;
          }
        }
        if (bestMate) {
          passCounts[0] += 1;
          controlledPlayer.startPass(bestMate, allPlayers, (interceptor) => {
            possession = 1;
            emitToast('STOLEN!', '抢断快攻！');
            emitComm('steal', { player: interceptor });
            switchUserPlayer();
          });
        }
      }

      // Dribble move (L)
      if (INPUT.pressed('dribble')) {
        controlledPlayer.triggerDribbleMove(teams[1], (handler) => {
          emitToast('ANKLE BREAKER!', '晃倒防守者！');
          emitComm('ankle', { player: handler });
          AUDIO.crowd.swell(0.85, 1.4);
        });
      }
    } else {
      chargingShot = false;
      shotCharge = 0;
      // Defense / Loose ball actions
      if (INPUT.pressed('block')) {
        controlledPlayer.startBlock();
      }
      if (INPUT.pressed('shoot')) {
        const handler = BALL.state.holder;
        controlledPlayer.startSteal(handler, (stealer) => {
          possession = 0;
          shotClock = 24;
          controlledPlayer = stealer;
          emitToast('STOLEN!', '精准抢断！');
          emitComm('steal', { player: stealer });
          AUDIO.crowd.swell(0.75, 1.3);
        });
      }
    }
  }

  function advanceQuarter() {
    if (quarter >= 4 && score[0] !== score[1]) {
      ARENA.setConfetti(true);
      AUDIO.crowd.swell(1.0, 3.0);
      setState(STATES.GAME_OVER);
      if (autoplay) stateTimer = 4.0;
      return;
    }
    if (quarter === 2) {
      ARENA.setConfetti(true);
      setState(STATES.HALFTIME);
    } else {
      setState(STATES.QUARTER_END);
    }
    if (autoplay) stateTimer = 2.0;
  }

  function startNextQuarter() {
    ARENA.setConfetti(false);
    quarter += 1;
    clock = (quarter > 4 ? 1 : matchQuarterMin) * 60;
    const inbounderTeam = quarter % 2 === 0 ? 1 : 0;
    beginInbound(inbounderTeam, null, 0);
  }

  function stepFixed(dt, totalTime) {
    if (state === STATES.REPLAY || state === STATES.PAUSED || state === STATES.MENU) {
      return;
    }
    if (state === STATES.QUARTER_END || state === STATES.HALFTIME) {
      if (autoplay) {
        stateTimer -= dt;
        if (stateTimer <= 0) startNextQuarter();
      }
      return;
    }
    if (state === STATES.GAME_OVER) {
      return;
    }

    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) jumbotronBanner = `${homeTeam.id} VS ${awayTeam.id} · NBA LIVE`;
    }

    if (state === STATES.INTRO) {
      stateTimer -= dt;
      if (stateTimer <= 0 || (!autoplay && INPUT.anyKeyPressed())) {
        stateTimer = 0.5;
        setState(STATES.TIPOFF);
      }
      return;
    }

    if (state === STATES.TIPOFF) {
      stateTimer -= dt;
      if (!tipoffTossed && stateTimer <= 0.1) {
        tipoffTossed = true;
        BALL.releaseFree(new THREE.Vector3((Math.random() - 0.5) * 0.8, 5.8, (Math.random() - 0.5) * 0.8), null, false);
        teams[0][4].startBlock();
        teams[1][4].startBlock();
      }
      BALL.update(dt, 'LIVE');
      for (const p of allPlayers) {
        p.update(dt, totalTime, allPlayers, teams[1 - p.teamIndex], false);
      }
      if (tipoffTossed && BALL.vel.y < 0 && BALL.pos.y < 3.1) {
        const winner = Math.random() < 0.52 ? 0 : 1;
        const pg = teams[winner][0];
        BALL.setHolder(pg);
        possession = winner;
        shotClock = 24;
        if (!autoplay) controlledPlayer = winner === 0 ? pg : findClosestDefender(pg.x, pg.z, 0);
        setState(STATES.LIVE);
        emitComm('tipoff', { team: winner === 0 ? homeTeam : awayTeam });
      }
      return;
    }

    if (state === STATES.DEADBALL) {
      stateTimer -= dt;
      BALL.update(dt, state);
      for (const p of allPlayers) {
        p.moveDirX = 0;
        p.moveDirZ = 0;
        p.update(dt, totalTime, allPlayers, teams[1 - p.teamIndex], false);
      }
      if (pendingReplay) {
        pendingReplayDelay -= dt;
        if (pendingReplayDelay <= 0) {
          const info = pendingReplay;
          pendingReplay = null;
          lastReplaySimTime = totalTime;
          if (callbacks.onReplayTrigger) callbacks.onReplayTrigger(info);
          return;
        }
      }
      if (stateTimer <= 0) {
        beginInbound(possession, inboundPos ? inboundPos.x : null, inboundPos ? inboundPos.z : null);
      }
      return;
    }

    if (state === STATES.INBOUND) {
      stateTimer -= dt;
      if (!inboundPassFired && stateTimer <= 0.25 && inbounder && inboundReceiver) {
        inboundPassFired = true;
        inbounder.startPass(inboundReceiver, allPlayers);
      }
      BALL.update(dt, state);
      if (BALL.state.mode === 'free' && BALL.state.isPass && BALL.state.passTarget) {
        const t = BALL.state.passTarget;
        if (Math.hypot(t.x - BALL.pos.x, t.z - BALL.pos.z) < 0.85) {
          BALL.setHolder(t);
          shotClock = 24;
          if (!autoplay) controlledPlayer = possession === 0 ? t : findClosestDefender(t.x, t.z, 0);
          setState(STATES.LIVE);
        }
      }
      for (const p of allPlayers) {
        p.moveDirX = 0;
        p.moveDirZ = 0;
        p.update(dt, totalTime, allPlayers, teams[1 - p.teamIndex], false);
      }
      if (stateTimer < -1.5) {
        // Safety fallback if inbound pass missed
        BALL.setHolder(inboundReceiver);
        shotClock = 24;
        setState(STATES.LIVE);
      }
      return;
    }

    // LIVE PLAY
    // Clocks
    if (!BALL.state.shotInFlight) {
      clock = Math.max(0, clock - dt);
      shotClock = Math.max(0, shotClock - dt);
    } else {
      clock = Math.max(0, clock - dt);
      shotElapsed += dt;
      if (shotElapsed > 4.0) {
        BALL.state.shotInFlight = false;
        BALL.state.shotPendingResult = false;
      }
    }

    if (clock <= 0 && (!BALL.state.shotInFlight || shotElapsed > 3.5)) {
      BALL.state.shotInFlight = false;
      BALL.state.shotPendingResult = false;
      AUDIO.buzzer();
      advanceQuarter();
      return;
    }

    if (shotClock <= 0 && !BALL.state.shotInFlight) {
      AUDIO.whistle();
      emitToast('SHOT CLOCK VIOLATION', '24秒进攻违例');
      if (BALL.state.holder) BALL.state.holder.stats.to += 1;
      possession = 1 - possession;
      inboundPos = null;
      BALL.setHolder(null);
      BALL.vel.set(0, 0, 0);
      stateTimer = 0.9;
      setState(STATES.DEADBALL);
      return;
    }

    if (possession !== lastPossSeen) {
      teamAIs[possession].resetPossession();
      lastPossSeen = possession;
    }

    // AI & Player Decisions
    const atkTeam = possession;
    const defTeam = 1 - possession;
    const atkDir = getAttackDir(atkTeam);
    const defRimX = atkDir * CONFIG.RIM_X;

    if (BALL.state.mode === 'held' && BALL.state.holder) {
      const holder = BALL.state.holder;
      if (holder.teamIndex !== possession) {
        possession = holder.teamIndex;
        shotClock = 24;
        teamAIs[possession].resetPossession();
        lastPossSeen = possession;
      }
      if (!autoplay && holder.teamIndex === 0) {
        controlledPlayer = holder;
      }

      teamAIs[atkTeam].updateOffense(
        teams[atkTeam],
        teams[defTeam],
        atkDir,
        shotClock,
        dt,
        controlledPlayer,
        (passer, mate) => {
          passCounts[passer.teamIndex] += 1;
          passer.startPass(mate, allPlayers, (interceptor) => {
            possession = interceptor.teamIndex;
            shotClock = 24;
            emitToast('STOLEN!', '传球被断！');
            emitComm('steal', { player: interceptor });
            if (!autoplay) controlledPlayer = possession === 0 ? interceptor : findClosestDefender(interceptor.x, interceptor.z, 0);
          });
        },
        (shooter) => {
          shooter.startShot(atkDir, teams[defTeam], null);
        },
        (handler) => {
          handler.triggerDribbleMove(teams[defTeam], (h) => {
            emitToast('ANKLE BREAKER!', '变向晃倒！');
            emitComm('ankle', { player: h });
          });
        }
      );

      teamAIs[defTeam].updateDefense(
        teams[defTeam],
        teams[atkTeam],
        defRimX,
        dt,
        controlledPlayer,
        holder,
        (d) => d.startBlock(),
        (d, h) => {
          d.startSteal(h, (stealer) => {
            possession = stealer.teamIndex;
            shotClock = 24;
            emitToast('STOLEN!', '抢断成功！');
            emitComm('steal', { player: stealer });
            if (!autoplay) controlledPlayer = possession === 0 ? stealer : findClosestDefender(stealer.x, stealer.z, 0);
          });
        }
      );
    } else {
      // Free ball: pass reception, block check, or rebound battle
      if (BALL.state.shotInFlight) {
        SHOT.checkBlock(BALL.pos, BALL.vel, shotElapsed, teams[defTeam], (blocker) => {
          emitToast('BLOCKED!', '火锅大帽！');
          emitComm('block', { player: blocker });
          triggerSlowMo(0.35, 0.65);
          AUDIO.crowd.swell(0.9, 1.5);
          ARENA.setCrowdExcite(0.85);
        });
      }

      if (BALL.state.isPass && BALL.state.passTarget) {
        const t = BALL.state.passTarget;
        const d = Math.hypot(t.x - BALL.pos.x, t.z - BALL.pos.z);
        if (d < 0.78 && BALL.pos.y < 2.4) {
          BALL.setHolder(t);
          if (!autoplay && t.teamIndex === 0) controlledPlayer = t;
        } else {
          // Move pass target slightly toward ball
          if (t !== controlledPlayer && t.action === 'locomotion') {
            t.moveDirX = (BALL.pos.x - t.x) / (d || 1);
            t.moveDirZ = (BALL.pos.z - t.z) / (d || 1);
          }
        }
      } else if (!BALL.state.shotPendingResult || BALL.vel.y < 0 || !BALL.state.shotInFlight) {
        // Rebound or loose ball pickup
        const canRebound = !BALL.state.shotPendingResult || BALL.pos.y < CONFIG.RIM_Y - 0.1;
        if (canRebound) {
          teamAIs[0].updateRebound(teams, controlledPlayer, (grabber) => {
            const prevPoss = possession;
            const wasShot = BALL.state.shotInFlight || BALL.state.touchedRim || BALL.state.shooter !== null;
            if (wasShot && BALL.state.shooter) {
              grabber.stats.reb += 1;
            }
            BALL.setHolder(grabber);
            teamAIs[grabber.teamIndex].resetPossession();
            lastPossSeen = grabber.teamIndex;
            BALL.state.shooter = null;
            possession = grabber.teamIndex;
            shotClock = grabber.teamIndex === prevPoss ? 14 : 24;
            if (!autoplay) {
              controlledPlayer = possession === 0 ? grabber : findClosestDefender(grabber.x, grabber.z, 0);
            }
            if (wasShot) emitComm('rebound', { player: grabber, off: grabber.teamIndex === prevPoss });
          });
        }
      }
    }

    // Update all 10 players
    for (const p of allPlayers) {
      p.update(
        dt,
        totalTime,
        allPlayers,
        teams[1 - p.teamIndex],
        true,
        (shooter, res) => {
          shotElapsed = 0;
          emitComm('shot', { shooter, three: res.three });
        },
        (dunker) => {
          triggerSlowMo(0.35, 0.7);
          RENDERER.triggerFlash(0.45);
          AUDIO.rimClank(dunker.x, 1.15);
        }
      );
    }

    // Ball-handler stepped out of bounds check (exempt while airborne or dunking)
    const h = BALL.state.holder;
    if (
      BALL.state.mode === 'held' && h && h.y <= 0.01 && h.action !== 'dunking' &&
      (Math.abs(h.x) + 0.1 > CONFIG.HALF_LEN || Math.abs(h.z) + 0.1 > CONFIG.HALF_WID)
    ) {
      callOutOfBounds(h.x, h.z, h.teamIndex, h);
      return;
    }

    BALL.update(dt, state);
    AUDIO.update(dt, possession === 1);
  }

  let acc = 0;
  const FIXED_DT = 1 / 120;
  let totalSimTime = 0;

  function update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    INPUT.update();

    if (oobMarkerTimer > 0) {
      oobMarkerTimer = Math.max(0, oobMarkerTimer - dt);
      const pulse = 0.55 + 0.45 * Math.sin(oobMarkerTimer * 18);
      oobMarkerMat.opacity = Math.min(1, oobMarkerTimer / 0.5) * pulse;
    } else {
      oobMarkerMat.opacity = 0;
    }

    if (state === STATES.PAUSED) {
      if (INPUT.pressed('pause')) setState(prevStateBeforePause);
      return;
    }

    if ((state === STATES.DEADBALL || state === STATES.INBOUND) && INPUT.pressed('replay')) {
      if (typeof REPLAY !== 'undefined' && REPLAY.start(null)) return;
    }

    for (const p of allPlayers) p.isUserControlled = (p === controlledPlayer);
    handleUserInput(dt);

    if (slowMoTimer > 0) {
      slowMoTimer -= dt;
      if (slowMoTimer <= 0) timeScale = 1.0;
    }

    const scaledDt = dt * timeScale * (autoplay ? SIM_SPEED : 1);
    acc += scaledDt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < 80) {
      totalSimTime += FIXED_DT;
      stepFixed(FIXED_DT, totalSimTime);
      acc -= FIXED_DT;
      steps++;
    }
    if (steps >= 80) acc = 0;

    if (state === STATES.MENU) {
      for (const p of allPlayers) {
        p.model.update(dt, 'idle', totalSimTime);
      }
    }

    if (
      typeof REPLAY !== 'undefined' && REPLAY.record &&
      (state === STATES.LIVE || state === STATES.DEADBALL || state === STATES.INBOUND)
    ) {
      REPLAY.record(steps * FIXED_DT);
    }

    // Update player highlight rings
    for (const p of allPlayers) {
      p.model.setHighlight(p === controlledPlayer, p.hasBall(), totalSimTime);
    }

    HOOPS.update(scaledDt, BALL.pos, BALL.vel, shotClock);
    ARENA.update(dt, totalSimTime, {
      homeAbbr: homeTeam.id,
      awayAbbr: awayTeam.id,
      homePrimary: homeTeam.primary,
      awayPrimary: awayTeam.primary,
      homeScore: score[0],
      awayScore: score[1],
      quarter,
      clock,
      banner: jumbotronBanner,
    });
  }

  return {
    STATES,
    callbacks,
    startMatch,
    setupMenuShowcase,
    startNextQuarter,
    update,
    setState,
    pause() {
      if (state === STATES.LIVE || state === STATES.INBOUND || state === STATES.DEADBALL) {
        prevStateBeforePause = state;
        setState(STATES.PAUSED);
      }
    },
    resume() {
      if (state === STATES.PAUSED) setState(prevStateBeforePause);
    },
    skipIntro() {
      if (state === STATES.INTRO) {
        stateTimer = 0.4;
        setState(STATES.TIPOFF);
      }
    },
    getState: () => state,
    getScore: () => score,
    getQuarter: () => quarter,
    getClock: () => clock,
    getShotClock: () => shotClock,
    getPossession: () => possession,
    getTeams: () => teams,
    getHomeTeam: () => homeTeam,
    getAwayTeam: () => awayTeam,
    getAllPlayers: () => allPlayers,
    getControlledPlayer: () => controlledPlayer,
    getShotCharge: () => (chargingShot ? shotCharge : 0),
    isChargingShot: () => chargingShot,
    isAutoplay: () => autoplay,
    getPrevState: () => prevStateBeforePause,
    getPassCounts: () => passCounts,
    getSimSpeed: () => (autoplay ? SIM_SPEED : 1),
    getOobCount: () => oobCount,
  };
})();
