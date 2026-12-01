const PLAYER_MODEL = (() => {
  const SKIN_TONES = ['#f0c1a0', '#d89b72', '#a86942', '#6c4228', '#3e2416'];
  const SHOE_COLORS = ['#f59e0b', '#ef4444', '#38bdf8', '#22c55e', '#f8fafc', '#e879f9'];

  function makeJerseyTexture(team, playerData, isHome) {
    return UTILS.makeCanvasTexture(256, 256, (ctx, w, h) => {
      const bg = isHome ? '#f8fafc' : team.primary;
      const fg = isHome ? team.primary : (team.text === team.primary ? '#ffffff' : team.text);
      const trim = team.secondary;

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Side & collar trim
      ctx.fillStyle = trim;
      ctx.fillRect(0, 0, 14, h);
      ctx.fillRect(w - 14, 0, 14, h);
      ctx.fillRect(0, 0, w, 14);

      // Front half (left 0..128) & Back half (right 128..256)
      // Since torso is cylinder/capsule UV wrapped, center front around x=64, back around x=192
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Front: team abbr & number
      ctx.fillStyle = fg;
      ctx.font = '900 26px "Bebas Neue", Impact, sans-serif';
      ctx.fillText(team.id, 64, 72);
      ctx.font = '900 72px "Bebas Neue", Impact, sans-serif';
      ctx.fillText(String(playerData.num), 64, 140);

      // Back: last name & number
      const last = playerData.name.split(' ').slice(-1)[0].toUpperCase();
      ctx.font = '700 20px "Bebas Neue", Impact, sans-serif';
      ctx.fillText(last, 192, 66);
      ctx.font = '900 74px "Bebas Neue", Impact, sans-serif';
      ctx.fillText(String(playerData.num), 192, 142);
    }).tex;
  }

  class PlayerModel {
    constructor(team, playerData, isHome) {
      this.team = team;
      this.data = playerData;
      this.isHome = isHome;

      const scale = playerData.height / 1.98;
      this.scale = scale;

      this.root = new THREE.Group();
      this.joints = {};
      this.jointList = [];
      this.targets = {};

      const addJoint = (name, parent, x = 0, y = 0, z = 0) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        parent.add(g);
        this.joints[name] = g;
        this.jointList.push(g);
        this.targets[name] = { x: 0, y: 0, z: 0 };
        return g;
      };

      // Skeleton hierarchy
      const hips = addJoint('hips', this.root, 0, 0.96 * scale, 0);
      const spine = addJoint('spine', hips, 0, 0.14 * scale, 0);
      const chest = addJoint('chest', spine, 0, 0.24 * scale, 0);
      const neck = addJoint('neck', chest, 0, 0.24 * scale, 0);
      const head = addJoint('head', neck, 0, 0.12 * scale, 0);

      const lShoulder = addJoint('lShoulder', chest, -0.22 * scale, 0.17 * scale, 0);
      const lUpperArm = addJoint('lUpperArm', lShoulder, 0, 0, 0);
      const lForeArm = addJoint('lForeArm', lUpperArm, 0, -0.28 * scale, 0);
      const lHand = addJoint('lHand', lForeArm, 0, -0.25 * scale, 0);

      const rShoulder = addJoint('rShoulder', chest, 0.22 * scale, 0.17 * scale, 0);
      const rUpperArm = addJoint('rUpperArm', rShoulder, 0, 0, 0);
      const rForeArm = addJoint('rForeArm', rUpperArm, 0, -0.28 * scale, 0);
      const rHand = addJoint('rHand', rForeArm, 0, -0.25 * scale, 0);

      const lThigh = addJoint('lThigh', hips, -0.105 * scale, -0.05 * scale, 0);
      const lShin = addJoint('lShin', lThigh, 0, -0.42 * scale, 0);
      const lFoot = addJoint('lFoot', lShin, 0, -0.41 * scale, 0);

      const rThigh = addJoint('rThigh', hips, 0.105 * scale, -0.05 * scale, 0);
      const rShin = addJoint('rShin', rThigh, 0, -0.42 * scale, 0);
      const rFoot = addJoint('rFoot', rShin, 0, -0.41 * scale, 0);

      // Materials
      const skinCol = SKIN_TONES[playerData.skin % SKIN_TONES.length];
      const skinMat = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.65 });
      const hairMat = new THREE.MeshStandardMaterial({ color: '#171717', roughness: 0.85 });
      const jerseyTex = makeJerseyTexture(team, playerData, isHome);
      const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.72 });
      const shortColor = isHome ? '#f1f5f9' : team.primary;
      const shortsMat = new THREE.MeshStandardMaterial({ color: shortColor, roughness: 0.75 });
      const shoeCol = SHOE_COLORS[(playerData.num + (isHome ? 0 : 2)) % SHOE_COLORS.length];
      const shoeMat = new THREE.MeshStandardMaterial({ color: shoeCol, roughness: 0.45 });
      const sleeveMat = new THREE.MeshStandardMaterial({ color: team.primary, roughness: 0.6 });

      const addMesh = (parent, geo, mat, x = 0, y = 0, z = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        parent.add(m);
        return m;
      };

      // Torso & Shorts
      addMesh(hips, new THREE.CylinderGeometry(0.155 * scale, 0.165 * scale, 0.22 * scale, 12), shortsMat, 0, 0.02 * scale, 0);
      const torsoMesh = addMesh(chest, new THREE.CylinderGeometry(0.175 * scale, 0.145 * scale, 0.36 * scale, 14), jerseyMat, 0, 0.04 * scale, 0);
      torsoMesh.rotation.y = Math.PI * 0.5; // align jersey front/back with +z / -z

      // Head & Hair & Optional Headband
      addMesh(head, new THREE.SphereGeometry(0.115 * scale, 12, 10), skinMat, 0, 0.05 * scale, 0);
      addMesh(head, new THREE.SphereGeometry(0.118 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, 0, 0.065 * scale, -0.01 * scale);
      if (playerData.band) {
        addMesh(head, new THREE.CylinderGeometry(0.12 * scale, 0.12 * scale, 0.035 * scale, 12), sleeveMat, 0, 0.095 * scale, 0);
      }

      // Arms (with optional shooting sleeve on right arm)
      addMesh(lUpperArm, new THREE.CapsuleGeometry(0.052 * scale, 0.20 * scale, 4, 8), skinMat, 0, -0.14 * scale, 0);
      addMesh(lForeArm, new THREE.CapsuleGeometry(0.043 * scale, 0.18 * scale, 4, 8), skinMat, 0, -0.125 * scale, 0);
      addMesh(lHand, new THREE.SphereGeometry(0.045 * scale, 8, 6), skinMat, 0, -0.03 * scale, 0);

      addMesh(rUpperArm, new THREE.CapsuleGeometry(0.052 * scale, 0.20 * scale, 4, 8), skinMat, 0, -0.14 * scale, 0);
      addMesh(rForeArm, new THREE.CapsuleGeometry(0.043 * scale, 0.18 * scale, 4, 8), playerData.band ? sleeveMat : skinMat, 0, -0.125 * scale, 0);
      addMesh(rHand, new THREE.SphereGeometry(0.045 * scale, 8, 6), skinMat, 0, -0.03 * scale, 0);

      // Legs & Shoes
      addMesh(lThigh, new THREE.CapsuleGeometry(0.08 * scale, 0.28 * scale, 4, 8), shortsMat, 0, -0.19 * scale, 0);
      addMesh(lShin, new THREE.CapsuleGeometry(0.055 * scale, 0.30 * scale, 4, 8), skinMat, 0, -0.20 * scale, 0);
      addMesh(lFoot, new THREE.BoxGeometry(0.10 * scale, 0.075 * scale, 0.24 * scale), shoeMat, 0, -0.04 * scale, 0.045 * scale);

      addMesh(rThigh, new THREE.CapsuleGeometry(0.08 * scale, 0.28 * scale, 4, 8), shortsMat, 0, -0.19 * scale, 0);
      addMesh(rShin, new THREE.CapsuleGeometry(0.055 * scale, 0.30 * scale, 4, 8), skinMat, 0, -0.20 * scale, 0);
      addMesh(rFoot, new THREE.BoxGeometry(0.10 * scale, 0.075 * scale, 0.24 * scale), shoeMat, 0, -0.04 * scale, 0.045 * scale);

      // Under-foot Selection Ring (Controlled = bright yellow + arrow; Ball handler = pulsing)
      this.ringGroup = new THREE.Group();
      this.ringGroup.position.y = 0.015;
      this.root.add(this.ringGroup);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 32), ringMat);
      this.ringMesh.rotation.x = -Math.PI / 2;
      this.ringGroup.add(this.ringMesh);

      const arrowShape = new THREE.ConeGeometry(0.11, 0.22, 3);
      this.arrowMesh = new THREE.Mesh(arrowShape, ringMat);
      this.arrowMesh.rotation.x = Math.PI / 2;
      this.arrowMesh.position.set(0, 0.02, 0.62);
      this.ringGroup.add(this.arrowMesh);

      this.animState = 'idle';
      this.animTime = Math.random() * 4;
      this.jumpOffset = 0;
    }

    setHighlight(isControlled, hasBall, time) {
      if (isControlled) {
        this.ringMesh.material.color.set('#facc15');
        this.ringMesh.material.opacity = hasBall ? 0.72 + Math.sin(time * 8) * 0.22 : 0.78;
        this.arrowMesh.visible = true;
        const s = hasBall ? 1 + Math.sin(time * 8) * 0.08 : 1;
        this.ringGroup.scale.set(s, 1, s);
      } else if (hasBall) {
        this.ringMesh.material.color.set('#38bdf8');
        this.ringMesh.material.opacity = 0.55 + Math.sin(time * 7) * 0.2;
        this.arrowMesh.visible = false;
        const s = 1 + Math.sin(time * 7) * 0.06;
        this.ringGroup.scale.set(s, 1, s);
      } else {
        this.ringMesh.material.opacity = 0;
        this.arrowMesh.visible = false;
      }
    }

    setPoseTarget(name, x, y, z) {
      const t = this.targets[name];
      if (t) {
        t.x = x;
        t.y = y;
        t.z = z;
      }
    }

    resetPoseTargets() {
      for (const k in this.targets) {
        this.targets[k].x = 0;
        this.targets[k].y = 0;
        this.targets[k].z = 0;
      }
    }

    evaluateState(state, t, params = {}) {
      this.resetPoseTargets();
      const spd = params.speed || 0;
      let hipBob = 0;

      switch (state) {
        case 'idle': {
          const b = Math.sin(t * 2.4) * 0.03;
          this.setPoseTarget('chest', b, 0, 0);
          this.setPoseTarget('lUpperArm', 0.08, 0, 0.12);
          this.setPoseTarget('rUpperArm', 0.08, 0, -0.12);
          this.setPoseTarget('lForeArm', -0.35, 0, 0);
          this.setPoseTarget('rForeArm', -0.35, 0, 0);
          break;
        }
        case 'defStance': {
          const sway = Math.sin(t * 5.2) * 0.08;
          hipBob = -0.14 * this.scale;
          this.setPoseTarget('spine', 0.22, 0, 0);
          this.setPoseTarget('lThigh', -0.45, 0, 0.14);
          this.setPoseTarget('rThigh', -0.45, 0, -0.14);
          this.setPoseTarget('lShin', 0.72, 0, 0);
          this.setPoseTarget('rShin', 0.72, 0, 0);
          this.setPoseTarget('lUpperArm', -0.45, 0, 0.85 + sway);
          this.setPoseTarget('rUpperArm', -0.45, 0, -0.85 - sway);
          this.setPoseTarget('lForeArm', -0.5, 0, 0);
          this.setPoseTarget('rForeArm', -0.5, 0, 0);
          break;
        }
        case 'run': {
          const freq = 5.5 + spd * 1.35;
          const phase = t * freq;
          const legAmp = UTILS.clamp(spd / 6.5, 0.25, 1.05) * 0.85;
          const armAmp = legAmp * 0.8;
          hipBob = Math.abs(Math.sin(phase)) * 0.055 - 0.04;
          this.setPoseTarget('spine', 0.14 + UTILS.clamp(spd * 0.02, 0, 0.16), 0, 0);
          this.setPoseTarget('lThigh', Math.sin(phase) * legAmp, 0, 0);
          this.setPoseTarget('rThigh', -Math.sin(phase) * legAmp, 0, 0);
          this.setPoseTarget('lShin', Math.max(0, -Math.sin(phase - 0.5)) * 1.15, 0, 0);
          this.setPoseTarget('rShin', Math.max(0, Math.sin(phase - 0.5)) * 1.15, 0, 0);
          this.setPoseTarget('lUpperArm', -Math.sin(phase) * armAmp, 0, 0.12);
          this.setPoseTarget('rUpperArm', Math.sin(phase) * armAmp, 0, -0.12);
          this.setPoseTarget('lForeArm', -0.95, 0, 0);
          this.setPoseTarget('rForeArm', -0.95, 0, 0);
          break;
        }
        case 'dribble': {
          const freq = spd > 0.5 ? 5.5 + spd * 1.3 : 3.2;
          const phase = t * freq;
          const legAmp = spd > 0.5 ? UTILS.clamp(spd / 6.5, 0.25, 1.0) * 0.82 : 0.05;
          hipBob = spd > 0.5 ? Math.abs(Math.sin(phase)) * 0.05 - 0.06 : -0.08;
          this.setPoseTarget('spine', 0.20, 0, 0);
          this.setPoseTarget('lThigh', Math.sin(phase) * legAmp - (spd < 0.5 ? 0.25 : 0), 0, 0.06);
          this.setPoseTarget('rThigh', -Math.sin(phase) * legAmp - (spd < 0.5 ? 0.25 : 0), 0, -0.06);
          this.setPoseTarget('lShin', spd > 0.5 ? Math.max(0, -Math.sin(phase - 0.5)) * 1.1 : 0.45, 0, 0);
          this.setPoseTarget('rShin', spd > 0.5 ? Math.max(0, Math.sin(phase - 0.5)) * 1.1 : 0.45, 0, 0);
          // Dribble arm pumps in sync with ball bounce
          const bounce = Math.sin(t * 9.0);
          this.setPoseTarget('rUpperArm', -0.45 + bounce * 0.22, 0, -0.25);
          this.setPoseTarget('rForeArm', -0.75 - bounce * 0.35, 0, 0);
          this.setPoseTarget('lUpperArm', -0.35, 0, 0.35);
          this.setPoseTarget('lForeArm', -0.7, 0, 0);
          break;
        }
        case 'shoot': {
          // 0..0.18s crouch, 0.18..0.55s rise & release, >0.55s follow-through
          if (t < 0.18) {
            hipBob = -0.18 * this.scale;
            this.setPoseTarget('spine', 0.16, 0, 0);
            this.setPoseTarget('lThigh', -0.55, 0, 0);
            this.setPoseTarget('rThigh', -0.55, 0, 0);
            this.setPoseTarget('lShin', 0.95, 0, 0);
            this.setPoseTarget('rShin', 0.95, 0, 0);
            this.setPoseTarget('rUpperArm', -1.1, 0, -0.15);
            this.setPoseTarget('rForeArm', -1.2, 0, 0);
            this.setPoseTarget('lUpperArm', -0.95, 0, 0.22);
            this.setPoseTarget('lForeArm', -1.0, 0, 0);
          } else {
            this.setPoseTarget('spine', -0.08, 0, 0);
            this.setPoseTarget('rUpperArm', -2.55, 0, -0.08);
            this.setPoseTarget('rForeArm', -0.18, 0, 0);
            this.setPoseTarget('rHand', 0.55, 0, 0);
            this.setPoseTarget('lUpperArm', -2.25, 0, 0.18);
            this.setPoseTarget('lForeArm', -0.35, 0, 0);
            this.setPoseTarget('lThigh', 0.12, 0, 0);
            this.setPoseTarget('rThigh', 0.12, 0, 0);
          }
          break;
        }
        case 'layup': {
          this.setPoseTarget('spine', 0.1, 0, 0);
          this.setPoseTarget('rUpperArm', -2.75, 0, -0.12);
          this.setPoseTarget('rForeArm', -0.15, 0, 0);
          this.setPoseTarget('lUpperArm', -0.6, 0, 0.4);
          this.setPoseTarget('rThigh', -0.95, 0, 0);
          this.setPoseTarget('rShin', 1.2, 0, 0);
          this.setPoseTarget('lThigh', 0.25, 0, 0);
          break;
        }
        case 'dunk': {
          if (t < 0.35) {
            // Cock back & reach rim
            this.setPoseTarget('spine', -0.15, 0, 0);
            this.setPoseTarget('rUpperArm', -2.85, 0, -0.15);
            this.setPoseTarget('rForeArm', -0.25, 0, 0);
            this.setPoseTarget('lUpperArm', -2.55, 0, 0.2);
            this.setPoseTarget('lThigh', -0.45, 0, 0);
            this.setPoseTarget('rThigh', -0.45, 0, 0);
            this.setPoseTarget('lShin', 0.85, 0, 0);
            this.setPoseTarget('rShin', 0.85, 0, 0);
          } else {
            // Hang on rim for 0.35s
            this.setPoseTarget('spine', 0.1, 0, 0);
            this.setPoseTarget('rUpperArm', -2.95, 0, -0.1);
            this.setPoseTarget('lUpperArm', -2.95, 0, 0.1);
            this.setPoseTarget('lThigh', -0.25, 0, 0);
            this.setPoseTarget('rThigh', -0.25, 0, 0);
            this.setPoseTarget('lShin', 0.55, 0, 0);
            this.setPoseTarget('rShin', 0.55, 0, 0);
          }
          break;
        }
        case 'block': {
          this.setPoseTarget('lUpperArm', -2.8, 0, 0.15);
          this.setPoseTarget('rUpperArm', -2.8, 0, -0.15);
          this.setPoseTarget('lForeArm', -0.1, 0, 0);
          this.setPoseTarget('rForeArm', -0.1, 0, 0);
          this.setPoseTarget('lThigh', -0.25, 0, 0);
          this.setPoseTarget('rThigh', -0.25, 0, 0);
          break;
        }
        case 'steal': {
          this.setPoseTarget('spine', 0.35, -0.35, 0);
          this.setPoseTarget('rUpperArm', -1.45, 0, -0.2);
          this.setPoseTarget('rForeArm', -0.2, 0, 0);
          this.setPoseTarget('lUpperArm', 0.3, 0, 0.35);
          this.setPoseTarget('lThigh', -0.4, 0, 0);
          this.setPoseTarget('lShin', 0.6, 0, 0);
          break;
        }
        case 'pass': {
          this.setPoseTarget('spine', 0.18, 0, 0);
          this.setPoseTarget('lUpperArm', -1.35, -0.25, 0.15);
          this.setPoseTarget('rUpperArm', -1.35, 0.25, -0.15);
          this.setPoseTarget('lForeArm', -0.15, 0, 0);
          this.setPoseTarget('rForeArm', -0.15, 0, 0);
          break;
        }
        case 'catch': {
          this.setPoseTarget('lUpperArm', -1.15, -0.2, 0.2);
          this.setPoseTarget('rUpperArm', -1.15, 0.2, -0.2);
          this.setPoseTarget('lForeArm', -0.65, 0, 0);
          this.setPoseTarget('rForeArm', -0.65, 0, 0);
          break;
        }
        case 'celebrate': {
          const pump = Math.sin(t * 10) * 0.25;
          this.setPoseTarget('rUpperArm', -2.4 + pump, 0, -0.3);
          this.setPoseTarget('rForeArm', -0.7, 0, 0);
          this.setPoseTarget('lUpperArm', -2.2 - pump, 0, 0.3);
          this.setPoseTarget('lForeArm', -0.7, 0, 0);
          this.setPoseTarget('chest', -0.1, 0, 0);
          break;
        }
        case 'stumble': {
          const wob = Math.sin(t * 14) * 0.35;
          hipBob = -0.12 * this.scale;
          this.setPoseTarget('spine', -0.22, wob, wob * 0.5);
          this.setPoseTarget('lUpperArm', -0.8, 0, 0.9 + wob);
          this.setPoseTarget('rUpperArm', -0.8, 0, -0.9 + wob);
          this.setPoseTarget('lThigh', -0.4 + wob * 0.4, 0, 0.25);
          this.setPoseTarget('rThigh', -0.3 - wob * 0.4, 0, -0.25);
          this.setPoseTarget('lShin', 0.7, 0, 0);
          this.setPoseTarget('rShin', 0.6, 0, 0);
          break;
        }
      }

      this.targets.hips.y = 0; // hips rotation y stays 0; height applied below
      this._hipTargetY = 0.96 * this.scale + hipBob;
    }

    update(dt, state, stateTime, params) {
      this.animState = state;
      this.evaluateState(state, stateTime, params);
      for (const name in this.joints) {
        const j = this.joints[name];
        const tg = this.targets[name];
        j.rotation.x = UTILS.damp(j.rotation.x, tg.x, 18, dt);
        j.rotation.y = UTILS.damp(j.rotation.y, tg.y, 18, dt);
        j.rotation.z = UTILS.damp(j.rotation.z, tg.z, 18, dt);
      }
      this.joints.hips.position.y = UTILS.damp(this.joints.hips.position.y, this._hipTargetY || 0.96 * this.scale, 18, dt);
    }

    getHandWorldPos(isRight, out) {
      const h = isRight ? this.joints.rHand : this.joints.lHand;
      h.getWorldPosition(out);
      return out;
    }
  }

  return { PlayerModel };
})();
