const PLAYER_MODEL = (() => {
  const SKIN_TONES = ['#f0c1a0', '#d89b72', '#a86942', '#6c4228', '#3e2416'];
  const SHOE_COLORS = ['#f59e0b', '#ef4444', '#38bdf8', '#22c55e', '#f8fafc', '#e879f9'];

  function makeJerseyTexture(team, playerData, isHome) {
    return UTILS.makeCanvasTexture(512, 512, (ctx, w, h) => {
      const bg = isHome ? '#f8fafc' : team.primary;
      const fg = isHome ? team.primary : (team.text === team.primary ? '#ffffff' : team.text);
      const trim = team.secondary;

      // Base fill
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle jersey mesh dot texture (2px grid, 5% opacity)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
      for (let y = 0; y < h; y += 6) {
        for (let x = 0; x < w; x += 6) {
          ctx.fillRect(x, y, 2, 2);
        }
      }

      // Side seam stripes (x = 0, 0.5W, W)
      ctx.fillStyle = trim;
      ctx.fillRect(0, 0, 18, h);
      ctx.fillRect(w * 0.5 - 18, 0, 36, h);
      ctx.fillRect(w - 18, 0, 18, h);

      // Collar & armhole trim arcs at top (y = 0..40)
      ctx.strokeStyle = trim;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w * 0.25, 0, 44, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.75, 0, 40, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      // Armhole accents
      ctx.beginPath();
      ctx.arc(0, 68, 38, -0.4 * Math.PI, 0.4 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.5, 68, 38, 0.6 * Math.PI, 1.4 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.5, 68, 38, -0.4 * Math.PI, 0.4 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w, 68, 38, 0.6 * Math.PI, 1.4 * Math.PI);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Front (center x = 0.25W): arched team abbr + outlined number
      const frontX = w * 0.25;
      const letters = team.id.split('');
      ctx.fillStyle = fg;
      ctx.font = '900 56px "Bebas Neue", Impact, sans-serif';
      const spread = 0.24;
      for (let i = 0; i < letters.length; i++) {
        const frac = letters.length > 1 ? i / (letters.length - 1) - 0.5 : 0;
        ctx.save();
        ctx.translate(frontX + frac * 76, 126 + Math.abs(frac) * 14);
        ctx.rotate(frac * spread);
        ctx.fillText(letters[i], 0, 0);
        ctx.restore();
      }

      ctx.font = '900 150px "Bebas Neue", Impact, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = trim;
      ctx.strokeText(String(playerData.num), frontX, 286);
      ctx.fillStyle = fg;
      ctx.fillText(String(playerData.num), frontX, 286);

      // Back (center x = 0.75W): last name + large number
      const backX = w * 0.75;
      const last = playerData.name.split(' ').slice(-1)[0].toUpperCase();
      ctx.fillStyle = fg;
      ctx.font = '700 44px "Bebas Neue", Impact, sans-serif';
      ctx.fillText(last, backX, 110);
      ctx.font = '900 160px "Bebas Neue", Impact, sans-serif';
      ctx.strokeStyle = trim;
      ctx.lineWidth = 6;
      ctx.strokeText(String(playerData.num), backX, 280);
      ctx.fillText(String(playerData.num), backX, 280);
    }).tex;
  }

  function makeShortsTexture(team, isHome) {
    return UTILS.makeCanvasTexture(256, 256, (ctx, w, h) => {
      const bg = isHome ? '#f1f5f9' : team.primary;
      const stripe = isHome ? team.primary : team.secondary;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Waistband
      ctx.fillStyle = stripe;
      ctx.fillRect(0, 0, w, 24);
      // Side vertical stripes (x = 0, 0.5W, W)
      ctx.fillRect(0, 0, 14, h);
      ctx.fillRect(w * 0.5 - 14, 0, 28, h);
      ctx.fillRect(w - 14, 0, 14, h);
      // Bottom hem accent
      ctx.fillRect(0, h - 10, w, 10);
    }).tex;
  }

  function attachGrouped(parent, groups) {
    for (const [mat, list] of groups) {
      if (!list.length) continue;
      const merged = HUMAN.merge(list);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  class PlayerModel {
    constructor(team, playerData, isHome) {
      this.team = team;
      this.data = playerData;
      this.isHome = isHome;

      const scale = playerData.height / 1.98;
      const bulk = playerData.bulk || 1.0;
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

      // Skeleton hierarchy (UNCHANGED)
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
      const s = scale;
      const b = bulk;
      const skinCol = SKIN_TONES[playerData.skin % SKIN_TONES.length];
      const skinMat = HUMAN.getSkinMat(skinCol);
      const lipMat = HUMAN.getLipMat(skinCol);
      const hairMat = HUMAN.MAT.hair;
      const jerseyTex = makeJerseyTexture(team, playerData, isHome);
      const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.72 });
      const shortsTex = makeShortsTexture(team, isHome);
      const shortsMat = new THREE.MeshStandardMaterial({ map: shortsTex, roughness: 0.75 });
      const shoeCol = SHOE_COLORS[(playerData.num + (isHome ? 0 : 2)) % SHOE_COLORS.length];
      const shoeMat = new THREE.MeshStandardMaterial({ color: shoeCol, roughness: 0.42 });
      const shoeAccentMat = new THREE.MeshStandardMaterial({
        color: isHome ? team.primary : team.secondary,
        roughness: 0.45,
      });
      const sleeveMat = new THREE.MeshStandardMaterial({ color: team.primary, roughness: 0.6 });
      const wristMat = new THREE.MeshStandardMaterial({
        color: isHome ? team.primary : '#f8fafc',
        roughness: 0.7,
      });
      const sockMat = (!isHome && team.secondary.toLowerCase() === '#111111')
        ? HUMAN.MAT.blackSock
        : HUMAN.MAT.whiteSock;

      const xf = HUMAN.xform;
      const scaledLathe = (profile, seg = 14) =>
        HUMAN.lathe(profile.map(([r, y]) => [r * s, y * s]), seg, -Math.PI / 2);

      // 1. Neck
      attachGrouped(neck, [[skinMat, [
        xf(new THREE.CylinderGeometry(0.055 * s, 0.06 * s, 0.12 * s, 10), { pos: [0, 0.04 * s, 0] }),
      ]]]);

      // 2. Sculpted Head with 3D facial features, hair styles, beard, headband
      const headSkin = [
        xf(new THREE.SphereGeometry(0.115 * s, 16, 12), { pos: [0, 0.06 * s, 0], scale: [0.9, 1.1, 1.0] }),
        xf(new THREE.SphereGeometry(0.085 * s, 14, 10), { pos: [0, 0.005 * s, 0.02 * s], scale: [0.95, 0.72, 0.95] }),
        xf(new THREE.SphereGeometry(0.022 * s, 10, 8), { pos: [-0.104 * s, 0.055 * s, 0], scale: [0.45, 1, 0.75] }),
        xf(new THREE.SphereGeometry(0.022 * s, 10, 8), { pos: [0.104 * s, 0.055 * s, 0], scale: [0.45, 1, 0.75] }),
        xf(new THREE.SphereGeometry(0.017 * s, 10, 8), { pos: [0, 0.045 * s, 0.112 * s], scale: [0.75, 1.25, 1.1] }),
        xf(new THREE.SphereGeometry(0.012 * s, 10, 8), { pos: [0, 0.03 * s, 0.12 * s] }),
      ];
      const headEyeWhite = [
        xf(new THREE.SphereGeometry(0.016 * s, 10, 8), { pos: [-0.037 * s, 0.075 * s, 0.098 * s], scale: [1, 0.75, 0.55] }),
        xf(new THREE.SphereGeometry(0.016 * s, 10, 8), { pos: [0.037 * s, 0.075 * s, 0.098 * s], scale: [1, 0.75, 0.55] }),
      ];
      const headIris = [
        xf(new THREE.SphereGeometry(0.0085 * s, 10, 8), { pos: [-0.037 * s, 0.075 * s, 0.106 * s] }),
        xf(new THREE.SphereGeometry(0.0085 * s, 10, 8), { pos: [0.037 * s, 0.075 * s, 0.106 * s] }),
      ];
      const headLips = [
        xf(new THREE.CapsuleGeometry(0.0055 * s, 0.026 * s, 4, 8), { pos: [0, 0.012 * s, 0.103 * s], rot: [0, 0, Math.PI / 2] }),
        xf(new THREE.CapsuleGeometry(0.0065 * s, 0.024 * s, 4, 8), { pos: [0, 0.003 * s, 0.1 * s], rot: [0, 0, Math.PI / 2] }),
      ];
      const headHair = [
        xf(new THREE.BoxGeometry(0.032 * s, 0.0065 * s, 0.008 * s), { pos: [-0.037 * s, 0.097 * s, 0.104 * s], rot: [0, 0, 0.12] }),
        xf(new THREE.BoxGeometry(0.032 * s, 0.0065 * s, 0.008 * s), { pos: [0.037 * s, 0.097 * s, 0.104 * s], rot: [0, 0, -0.12] }),
      ];

      const hairStyle = playerData.hair || 'short';
      if (hairStyle === 'buzz') {
        headHair.push(xf(new THREE.SphereGeometry(0.116 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), {
          pos: [0, 0.082 * s, -0.012 * s], scale: [0.91, 1.05, 1.0],
        }));
      } else if (hairStyle === 'short') {
        headHair.push(xf(new THREE.SphereGeometry(0.120 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), {
          pos: [0, 0.084 * s, -0.014 * s], scale: [0.92, 1.06, 1.02],
        }));
      } else if (hairStyle === 'afro') {
        headHair.push(xf(new THREE.SphereGeometry(0.136 * s, 16, 12), {
          pos: [0, 0.148 * s, -0.052 * s], scale: [0.96, 0.78, 0.90],
        }));
      } else if (hairStyle === 'braids') {
        headHair.push(xf(new THREE.SphereGeometry(0.116 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), {
          pos: [0, 0.082 * s, -0.012 * s], scale: [0.91, 1.05, 1.0],
        }));
        for (let k = 0; k < 8; k++) {
          const ang = Math.PI * 0.62 + (k / 7) * (Math.PI * 0.76);
          const bx = Math.sin(ang) * 0.105 * s;
          const bz = Math.cos(ang) * 0.105 * s;
          headHair.push(xf(new THREE.CylinderGeometry(0.007 * s, 0.006 * s, 0.12 * s, 6), {
            pos: [bx, 0.01 * s, bz],
          }));
        }
      } else if (hairStyle === 'hightop') {
        headHair.push(xf(new THREE.SphereGeometry(0.116 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), {
          pos: [0, 0.082 * s, -0.012 * s], scale: [0.91, 1.05, 1.0],
        }));
        headHair.push(xf(new THREE.CylinderGeometry(0.095 * s, 0.105 * s, 0.09 * s, 14), {
          pos: [0, 0.165 * s, -0.015 * s], scale: [0.90, 1, 0.95],
        }));
      }

      if (playerData.beard) {
        headHair.push(xf(new THREE.SphereGeometry(0.088 * s, 14, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), {
          pos: [0, 0.01 * s, 0.022 * s], scale: [0.98, 0.8, 1.0],
        }));
      }

      const headGroups = [
        [skinMat, headSkin],
        [HUMAN.MAT.eyeWhite, headEyeWhite],
        [HUMAN.MAT.iris, headIris],
        [lipMat, headLips],
        [hairMat, headHair],
      ];
      if (playerData.band) {
        headGroups.push([sleeveMat, [
          xf(new THREE.CylinderGeometry(0.112 * s, 0.116 * s, 0.026 * s, 16), {
            pos: [0, 0.122 * s, 0], scale: [0.92, 1, 1.02],
          }),
        ]]);
      }
      attachGrouped(head, headGroups);

      // 3. V-Tapered Athletic Torso (chest)
      const torsoProfile = [
        [0.150, -0.33], [0.146, -0.24], [0.140, -0.14], [0.152, -0.04],
        [0.172, 0.06], [0.182, 0.14], [0.176, 0.20], [0.150, 0.245], [0.075, 0.27],
      ];
      attachGrouped(chest, [[jerseyMat, [
        xf(scaledLathe(torsoProfile, 16), { scale: [b, 1, 0.68 * b] }),
      ]]]);

      // 4. Shoulders (Deltoids), Arms, Wristbands, Articulated Hands
      const upperArmProf = [[0.040, -0.27], [0.046, -0.20], [0.053, -0.12], [0.058, -0.06], [0.055, 0]];
      const foreArmProf = [[0.029, -0.24], [0.038, -0.15], [0.045, -0.05], [0.040, 0]];
      const fingerZs = [-0.024, -0.008, 0.008, 0.024];

      for (const side of [-1, 1]) {
        const isRight = side > 0;
        const sh = isRight ? rShoulder : lShoulder;
        const ua = isRight ? rUpperArm : lUpperArm;
        const fa = isRight ? rForeArm : lForeArm;
        const ha = isRight ? rHand : lHand;

        attachGrouped(sh, [[skinMat, [
          xf(new THREE.SphereGeometry(0.072 * s, 12, 10), { pos: [side * -0.015 * s, -0.01 * s, 0], scale: [b, 0.95, 1.12 * b] }),
        ]]]);

        attachGrouped(ua, [[skinMat, [
          xf(scaledLathe(upperArmProf, 12), { scale: [b, 1, b] }),
          xf(new THREE.SphereGeometry(0.042 * s, 10, 8), { pos: [0, -0.275 * s, 0], scale: [b, 1, b] }),
        ]]]);

        const useSleeve = isRight && playerData.band;
        const faMat = useSleeve ? sleeveMat : skinMat;
        const faScl = useSleeve ? 1.06 * b : b;
        attachGrouped(fa, [
          [faMat, [xf(scaledLathe(foreArmProf, 12), { scale: [faScl, 1, faScl] })]],
          [wristMat, [xf(new THREE.TorusGeometry(0.033 * s * b, 0.008 * s, 8, 14), { pos: [0, -0.215 * s, 0], rot: [Math.PI / 2, 0, 0] })]],
        ]);

        const handGeos = [
          xf(new THREE.SphereGeometry(1, 10, 8), { pos: [0, -0.045 * s, 0], scale: [0.018 * s, 0.048 * s, 0.04 * s] }),
          xf(new THREE.CapsuleGeometry(0.009 * s, 0.035 * s, 4, 6), { pos: [side * 0.012 * s, -0.06 * s, 0.045 * s], rot: [-0.6, 0, 0] }),
        ];
        for (let f = 0; f < 4; f++) {
          handGeos.push(xf(new THREE.CapsuleGeometry(0.0085 * s, 0.045 * s, 4, 6), {
            pos: [0, -0.105 * s, fingerZs[f] * s], rot: [0.15, 0, 0],
          }));
        }
        attachGrouped(ha, [[skinMat, handGeos]]);
      }

      // 5. Shorts (hips + dual trouser legs), Shins (calves + socks + optional knee pad), Multi-part Shoes
      attachGrouped(hips, [[shortsMat, [
        xf(scaledLathe([[0.150, -0.13], [0.158, -0.02], [0.160, 0.08], [0.155, 0.11]], 14), { scale: [b, 1, 0.75 * b] }),
      ]]]);

      const legTubeProf = [[0.112, -0.33], [0.106, -0.12], [0.100, 0]];
      const calfProf = [[0.036, -0.40], [0.038, -0.33], [0.050, -0.24], [0.064, -0.14], [0.060, -0.08], [0.052, 0]];
      const hasKneePad = (playerData.num % 4 === 1);

      for (const side of [-1, 1]) {
        const th = side > 0 ? rThigh : lThigh;
        const sh = side > 0 ? rShin : lShin;
        const ft = side > 0 ? rFoot : lFoot;

        attachGrouped(th, [
          [shortsMat, [
            xf(scaledLathe(legTubeProf, 12), { pos: [0, 0.02 * s, 0], scale: [b, 1, b] }),
          ]],
          [skinMat, [
            xf(new THREE.CylinderGeometry(0.066 * s * b, 0.056 * s * b, 0.16 * s, 12), { pos: [0, -0.34 * s, 0] }),
          ]],
        ]);

        const shinGroups = [
          [skinMat, [
            xf(new THREE.SphereGeometry(0.056 * s, 10, 8), { pos: [0, 0, 0], scale: [b, 1, b] }),
            xf(scaledLathe(calfProf, 12), { scale: [b, 1, b] }),
          ]],
          [sockMat, [
            xf(new THREE.CylinderGeometry(0.043 * s * b, 0.041 * s * b, 0.16 * s, 12), { pos: [0, -0.32 * s, 0] }),
          ]],
        ];
        if (hasKneePad) {
          shinGroups.push([HUMAN.MAT.kneePad, [
            xf(new THREE.CylinderGeometry(0.062 * s * b, 0.062 * s * b, 0.10 * s, 12), { pos: [0, -0.05 * s, 0] }),
          ]]);
        }
        attachGrouped(sh, shinGroups);

        attachGrouped(ft, [
          [HUMAN.MAT.whiteRubber, [
            xf(new THREE.BoxGeometry(0.112 * s, 0.032 * s, 0.29 * s), { pos: [0, -0.064 * s, 0.05 * s] }),
            xf(new THREE.SphereGeometry(1, 10, 8), { pos: [0, -0.045 * s, 0.16 * s], scale: [0.05 * s, 0.03 * s, 0.05 * s] }),
          ]],
          [shoeMat, [
            xf(new THREE.SphereGeometry(1, 12, 10), { pos: [0, -0.036 * s, 0.045 * s], scale: [0.056 * s, 0.05 * s, 0.135 * s] }),
            xf(new THREE.CylinderGeometry(0.047 * s, 0.047 * s, 0.05 * s, 10), { pos: [0, -0.005 * s, -0.01 * s] }),
          ]],
          [shoeAccentMat, [
            xf(new THREE.BoxGeometry(0.114 * s, 0.012 * s, 0.12 * s), { pos: [0, -0.03 * s, 0.04 * s] }),
          ]],
        ]);
      }

      // Under-foot Selection Ring (UNCHANGED)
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
          const bounce = Math.sin(t * 9.0);
          this.setPoseTarget('rUpperArm', -0.45 + bounce * 0.22, 0, -0.25);
          this.setPoseTarget('rForeArm', -0.75 - bounce * 0.35, 0, 0);
          this.setPoseTarget('lUpperArm', -0.35, 0, 0.35);
          this.setPoseTarget('lForeArm', -0.7, 0, 0);
          break;
        }
        case 'shoot': {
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
            this.setPoseTarget('spine', -0.15, 0, 0);
            this.setPoseTarget('rUpperArm', -2.85, 0, -0.15);
            this.setPoseTarget('rForeArm', -0.25, 0, 0);
            this.setPoseTarget('lUpperArm', -2.55, 0, 0.2);
            this.setPoseTarget('lThigh', -0.45, 0, 0);
            this.setPoseTarget('rThigh', -0.45, 0, 0);
            this.setPoseTarget('lShin', 0.85, 0, 0);
            this.setPoseTarget('rShin', 0.85, 0, 0);
          } else {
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

      this.targets.hips.y = 0;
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
