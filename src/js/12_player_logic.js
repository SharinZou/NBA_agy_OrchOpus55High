const PLAYER_LOGIC = (() => {
  class Player {
    constructor(teamIndex, team, data, isHome) {
      this.teamIndex = teamIndex; // 0 = home, 1 = away
      this.team = team;
      this.data = data;
      this.isHome = isHome;

      this.model = new PLAYER_MODEL.PlayerModel(team, data, isHome);
      RENDERER.scene.add(this.model.root);

      this.x = 0;
      this.y = 0;
      this.z = 0;
      this.vx = 0;
      this.vz = 0;
      this.vy = 0;
      this.facing = 0; // radians, 0 faces +z
      this.stamina = 100;

      // Action State Machine
      this.action = 'locomotion'; // locomotion | shooting | dunking | passing | stealing | blocking | stunned | celebrating
      this.actionTimer = 0;
      this.actionDuration = 0;
      this.shotReleased = false;
      this.shotTimingInfo = null;
      this.shotAttackDir = 1;
      this.shotIsLayup = false;
      this.blockUsed = false;
      this.stealCooldown = 0;
      this.dribbleBurstTimer = 0;
      this.dribbleBurstDirX = 0;
      this.dribbleBurstDirZ = 0;
      this.squeakTimer = 0;

      // Desired locomotion input from user or AI
      this.moveDirX = 0;
      this.moveDirZ = 0;
      this.wantsSprint = false;
      this.defensiveStance = false;
      this.lookTargetX = null;
      this.lookTargetZ = null;

      // Game stats
      this.stats = {
        pts: 0, reb: 0, ast: 0, stl: 0, blk: 0,
        fgm: 0, fga: 0, tpm: 0, tpa: 0, to: 0,
      };
    }

    resetStats() {
      for (const k in this.stats) this.stats[k] = 0;
    }

    setPosition(x, z, facing = 0) {
      this.x = x;
      this.y = 0;
      this.z = z;
      this.vx = 0;
      this.vz = 0;
      this.vy = 0;
      this.facing = facing;
      this.action = 'locomotion';
      this.actionTimer = 0;
      this.model.root.position.set(x, 0, z);
      this.model.root.rotation.y = facing;
    }

    hasBall() {
      return BALL.state.mode === 'held' && BALL.state.holder === this;
    }

    startAction(name, duration) {
      this.action = name;
      this.actionTimer = 0;
      this.actionDuration = Math.min(duration, 3.0); // hard 3s safety cap
    }

    triggerDribbleMove(defenders, onAnkleBreaker) {
      if (!this.hasBall() || this.action !== 'locomotion' || this.dribbleBurstTimer > 0) return false;
      if (this.stamina < 8) return false;
      this.stamina = Math.max(0, this.stamina - 8);
      this.dribbleBurstTimer = 0.35;

      // Lateral + forward burst perpendicular to facing
      const dirX = Math.abs(this.moveDirX) + Math.abs(this.moveDirZ) > 0.1 ? this.moveDirX : Math.sin(this.facing);
      const dirZ = Math.abs(this.moveDirX) + Math.abs(this.moveDirZ) > 0.1 ? this.moveDirZ : Math.cos(this.facing);
      const len = Math.hypot(dirX, dirZ) || 1;
      const side = Math.random() > 0.5 ? 1 : -1;
      this.dribbleBurstDirX = (dirX / len) * 0.7 + (-dirZ / len) * 0.7 * side;
      this.dribbleBurstDirZ = (dirZ / len) * 0.7 + (dirX / len) * 0.7 * side;
      AUDIO.squeak(this.x);

      // Ankle breaker check on nearby defender
      for (const def of defenders) {
        const d = Math.hypot(def.x - this.x, def.z - this.z);
        if (d < 1.65 && def.action === 'locomotion') {
          const chance = UTILS.clamp((this.data.speed - def.data.def) * 0.012 + 0.15, 0.06, 0.48);
          if (Math.random() < chance) {
            def.startAction('stunned', 0.85);
            if (onAnkleBreaker) onAnkleBreaker(this, def);
            break;
          }
        }
      }
      return true;
    }

    startBlock() {
      if (this.action !== 'locomotion') return;
      this.startAction('blocking', 0.65);
      this.blockUsed = false;
      const jumpSpd = 3.6 + (this.data.block / 100) * 1.1;
      this.vy = jumpSpd;
    }

    startSteal(ballHandler, onStealSuccess) {
      if (this.action !== 'locomotion' || this.stealCooldown > 0) return false;
      this.startAction('stealing', 0.36);
      this.stealCooldown = 2.6;
      if (ballHandler && ballHandler.teamIndex !== this.teamIndex) {
        const d = Math.hypot(ballHandler.x - this.x, ballHandler.z - this.z);
        if (d < 1.25) {
          const diffMult = CONFIG.DIFFICULTY[CONFIG.settings.difficulty].aiStealAggro;
          const baseChance = (this.data.steal / 100) * (this.isUserControlled ? 0.42 : 0.13 * diffMult);
          if (Math.random() < baseChance) {
            ballHandler.stats.to += 1;
            this.stats.stl += 1;
            BALL.setHolder(this);
            AUDIO.squeak(this.x);
            if (onStealSuccess) onStealSuccess(this, ballHandler);
            return true;
          }
        }
      }
      return false;
    }

    startPass(teammate, allPlayers, onIntercept) {
      if (!this.hasBall() || !teammate) return false;
      this.startAction('passing', 0.28);

      const dx = teammate.x - this.x;
      const dz = teammate.z - this.z;
      const dist = Math.hypot(dx, dz) || 0.1;
      this.facing = Math.atan2(dx, dz);

      const passSpd = UTILS.lerp(11.5, 16.5, this.data.pass / 100);
      const tFlight = dist / passSpd;
      // Lead target slightly
      const tx = teammate.x + teammate.vx * tFlight * 0.45;
      const tz = teammate.z + teammate.vz * tFlight * 0.45;

      const p0 = new THREE.Vector3(this.x, 1.35, this.z);
      const p1 = new THREE.Vector3(tx, 1.25, tz);
      const flight = Math.max(0.16, p0.distanceTo(p1) / passSpd);
      const vx = (p1.x - p0.x) / flight;
      const vz = (p1.z - p0.z) / flight;
      const vy = (p1.y - p0.y + 0.5 * CONFIG.GRAVITY * flight * flight) / flight;

      BALL.pos.copy(p0);
      BALL.releaseFree(new THREE.Vector3(vx, vy, vz), this, false, false, 1);
      BALL.state.isPass = true;
      BALL.state.passTarget = teammate;
      BALL.state.passTimer = 0;

      // Single pass-lane interception roll against closest defender
      const abx = p1.x - p0.x;
      const abz = p1.z - p0.z;
      const abLen2 = abx * abx + abz * abz || 1;
      let closestDef = null;
      let closestDist = 999;
      for (const other of allPlayers) {
        if (other.teamIndex === this.teamIndex || other.action === 'stunned') continue;
        const apx = other.x - p0.x;
        const apz = other.z - p0.z;
        const proj = UTILS.clamp((apx * abx + apz * abz) / abLen2, 0.15, 0.85);
        const cx = p0.x + abx * proj;
        const cz = p0.z + abz * proj;
        const lineDist = Math.hypot(other.x - cx, other.z - cz);
        if (lineDist < closestDist) {
          closestDist = lineDist;
          closestDef = other;
        }
      }
      if (closestDef && closestDist < 0.42) {
        const intProb = (closestDef.data.steal / 100) * 0.12;
        if (Math.random() < intProb) {
          this.stats.to += 1;
          closestDef.stats.stl += 1;
          BALL.setHolder(closestDef);
          if (onIntercept) onIntercept(closestDef, this);
          return true;
        }
      }
      return true;
    }

    startShot(attackDir, defenders, timingInfo = null) {
      if (!this.hasBall() || this.action !== 'locomotion') return;
      const rimX = attackDir * CONFIG.RIM_X;
      const dist = Math.hypot(this.x - rimX, this.z);
      this.facing = Math.atan2(rimX - this.x, -this.z);
      this.shotAttackDir = attackDir;
      this.shotTimingInfo = timingInfo;
      this.shotReleased = false;

      const sprinting = this.wantsSprint || Math.hypot(this.vx, this.vz) > 4.6;
      const canDunk = dist < 3.0 && this.data.dunk > 75 && sprinting;
      const isLayup = !canDunk && dist < 3.4;

      if (canDunk) {
        this.startAction('dunking', 0.92);
        this.shotIsLayup = true;
        this.dunkStartX = this.x;
        this.dunkStartZ = this.z;
        this.dunkRimX = rimX;
        this.dunkScored = false;
      } else {
        this.startAction('shooting', isLayup ? 0.65 : 0.72);
        this.shotIsLayup = isLayup;
        this.vy = isLayup ? 3.8 : 3.3;
      }
      if (typeof REPLAY !== 'undefined' && REPLAY.markShotStart) {
        REPLAY.markShotStart(this);
      }
    }

    update(dt, time, allPlayers, defenders, canMove, onShotRelease, onDunkFinish) {
      if (this.stealCooldown > 0) this.stealCooldown = Math.max(0, this.stealCooldown - dt);
      if (this.dribbleBurstTimer > 0) this.dribbleBurstTimer = Math.max(0, this.dribbleBurstTimer - dt);

      // Action state progression & 3s safety cap
      if (this.action !== 'locomotion') {
        this.actionTimer += dt;

        if (this.action === 'shooting') {
          if (this.actionTimer >= 0.18 && this.y === 0 && this.vy === 0) {
            this.vy = this.shotIsLayup ? 3.9 : 3.4;
          }
          if (!this.shotReleased && this.actionTimer >= 0.34) {
            this.shotReleased = true;
            if (this.hasBall()) {
              const res = SHOT.releaseShot(this, defenders, this.shotAttackDir, this.shotIsLayup, this.shotTimingInfo);
              if (onShotRelease) onShotRelease(this, res);
            }
          }
        } else if (this.action === 'dunking') {
          const p = UTILS.clamp(this.actionTimer / 0.35, 0, 1);
          // Fly toward rim
          const targetX = this.dunkRimX - this.shotAttackDir * 0.36;
          this.x = UTILS.lerp(this.dunkStartX, targetX, p);
          this.z = UTILS.lerp(this.dunkStartZ, 0, p);
          if (this.actionTimer < 0.35) {
            this.y = Math.sin(p * Math.PI * 0.5) * 1.15;
          } else if (this.actionTimer < 0.70) {
            // Hang on rim 0.35s
            this.y = 1.15;
            if (!this.dunkScored) {
              this.dunkScored = true;
              if (this.hasBall()) {
                this.stats.fga += 1;
                BALL.pos.set(this.dunkRimX, CONFIG.RIM_Y + 0.15, 0);
                BALL.releaseFree(new THREE.Vector3(0, -4.5, 0), this, true, false, this.shotAttackDir);
                const hoop = HOOPS.getTargetHoop(this.shotAttackDir);
                hoop.rimShake(1.25);
                if (onDunkFinish) onDunkFinish(this);
              }
            }
          } else {
            const landP = (this.actionTimer - 0.70) / 0.22;
            this.y = Math.max(0, 1.15 * (1 - landP));
          }
        }

        // Gravity during jumps (shooting / blocking)
        if (this.action !== 'dunking' && (this.y > 0 || this.vy > 0)) {
          this.vy -= CONFIG.GRAVITY * dt;
          this.y += this.vy * dt;
          if (this.y <= 0) {
            this.y = 0;
            this.vy = 0;
          }
        }

        if (this.actionTimer >= this.actionDuration) {
          this.action = 'locomotion';
          this.actionTimer = 0;
          this.y = 0;
          this.vy = 0;
        }
      } else {
        // Locomotion kinematics
        if (this.y > 0) {
          this.vy -= CONFIG.GRAVITY * dt;
          this.y = Math.max(0, this.y + this.vy * dt);
        }

        const hasMove = canMove && (Math.abs(this.moveDirX) > 0.05 || Math.abs(this.moveDirZ) > 0.05);
        const sprinting = hasMove && this.wantsSprint && this.stamina > 2;
        if (sprinting) {
          this.stamina = Math.max(0, this.stamina - 18 * dt);
        } else {
          this.stamina = Math.min(100, this.stamina + 14 * dt);
        }

        const baseJog = UTILS.lerp(4.2, 4.9, this.data.speed / 100);
        const baseSprint = UTILS.lerp(6.4, 7.6, this.data.speed / 100);
        let maxSpd = sprinting ? baseSprint : baseJog;
        if (this.defensiveStance && !sprinting) maxSpd *= 0.82;
        if (this.stamina < 15) maxSpd *= 0.85;

        // Slow ball handler if guarded tightly in front
        if (this.hasBall()) {
          for (const def of defenders) {
            const d = Math.hypot(def.x - this.x, def.z - this.z);
            if (d < 1.15 && def.action === 'locomotion') {
              maxSpd *= 0.78;
              break;
            }
          }
        }

        let targetVx = 0;
        let targetVz = 0;
        if (this.dribbleBurstTimer > 0 && canMove) {
          targetVx = this.dribbleBurstDirX * maxSpd * 1.25;
          targetVz = this.dribbleBurstDirZ * maxSpd * 1.25;
        } else if (hasMove) {
          const len = Math.hypot(this.moveDirX, this.moveDirZ) || 1;
          targetVx = (this.moveDirX / len) * maxSpd;
          targetVz = (this.moveDirZ / len) * maxSpd;
        }

        const accel = hasMove ? 14 : 18;
        this.vx = UTILS.damp(this.vx, targetVx, accel, dt);
        this.vz = UTILS.damp(this.vz, targetVz, accel, dt);
        this.x += this.vx * dt;
        this.z += this.vz * dt;

        // Turn rate limit toward lookTarget or velocity
        let desiredFacing = this.facing;
        if (this.lookTargetX !== null && this.lookTargetZ !== null) {
          desiredFacing = Math.atan2(this.lookTargetX - this.x, this.lookTargetZ - this.z);
        } else if (Math.hypot(this.vx, this.vz) > 0.35) {
          desiredFacing = Math.atan2(this.vx, this.vz);
        }
        this.facing = UTILS.dampAngle(this.facing, desiredFacing, 13, dt);

        // Occasional shoe squeak on sharp cuts
        this.squeakTimer -= dt;
        if (hasMove && this.squeakTimer <= 0 && Math.hypot(this.vx, this.vz) > 4.2 && Math.random() < 0.04) {
          this.squeakTimer = 0.75;
          AUDIO.squeak(this.x);
        }
      }

      // Soft court apron bounds (allow stepping slightly out for inbound, keep inside stands)
      this.x = UTILS.clamp(this.x, -CONFIG.HALF_LEN - 0.95, CONFIG.HALF_LEN + 0.95);
      this.z = UTILS.clamp(this.z, -CONFIG.HALF_WID - 0.85, CONFIG.HALF_WID + 0.85);

      // Player-player circular separation (r = 0.35)
      if (this.action !== 'dunking') {
        const minSep = 0.70;
        for (const other of allPlayers) {
          if (other === this || other.action === 'dunking') continue;
          const dx = this.x - other.x;
          const dz = this.z - other.z;
          const d = Math.hypot(dx, dz);
          if (d < minSep && d > 1e-4) {
            const push = (minSep - d) * 0.5;
            this.x += (dx / d) * push;
            this.z += (dz / d) * push;
          }
        }
      }

      // Map action -> model animation state
      const spd = Math.hypot(this.vx, this.vz);
      let animState = 'idle';
      let animT = time;

      if (this.action === 'shooting') {
        animState = this.shotIsLayup ? 'layup' : 'shoot';
        animT = this.actionTimer;
      } else if (this.action === 'dunking') {
        animState = 'dunk';
        animT = this.actionTimer;
      } else if (this.action === 'blocking') {
        animState = 'block';
        animT = this.actionTimer;
      } else if (this.action === 'stealing') {
        animState = 'steal';
        animT = this.actionTimer;
      } else if (this.action === 'passing') {
        animState = 'pass';
        animT = this.actionTimer;
      } else if (this.action === 'stunned') {
        animState = 'stumble';
        animT = this.actionTimer;
      } else if (this.action === 'celebrating') {
        animState = 'celebrate';
        animT = this.actionTimer;
      } else if (this.hasBall()) {
        animState = 'dribble';
      } else if (spd > 0.45) {
        animState = 'run';
      } else if (this.defensiveStance) {
        animState = 'defStance';
      }

      this.model.root.position.set(this.x, this.y, this.z);
      this.model.root.rotation.y = this.facing;
      this.model.update(dt, animState, animT, { speed: spd });
    }
  }

  return { Player };
})();
