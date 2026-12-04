const AI = (() => {
  // Base offensive spots relative to attacking hoop at +RIM_X (mirrored for -RIM_X)
  function getOffensiveSpot(posIdx, attackDir) {
    const rx = attackDir * CONFIG.RIM_X;
    switch (posIdx) {
      case 0: // PG: Top of key (8.0m)
        return { x: rx - attackDir * 8.0, z: 0 };
      case 1: // SG: Right wing 45° (7.6m)
        return { x: rx - attackDir * 5.4, z: 5.3 };
      case 2: // SF: Left wing 45° (7.6m)
        return { x: rx - attackDir * 5.4, z: -5.3 };
      case 3: // PF: Corner / High wing (6.9m)
        return { x: rx - attackDir * 3.6, z: -5.9 };
      case 4: // C: Low post (2.2m, z offset 1.5m)
      default:
        return { x: rx - attackDir * 2.2, z: 1.55 };
    }
  }

  function keepIn(p, margin = 0.9) {
    const maxX = CONFIG.HALF_LEN - margin;
    const maxZ = CONFIG.HALF_WID - margin;
    if (Math.abs(p.x) > maxX && p.moveDirX * Math.sign(p.x) > 0) p.moveDirX = 0;
    if (Math.abs(p.z) > maxZ && p.moveDirZ * Math.sign(p.z) > 0) p.moveDirZ = 0;
    const len = Math.hypot(p.moveDirX, p.moveDirZ);
    if (len > 1e-4) {
      p.moveDirX /= len;
      p.moveDirZ /= len;
    } else {
      p.moveDirX = 0;
      p.moveDirZ = 0;
    }
  }

  class TeamAI {
    constructor() {
      this.decisionTimer = 0;
      this.cutTimer = 3.5;
      this.cutterIdx = -1;
      this.cutDuration = 0;
      this.screenMode = false;
      this.aiStealCheckTimer = 0;
      this.aiBlockCheckTimer = 0;
      this.lastHandler = null;
      this.holdTimer = 0;
      this.passCount = 0;
      this.frontcourtTime = 0;
      this.plan = 'drive';
      this.spotX = 0;
      this.spotZ = 0;
      this.spotWait = 0;
    }

    resetPossession() {
      this.lastHandler = null;
      this.holdTimer = 0.4;
      this.passCount = 0;
      this.frontcourtTime = 0;
      this.decisionTimer = 0;
      this.plan = 'drive';
      this.spotWait = 0;
    }

    updateOffense(teamPlayers, defenders, attackDir, shotClock, dt, controlledPlayer, onPass, onShot, onDribble) {
      this.decisionTimer -= dt;
      this.cutTimer -= dt;
      if (this.cutDuration > 0) this.cutDuration -= dt;
      else this.cutterIdx = -1;

      const handler = teamPlayers.find((p) => p.hasBall()) || null;

      // Trigger off-ball cut or screen every 3-6s
      if (this.cutTimer <= 0 && handler) {
        this.cutTimer = 3.0 + Math.random() * 3.0;
        const candidates = [];
        for (let i = 0; i < 5; i++) {
          if (teamPlayers[i] !== handler && teamPlayers[i] !== controlledPlayer) candidates.push(i);
        }
        if (candidates.length > 0) {
          this.cutterIdx = candidates[Math.floor(Math.random() * candidates.length)];
          this.cutDuration = 2.0;
          this.screenMode = Math.random() < 0.35;
        }
      }

      const rimX = attackDir * CONFIG.RIM_X;

      // Position off-ball AI teammates
      for (let i = 0; i < 5; i++) {
        const p = teamPlayers[i];
        if (p === controlledPlayer || p === handler) continue;
        if (p.action !== 'locomotion') continue;

        let target = getOffensiveSpot(i, attackDir);
        if (i === this.cutterIdx && this.cutDuration > 0) {
          if (this.screenMode && handler) {
            // Screen near handler
            target = {
              x: handler.x + attackDir * 1.1,
              z: handler.z + (handler.z > 0 ? -0.9 : 0.9),
            };
          } else {
            // Backdoor / basket cut
            target = { x: rimX - attackDir * 1.4, z: (i % 2 === 0 ? -0.8 : 0.8) };
          }
        }

        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const dist = Math.hypot(dx, dz);
        p.defensiveStance = false;
        if (dist > 0.35) {
          p.moveDirX = dx / dist;
          p.moveDirZ = dz / dist;
          // Sprint in transition or during cuts
          p.wantsSprint = dist > 5.5 || (i === this.cutterIdx && !this.screenMode);
          p.lookTargetX = null;
          p.lookTargetZ = null;
        } else {
          p.moveDirX = 0;
          p.moveDirZ = 0;
          p.wantsSprint = false;
          p.lookTargetX = rimX;
          p.lookTargetZ = 0;
        }
      }

      // Ball handler AI (if not controlled by user)
      if (!handler || handler === controlledPlayer || handler.action !== 'locomotion') return;

      const diffCfg = CONFIG.DIFFICULTY[CONFIG.settings.difficulty];
      const distToRim = Math.hypot(handler.x - rimX, handler.z);

      // New-catch detection
      if (handler !== this.lastHandler) {
        if (this.lastHandler && this.lastHandler.teamIndex === handler.teamIndex) {
          this.passCount++;
        }
        this.lastHandler = handler;
        this.holdTimer = 0.25 + Math.random() * 0.5 + diffCfg.aiReaction * 0.4;
        this.spotWait = 0;
        const driveP = UTILS.clamp((handler.data.speed + handler.data.inside) / 200 - 0.35, 0.25, 0.65);
        if (Math.random() < driveP) {
          this.plan = 'drive';
        } else {
          this.plan = 'spot';
          const r = handler.data.three >= 80 ? 7.6 : 5.0;
          const ang = UTILS.clamp(Math.atan2(handler.z, (handler.x - rimX) * -attackDir), -1.25, 1.25);
          this.spotX = UTILS.clamp(rimX - attackDir * Math.cos(ang) * r, -(CONFIG.HALF_LEN - 1.0), CONFIG.HALF_LEN - 1.0);
          this.spotZ = UTILS.clamp(Math.sin(ang) * r, -6.6, 6.6);
        }
      }
      this.holdTimer -= dt;

      // Backcourt: advance cleanly past halfcourt
      if (handler.x * attackDir < 1.2) {
        const topSpot = getOffensiveSpot(0, attackDir);
        const dx = topSpot.x - handler.x;
        const dz = topSpot.z - handler.z;
        const d = Math.hypot(dx, dz) || 1;
        handler.moveDirX = dx / d;
        handler.moveDirZ = dz / d;
        keepIn(handler);
        handler.wantsSprint = true;
        handler.lookTargetX = null;
        handler.lookTargetZ = null;
        return;
      }

      this.frontcourtTime += dt;

      const underRim = distToRim < 1.4 || handler.x * attackDir > CONFIG.RIM_X - 0.3;
      if (underRim && shotClock > 2) {
        const stepX = rimX - attackDir * 2.3;
        const stepZ = (handler.z >= 0 ? 1 : -1) * 1.2;
        const dx = stepX - handler.x;
        const dz = stepZ - handler.z;
        const d = Math.hypot(dx, dz) || 1;
        handler.moveDirX = dx / d;
        handler.moveDirZ = dz / d;
        keepIn(handler);
        handler.wantsSprint = false;
        handler.lookTargetX = rimX;
        handler.lookTargetZ = 0;
        this.plan = 'drive';
        return;
      }

      // Nearest defender and front-block check (cheap per-step)
      let nearestDef = 99;
      let nearestDefObj = null;
      let frontBlocked = false;
      const toRimX = rimX - handler.x;
      const toRimZ = -handler.z;
      const toRimLen = Math.hypot(toRimX, toRimZ) || 1;

      for (const def of defenders) {
        const d = Math.hypot(def.x - handler.x, def.z - handler.z);
        if (d < nearestDef) {
          nearestDef = d;
          nearestDefObj = def;
        }
        const dot = (toRimX * (def.x - handler.x) + toRimZ * (def.z - handler.z)) / ((toRimLen * d) || 1);
        if (d < 1.9 && dot > 0.65) frontBlocked = true;
      }

      // Movement: spot-up or drive/steer around front defender
      if (this.plan === 'spot') {
        const sdx = this.spotX - handler.x;
        const sdz = this.spotZ - handler.z;
        const sDist = Math.hypot(sdx, sdz);
        if (sDist < 0.4) {
          handler.moveDirX = 0;
          handler.moveDirZ = 0;
          this.spotWait += dt;
        } else {
          handler.moveDirX = sdx / sDist;
          handler.moveDirZ = sdz / sDist;
          keepIn(handler);
        }
        handler.wantsSprint = sDist > 3.0;
        handler.lookTargetX = rimX;
        handler.lookTargetZ = 0;
        if (frontBlocked && this.spotWait > 1.2) {
          this.plan = 'drive';
        }
      } else {
        const gx = (rimX - attackDir * 1.0) - handler.x;
        const gz = handler.z * 0.3 - handler.z;
        const gLen = Math.hypot(gx, gz) || 1;
        const dirX = gx / gLen;
        const dirZ = gz / gLen;

        if (frontBlocked && nearestDefObj) {
          const perpX = -dirZ;
          const perpZ = dirX;
          const side = Math.sign((nearestDefObj.x - handler.x) * perpX + (nearestDefObj.z - handler.z) * perpZ);
          let s = side >= 0 ? -1 : 1;
          if (Math.abs(handler.z) > 5.5 && handler.z * (perpZ * s) > 0) {
            s = -s;
          }
          const mx = dirX * 0.55 + perpX * s * 0.85;
          const mz = dirZ * 0.55 + perpZ * s * 0.85;
          const mLen = Math.hypot(mx, mz) || 1;
          handler.moveDirX = mx / mLen;
          handler.moveDirZ = mz / mLen;
        } else {
          handler.moveDirX = dirX;
          handler.moveDirZ = dirZ;
        }
        keepIn(handler);
        handler.wantsSprint = distToRim < 7.5;
        handler.lookTargetX = rimX;
        handler.lookTargetZ = 0;
      }

      // Decision throttle
      if (this.decisionTimer > 0) return;
      this.decisionTimer = 0.12 + diffCfg.aiReaction * 0.5;

      // Quick layup / dunk in close range
      if (distToRim < 3.3 && !underRim && this.frontcourtTime > 0.3) {
        onShot(handler);
        return;
      }

      // Wait out catch hold timer
      if (this.holdTimer > 0) return;

      const quality = (p, defDist) => {
        const dRim = Math.hypot(p.x - rimX, p.z);
        const three = SHOT.isThreePointPos(p.x, p.z, attackDir);
        const rating = dRim < 3.2 ? p.data.inside : three ? p.data.three : p.data.mid;
        let q = (rating / 100) * UTILS.clamp((defDist - 0.5) / 1.5, 0.35, 1.2);
        if (dRim > 9.4) q *= 0.08;
        else if (dRim > 8.6) q *= 0.45;
        return q;
      };

      const laneRisk = (a, b) => {
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const abLen2 = abx * abx + abz * abz || 1;
        let minD = 99;
        for (const def of defenders) {
          const proj = UTILS.clamp(((def.x - a.x) * abx + (def.z - a.z) * abz) / abLen2, 0.15, 0.85);
          const cx = a.x + abx * proj;
          const cz = a.z + abz * proj;
          const d = Math.hypot(def.x - cx, def.z - cz);
          if (d < minD) minD = d;
        }
        return minD;
      };

      const myQ = quality(handler, nearestDef);
      let urgency = 0;
      if (this.frontcourtTime > 4) urgency += 0.15;
      if (this.frontcourtTime > 7) urgency += 0.30;
      if (shotClock < 7) urgency += 0.35;
      if (shotClock < 3) urgency += 1.0;

      // Shoot
      if (myQ + urgency >= 0.48 && (distToRim <= 9.4 || shotClock < 3)) {
        onShot(handler);
        return;
      }

      // Pass (max 2 passes per possession, avoid high-risk lanes)
      if (this.passCount < 2 && shotClock > 4) {
        let bestMate = null;
        let bestQ = -1;
        for (const mate of teamPlayers) {
          if (mate === handler || mate.x * attackDir < 0) continue;
          let mateDefDist = 99;
          for (const def of defenders) {
            const d = Math.hypot(def.x - mate.x, def.z - mate.z);
            if (d < mateDefDist) mateDefDist = d;
          }
          if (laneRisk(handler, mate) < 0.6) continue;
          const mateRimD = Math.hypot(mate.x - rimX, mate.z);
          let mateQ = quality(mate, mateDefDist);
          if (mateRimD < 3.0 && mateDefDist > 1.3) mateQ += 0.25;
          if (mateQ > bestQ) {
            bestQ = mateQ;
            bestMate = mate;
          }
        }
        if (bestMate && bestQ > myQ + 0.15) {
          onPass(handler, bestMate);
          return;
        }
      }

      // Drive / dribble move
      if (!frontBlocked) {
        handler.wantsSprint = true;
        return;
      }
      if (Math.random() < 0.4) {
        onDribble(handler);
      }

      // Hard fallback so AI never stalls with the ball
      if (this.frontcourtTime > 9.5) {
        onShot(handler);
      }
    }

    updateDefense(defenders, attackers, defRimX, dt, controlledPlayer, ballHandler, onBlock, onSteal) {
      const diffCfg = CONFIG.DIFFICULTY[CONFIG.settings.difficulty];
      this.aiStealCheckTimer -= dt;
      this.aiBlockCheckTimer -= dt;

      // Help defender check if ball handler is inside paint
      let helpDefender = null;
      if (ballHandler && Math.abs(ballHandler.x - defRimX) < 4.5 && Math.abs(ballHandler.z) < 2.6) {
        let bestD = 99;
        for (const d of defenders) {
          if (d === controlledPlayer || d.action !== 'locomotion') continue;
          const dist = Math.hypot(d.x - ballHandler.x, d.z - ballHandler.z);
          if (dist < bestD && dist > 1.4) {
            bestD = dist;
            helpDefender = d;
          }
        }
      }

      for (let i = 0; i < 5; i++) {
        const d = defenders[i];
        if (d === controlledPlayer || d.action !== 'locomotion') continue;
        const mark = attackers[i];
        if (!mark) continue;

        const isOnBall = mark === ballHandler;
        const isHelp = d === helpDefender;

        // If matchup is shooting close by, contest/block after reaction delay (not 120Hz spam)
        if ((mark.action === 'shooting' || mark.action === 'dunking') && this.aiBlockCheckTimer <= 0) {
          const distToShooter = Math.hypot(d.x - mark.x, d.z - mark.z);
          if (distToShooter < 1.9 && mark.actionTimer >= diffCfg.aiReaction * 0.7) {
            this.aiBlockCheckTimer = 0.45;
            if (Math.random() < 0.42) {
              onBlock(d);
              continue;
            }
          }
        }

        // Steal check when guarding ball handler closely
        if (isOnBall && this.aiStealCheckTimer <= 0 && d.stealCooldown <= 0) {
          const distToBall = Math.hypot(d.x - mark.x, d.z - mark.z);
          if (distToBall < 1.15 && Math.random() < 0.05 * diffCfg.aiStealAggro) {
            this.aiStealCheckTimer = 3.2;
            onSteal(d, mark);
            continue;
          }
        }

        // Target point along line from matchup to defended rim
        const toRimX = defRimX - mark.x;
        const toRimZ = -mark.z;
        const len = Math.hypot(toRimX, toRimZ) || 1;
        const gap = isOnBall ? 1.1 : 1.85;

        let tx = mark.x + (toRimX / len) * gap;
        let tz = mark.z + (toRimZ / len) * gap;

        // Weakside sag toward paint
        if (!isOnBall && Math.abs(mark.z) > 3.5) {
          tx = UTILS.lerp(tx, defRimX - Math.sign(defRimX) * 2.5, 0.28);
          tz = UTILS.lerp(tz, 0, 0.28);
        }

        if (isHelp && ballHandler) {
          tx = UTILS.lerp(ballHandler.x, defRimX, 0.45);
          tz = ballHandler.z * 0.5;
        }

        const dx = tx - d.x;
        const dz = tz - d.z;
        const dist = Math.hypot(dx, dz);
        d.defensiveStance = dist < 2.2;

        if (dist > 0.22) {
          d.moveDirX = dx / dist;
          d.moveDirZ = dz / dist;
          d.wantsSprint = dist > 3.6;
          d.lookTargetX = dist < 2.5 ? mark.x : null;
          d.lookTargetZ = dist < 2.5 ? mark.z : null;
        } else {
          d.moveDirX = 0;
          d.moveDirZ = 0;
          d.wantsSprint = false;
          d.lookTargetX = mark.x;
          d.lookTargetZ = mark.z;
        }
      }
    }

    updateRebound(teams, controlledPlayer, onGrab) {
      // Predict ball position 0.4s forward
      const predX = BALL.pos.x + BALL.vel.x * 0.4;
      const predZ = BALL.pos.z + BALL.vel.z * 0.4;

      for (const team of teams) {
        // Sort by distance to predicted spot
        const sorted = [...team].sort(
          (a, b) => Math.hypot(a.x - predX, a.z - predZ) - Math.hypot(b.x - predX, b.z - predZ)
        );
        for (let k = 0; k < sorted.length; k++) {
          const p = sorted[k];
          const distBall = Math.hypot(p.x - BALL.pos.x, p.z - BALL.pos.z);
          const reach = 2.55 + p.y;
          if (distBall < 0.75 && BALL.pos.y <= reach && p.action !== 'stunned') {
            onGrab(p);
            return true;
          }
          if (p === controlledPlayer || p.action !== 'locomotion') continue;
          if (k < 3) {
            const dx = predX - p.x;
            const dz = predZ - p.z;
            const d = Math.hypot(dx, dz) || 1;
            p.moveDirX = dx / d;
            p.moveDirZ = dz / d;
            p.wantsSprint = true;
            p.defensiveStance = false;
            if (distBall < 1.2 && BALL.pos.y > 2.15 && BALL.pos.y < 3.3 && p.y === 0) {
              p.startBlock();
            }
          }
        }
      }
      return false;
    }
  }

  return { TeamAI, getOffensiveSpot };
})();
