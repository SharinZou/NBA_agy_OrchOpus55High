const SHOT = (() => {
  function isThreePointPos(x, z, attackDir) {
    const rimX = attackDir * CONFIG.RIM_X;
    const cornerLineX = rimX - attackDir * Math.sqrt(
      CONFIG.THREE_ARC_RADIUS * CONFIG.THREE_ARC_RADIUS - CONFIG.THREE_CORNER_Z * CONFIG.THREE_CORNER_Z
    );
    if (x * attackDir >= cornerLineX * attackDir) {
      return Math.abs(z) >= CONFIG.THREE_CORNER_Z;
    }
    const dist = Math.hypot(x - rimX, z);
    return dist >= CONFIG.THREE_ARC_RADIUS;
  }

  function evaluateTiming(charge, greenWidth) {
    // Sweet spot centered at 0.79 (matches CSS #sm-green-zone bottom 72%..86%)
    const center = 0.79;
    const diff = charge - center;
    const absD = Math.abs(diff);
    if (absD <= greenWidth * 0.5) {
      return { grade: 'EXCELLENT', label: '完美出手 EXCELLENT', color: '#22c55e', factor: 1.35, perfect: true };
    }
    if (absD <= greenWidth * 1.35) {
      return { grade: 'GOOD', label: '好球 GOOD', color: '#f8fafc', factor: 1.0, perfect: false };
    }
    if (absD <= greenWidth * 2.3) {
      return {
        grade: diff < 0 ? 'EARLY' : 'LATE',
        label: diff < 0 ? '偏早 EARLY' : '偏晚 LATE',
        color: '#facc15',
        factor: 0.6,
        perfect: false,
      };
    }
    return {
      grade: diff < 0 ? 'VERY_EARLY' : 'VERY_LATE',
      label: diff < 0 ? '过早 VERY EARLY' : '过晚 VERY LATE',
      color: '#ef4444',
      factor: 0.25,
      perfect: false,
    };
  }

  function getContestFactor(shooter, defenders) {
    let minD = 999;
    let jumpingClose = false;
    for (const def of defenders) {
      const d = Math.hypot(def.x - shooter.x, def.z - shooter.z);
      if (d < minD) {
        minD = d;
        jumpingClose = def.action === 'blocking' || def.y > 0.2;
      }
    }
    if (minD < 0.8 && jumpingClose) return 0.72;
    if (minD < 1.5) return 0.88;
    return 1.0;
  }

  function computeMakeProbability(shooter, defenders, attackDir, isDunkOrLayup, timingInfo) {
    if (shooter.x * attackDir > CONFIG.BACKBOARD_X - 0.1) return 0.02;
    const rimX = attackDir * CONFIG.RIM_X;
    const dist = Math.hypot(shooter.x - rimX, shooter.z);
    const three = isThreePointPos(shooter.x, shooter.z, attackDir);
    const data = shooter.data;

    let base;
    if (isDunkOrLayup) {
      base = 0.92 * (data.inside / 100);
      if (shooter.action === 'dunking') base = Math.max(base, 0.94);
    } else if (three) {
      base = UTILS.lerp(0.34, 0.50, data.three / 100);
      if (dist > 9.0) base *= Math.exp(-(dist - 9.0) * 0.45);
    } else {
      base = UTILS.lerp(0.42, 0.60, data.mid / 100);
    }

    const contest = getContestFactor(shooter, defenders);
    let prob;
    if (timingInfo) {
      prob = base * timingInfo.factor * contest;
      if (timingInfo.perfect) {
        prob = Math.max(prob, 0.92 * contest);
      }
    } else {
      const diffAdj = CONFIG.DIFFICULTY[CONFIG.settings.difficulty].aiShotAdj;
      prob = base * contest + diffAdj;
    }
    return UTILS.clamp(prob, 0.02, 0.97);
  }

  function solveLaunchVelocity(p0, target, entryAngleDeg) {
    const dx = target.x - p0.x;
    const dz = target.z - p0.z;
    const d = Math.hypot(dx, dz);
    const h = target.y - p0.y;
    const g = CONFIG.GRAVITY;

    if (d < 0.22) {
      return new THREE.Vector3(dx * 2.5, Math.sqrt(2 * g * Math.max(0.45, h + 0.5)), dz * 2.5);
    }

    // Solve launch angle theta so ball descends into target at entryAngleDeg:
    // tan(theta) = 2*h/d + tan(alpha) => d*tan(theta) - h = h + d*tan(alpha)
    const tanAlpha = Math.tan((entryAngleDeg * Math.PI) / 180);
    const tanTheta = Math.max(0.4, (2 * h) / d + tanAlpha);
    const theta = Math.atan(tanTheta);
    const denom = Math.max(0.25, d * tanTheta - h);
    const cosT = Math.cos(theta);
    const v2 = (g * d * d) / (2 * cosT * cosT * denom);
    const v = Math.sqrt(Math.max(1, v2));
    const vHoriz = v * cosT;
    const vVert = v * Math.sin(theta);

    return new THREE.Vector3((dx / d) * vHoriz, vVert, (dz / d) * vHoriz);
  }

  function releaseShot(shooter, defenders, attackDir, isDunkOrLayup, timingInfo) {
    const rimX = attackDir * CONFIG.RIM_X;
    const three = isThreePointPos(shooter.x, shooter.z, attackDir);
    const makeProb = computeMakeProbability(shooter, defenders, attackDir, isDunkOrLayup, timingInfo);
    const makes = Math.random() < makeProb;

    const p0 = BALL.pos.clone();
    const target = new THREE.Vector3(rimX, CONFIG.RIM_Y + 0.02, 0);

    if (makes) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.025;
      target.x += Math.cos(ang) * r;
      target.z += Math.sin(ang) * r;
    } else {
      const ang = Math.random() * Math.PI * 2;
      const r = 0.20 + Math.random() * 0.14;
      target.x += Math.cos(ang) * r;
      target.z += Math.sin(ang) * r;
      // Occasional bank shot off backboard
      if (Math.random() < 0.22) {
        target.x = rimX + attackDir * 0.26;
      }
    }

    const dist = Math.hypot(p0.x - rimX, p0.z);
    const entryAngleDeg = dist < 3.5 ? 62 : 48;
    const vel = solveLaunchVelocity(p0, target, entryAngleDeg);

    shooter.stats.fga += 1;
    if (three) shooter.stats.tpa += 1;

    BALL.releaseFree(vel, shooter, true, three, attackDir);
    BALL.state.guidedMake = makes;
    return { makes, three, makeProb };
  }

  function checkBlock(ballPos, ballVel, shotElapsed, defenders, onBlockCallback) {
    if (!BALL.state.shotInFlight || shotElapsed > 0.28) return false;
    const handPos = UTILS.v3;
    for (const def of defenders) {
      if (def.action !== 'blocking' || def.blockUsed) continue;
      def.model.getHandWorldPos(true, handPos);
      if (handPos.y < ballPos.y - 0.3) continue;
      const d = handPos.distanceTo(ballPos);
      if (d < 0.62) {
        def.blockUsed = true;
        const chance = (def.data.block / 100) * 0.34;
        if (Math.random() < chance) {
          ballVel.x = -ballVel.x * 0.5 + (Math.random() - 0.5) * 2.0;
          ballVel.z = -ballVel.z * 0.5 + (Math.random() - 0.5) * 2.0;
          ballVel.y = Math.max(1.2, Math.abs(ballVel.y) * 0.45);
          BALL.state.shotInFlight = false;
          BALL.state.shotPendingResult = false;
          BALL.state.guidedMake = false;
          BALL.state.lastTouchTeam = def.teamIndex;
          def.stats.blk += 1;
          AUDIO.rimClank(ballPos.x, 0.9);
          if (onBlockCallback) onBlockCallback(def);
          return true;
        }
      }
    }
    return false;
  }

  return {
    isThreePointPos,
    evaluateTiming,
    computeMakeProbability,
    solveLaunchVelocity,
    releaseShot,
    checkBlock,
  };
})();
