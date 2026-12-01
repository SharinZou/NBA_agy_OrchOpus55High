const COURT = (() => {
  const group = new THREE.Group();
  RENDERER.scene.add(group);

  // Outer arena dark subfloor
  const outerMat = new THREE.MeshStandardMaterial({ color: '#0c101b', roughness: 0.78, metalness: 0.1 });
  const outerFloor = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), outerMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.008;
  outerFloor.receiveShadow = true;
  group.add(outerFloor);

  // Court surface dimensions include apron around the 28.65 x 15.24 playing lines
  const SURF_W = CONFIG.COURT_LEN + 3.2; // 31.85m
  const SURF_H = CONFIG.COURT_WID + 2.6; // 17.84m

  let courtMesh = null;
  let reflector = null;
  let courtTex = null;
  let roughTex = null;
  let currentTeamId = null;

  function drawCourtTextures(team) {
    const W = 4096;
    const H = 2048;
    const rng = UTILS.mulberry32(20261126);

    // Coordinate mapping from court meters (x in [-SURF_W/2, SURF_W/2], z in [-SURF_H/2, SURF_H/2]) to canvas px
    const pxPerM_X = W / SURF_W;
    const pxPerM_Y = H / SURF_H;
    const cx = W / 2;
    const cy = H / 2;
    const mx = (x) => cx + x * pxPerM_X;
    const mz = (z) => cy + z * pxPerM_Y;

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = W;
    colorCanvas.height = H;
    const ctx = colorCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = W;
    roughCanvas.height = H;
    const rctx = roughCanvas.getContext('2d');

    // Roughness base: 0.35 -> rgb(89,89,89)
    rctx.fillStyle = 'rgb(90, 90, 90)';
    rctx.fillRect(0, 0, W, H);

    // 1. Hardwood planks (~7.5cm wide)
    const plankH = Math.max(4, Math.round(0.075 * pxPerM_Y));
    const baseColors = ['#c8915a', '#cf9860', '#d49f66', '#d9a46b', '#c48c55'];
    for (let y = 0; y < H; y += plankH) {
      let x = -Math.floor(rng() * 140);
      while (x < W) {
        const len = 110 + Math.floor(rng() * 240);
        const col = baseColors[Math.floor(rng() * baseColors.length)];
        ctx.fillStyle = col;
        ctx.fillRect(x, y, len, plankH);

        // Subtle grain streaks
        ctx.fillStyle = rng() > 0.5 ? 'rgba(110, 62, 24, 0.08)' : 'rgba(255, 224, 180, 0.07)';
        for (let g = 0; g < 3; g++) {
          const gy = y + Math.floor(rng() * plankH);
          ctx.fillRect(x, gy, len, 1);
        }
        // Plank seam
        ctx.fillStyle = 'rgba(70, 38, 14, 0.22)';
        ctx.fillRect(x, y, len, 1);
        ctx.fillRect(x, y, 1, plankH);

        // Slight plank roughness variation
        const rv = 84 + Math.floor(rng() * 16);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(x, y, len, plankH);

        x += len;
      }
    }

    // 2. Painted apron outside court lines
    const hl = CONFIG.HALF_LEN;
    const hw = CONFIG.HALF_WID;
    ctx.fillStyle = team.primary;
    // Top & bottom sidelines apron
    ctx.fillRect(0, 0, W, mz(-hw));
    ctx.fillRect(0, mz(hw), W, H - mz(hw));
    // Left & right baseline apron
    ctx.fillRect(0, 0, mx(-hl), H);
    ctx.fillRect(mx(hl), 0, W - mx(hl), H);

    // Paint apron glossier roughness (0.25 -> rgb(64,64,64))
    rctx.fillStyle = 'rgb(64,64,64)';
    rctx.fillRect(0, 0, W, mz(-hw));
    rctx.fillRect(0, mz(hw), W, H - mz(hw));
    rctx.fillRect(0, 0, mx(-hl), H);
    rctx.fillRect(mx(hl), 0, W - mx(hl), H);

    // 3. Key / Paint areas on both ends
    const keyW = CONFIG.KEY_WIDTH;
    const ftX = hl - CONFIG.FT_DIST_FROM_BASELINE; // 8.525
    const paintPaint = (sign) => {
      const xStart = sign > 0 ? mx(ftX) : mx(-hl);
      const xEnd = sign > 0 ? mx(hl) : mx(-ftX);
      ctx.fillStyle = team.primary;
      ctx.fillRect(xStart, mz(-keyW / 2), xEnd - xStart, mz(keyW / 2) - mz(-keyW / 2));
      rctx.fillStyle = 'rgb(64,64,64)';
      rctx.fillRect(xStart, mz(-keyW / 2), xEnd - xStart, mz(keyW / 2) - mz(-keyW / 2));
    };
    paintPaint(1);
    paintPaint(-1);

    // 4. Center court logo
    ctx.save();
    const logoR = 1.83 * pxPerM_X;
    ctx.beginPath();
    ctx.arc(cx, cy, logoR, 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = team.secondary;
    ctx.stroke();

    ctx.fillStyle = team.text;
    ctx.font = `900 ${Math.round(logoR * 0.78)}px "Bebas Neue", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(team.id, cx, cy + 4);
    ctx.restore();

    // Baseline team text + NBA watermark
    ctx.save();
    ctx.fillStyle = team.text;
    ctx.font = '900 72px "Bebas Neue", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(mx(-hl - 0.8), cy);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`${team.city.toUpperCase()} ${team.name.toUpperCase()}`, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = team.text;
    ctx.font = '900 72px "Bebas Neue", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(mx(hl + 0.8), cy);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(`${team.city.toUpperCase()} ${team.name.toUpperCase()}`, 0, 0);
    ctx.restore();

    // "NBA" near sideline
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px "Bebas Neue", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NBA · HOOPS LEGENDS', cx, mz(hw + 0.65));
    ctx.fillText('NBA · HOOPS LEGENDS', cx, mz(-hw - 0.65));
    ctx.restore();

    // 5. White Court Lines
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 7;

    // Outer boundary
    ctx.strokeRect(mx(-hl), mz(-hw), mx(hl) - mx(-hl), mz(hw) - mz(-hw));

    // Half-court line & circle
    ctx.beginPath();
    ctx.moveTo(cx, mz(-hw));
    ctx.lineTo(cx, mz(hw));
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 1.83 * pxPerM_X, 0, Math.PI * 2);
    ctx.stroke();

    // Keys, FT circles, Restricted arcs, Three-point lines on both ends
    for (const sign of [-1, 1]) {
      const bx = sign > 0 ? hl : -hl;
      const fx = sign > 0 ? ftX : -ftX;
      const rx = sign > 0 ? CONFIG.RIM_X : -CONFIG.RIM_X;

      // Key box
      ctx.strokeRect(
        Math.min(mx(bx), mx(fx)),
        mz(-keyW / 2),
        Math.abs(mx(bx) - mx(fx)),
        mz(keyW / 2) - mz(-keyW / 2)
      );

      // Free throw circle
      ctx.beginPath();
      ctx.arc(mx(fx), cy, 1.83 * pxPerM_X, 0, Math.PI * 2);
      ctx.stroke();

      // Restricted area arc
      ctx.beginPath();
      if (sign > 0) ctx.arc(mx(rx), cy, 1.22 * pxPerM_X, Math.PI * 0.5, Math.PI * 1.5);
      else ctx.arc(mx(rx), cy, 1.22 * pxPerM_X, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Three-point line (arc radius 7.24m, corner z = ±6.71m)
      const r3 = CONFIG.THREE_ARC_RADIUS;
      const cz = CONFIG.THREE_CORNER_Z;
      const dxCorner = Math.sqrt(Math.max(0, r3 * r3 - cz * cz));
      const xCornerMeet = rx - sign * dxCorner;

      ctx.beginPath();
      ctx.moveTo(mx(bx), mz(-cz));
      ctx.lineTo(mx(xCornerMeet), mz(-cz));
      const ang1 = Math.atan2(-cz, xCornerMeet - rx);
      const ang2 = Math.atan2(cz, xCornerMeet - rx);
      ctx.arc(mx(rx), cy, r3 * pxPerM_X, ang1, ang2, sign > 0);
      ctx.lineTo(mx(bx), mz(cz));
      ctx.stroke();
    }

    const cTex = new THREE.CanvasTexture(colorCanvas);
    cTex.colorSpace = THREE.SRGBColorSpace;
    cTex.anisotropy = 8;
    const rTex = new THREE.CanvasTexture(roughCanvas);
    rTex.anisotropy = 4;
    return { cTex, rTex };
  }

  function buildReflectorIfNeeded() {
    const q = RENDERER.getQuality();
    if (q === 'high') {
      if (!reflector) {
        const refGeo = new THREE.PlaneGeometry(SURF_W, SURF_H);
        reflector = new Reflector(refGeo, {
          clipBias: 0.003,
          textureWidth: Math.max(256, Math.floor(window.innerWidth * 0.5)),
          textureHeight: Math.max(256, Math.floor(window.innerHeight * 0.5)),
          color: 0x888888,
        });
        reflector.rotation.x = -Math.PI / 2;
        reflector.position.y = -0.002;
        reflector.renderOrder = 0;
        group.add(reflector);
      }
      if (courtMesh) {
        courtMesh.material.transparent = true;
        courtMesh.material.opacity = 0.86;
        courtMesh.material.needsUpdate = true;
      }
    } else {
      if (reflector) {
        group.remove(reflector);
        reflector.dispose();
        reflector = null;
      }
      if (courtMesh) {
        courtMesh.material.transparent = false;
        courtMesh.material.opacity = 1.0;
        courtMesh.material.needsUpdate = true;
      }
    }
  }

  function setHomeTeam(team) {
    if (currentTeamId === team.id && courtMesh) return;
    currentTeamId = team.id;
    const { cTex, rTex } = drawCourtTextures(team);
    if (courtTex) courtTex.dispose();
    if (roughTex) roughTex.dispose();
    courtTex = cTex;
    roughTex = rTex;

    if (!courtMesh) {
      const geo = new THREE.PlaneGeometry(SURF_W, SURF_H);
      const mat = new THREE.MeshStandardMaterial({
        map: courtTex,
        roughnessMap: roughTex,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.7,
        transparent: RENDERER.getQuality() === 'high',
        opacity: RENDERER.getQuality() === 'high' ? 0.86 : 1.0,
      });
      courtMesh = new THREE.Mesh(geo, mat);
      courtMesh.rotation.x = -Math.PI / 2;
      courtMesh.position.y = 0;
      courtMesh.receiveShadow = true;
      courtMesh.renderOrder = 1;
      group.add(courtMesh);
    } else {
      courtMesh.material.map = courtTex;
      courtMesh.material.roughnessMap = roughTex;
      courtMesh.material.needsUpdate = true;
    }
    buildReflectorIfNeeded();
  }

  function onQualityChange() {
    buildReflectorIfNeeded();
  }

  // Initialize with Lakers
  setHomeTeam(CONFIG.TEAMS[0]);

  return { group, setHomeTeam, onQualityChange };
})();
