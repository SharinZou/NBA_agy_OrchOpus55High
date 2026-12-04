const HUMAN = (() => {
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();

  function lathe(profile, segments = 14, phiStart = -Math.PI / 2) {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, segments, phiStart, Math.PI * 2);
  }

  function xform(geo, opts = {}) {
    const p = opts.pos || [0, 0, 0];
    const r = opts.rot || [0, 0, 0];
    const s = opts.scale || [1, 1, 1];
    _pos.set(p[0], p[1], p[2]);
    _euler.set(r[0], r[1], r[2], 'XYZ');
    _quat.setFromEuler(_euler);
    _scl.set(s[0], s[1], s[2]);
    _mat.compose(_pos, _quat, _scl);
    geo.applyMatrix4(_mat);
    return geo;
  }

  function setPart(geo, partId) {
    const count = geo.attributes.position.count;
    const arr = new Float32Array(count);
    arr.fill(partId);
    geo.setAttribute('aPart', new THREE.BufferAttribute(arr, 1));
    return geo;
  }

  function merge(list) {
    if (!list || list.length === 0) return null;
    const keepPart = !!list[0].attributes.aPart;
    const allowed = keepPart
      ? new Set(['position', 'normal', 'uv', 'aPart'])
      : new Set(['position', 'normal', 'uv']);

    const prepared = [];
    for (let i = 0; i < list.length; i++) {
      const src = list[i];
      const g = src.index ? src.toNonIndexed() : src.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        const cnt = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
      }
      if (keepPart && !g.attributes.aPart) {
        setPart(g, 0);
      }
      for (const name of Object.keys(g.attributes)) {
        if (!allowed.has(name)) g.deleteAttribute(name);
      }
      prepared.push(g);
      src.dispose();
    }

    const merged = BufferGeometryUtils.mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    return merged;
  }

  const MAT = {
    eyeWhite: new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.3 }),
    iris: new THREE.MeshStandardMaterial({ color: '#2b1a10', roughness: 0.2 }),
    hair: new THREE.MeshStandardMaterial({ color: '#141110', roughness: 0.9 }),
    whiteSock: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 }),
    blackSock: new THREE.MeshStandardMaterial({ color: '#171717', roughness: 0.8 }),
    whiteRubber: new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 }),
    kneePad: new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.7 }),
  };

  const skinCache = new Map();
  function getSkinMat(hex) {
    let m = skinCache.get(hex);
    if (!m) {
      m = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.55,
        clearcoat: 0.25,
        clearcoatRoughness: 0.5,
      });
      skinCache.set(hex, m);
    }
    return m;
  }

  const lipCache = new Map();
  function getLipMat(skinHex) {
    let m = lipCache.get(skinHex);
    if (!m) {
      const col = new THREE.Color(skinHex).multiplyScalar(0.75);
      m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.48 });
      lipCache.set(skinHex, m);
    }
    return m;
  }

  return { lathe, xform, setPart, merge, MAT, getSkinMat, getLipMat };
})();
