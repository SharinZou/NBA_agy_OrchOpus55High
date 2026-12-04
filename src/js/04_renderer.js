const RENDERER = (() => {
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#04060c');
  scene.fog = new THREE.FogExp2('#050811', 0.011);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 160);
  camera.position.set(0, 7.5, 17);
  camera.layers.enable(1);

  // Environment map from RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  // Custom Broadcast Grading + Vignette + Grain + Chromatic Aberration + Flash ShaderPass
  const BroadcastShader = {
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uReplay: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uFlash;
      uniform float uReplay;
      varying vec2 vUv;

      float rand(vec2 co) {
        return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec2 dir = vUv - 0.5;
        float dist = length(dir);
        // Subtle chromatic aberration near edges
        float ca = dist * 0.0022;
        vec2 off = dir * ca;
        float r = texture2D(tDiffuse, vUv + off).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - off).b;
        vec3 col = vec3(r, g, b);

        // Contrast 1.05 & Saturation 1.10
        col = (col - 0.5) * 1.05 + 0.5;
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, 1.10);

        // Replay warm cinematic tint
        if (uReplay > 0.5) {
          col *= vec3(1.06, 1.01, 0.92);
        }

        // Vignette
        float vig = smoothstep(0.95, 0.32, dist);
        col *= mix(0.72, 1.0, vig);

        // Subtle film grain
        float grain = (rand(vUv * 400.0 + uTime) - 0.5) * 0.022;
        col += grain;

        // Dunk white flash
        col = mix(col, vec3(1.0), clamp(uFlash, 0.0, 0.75));

        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
  };

  let composer = null;
  let renderPass = null;
  let bokehPass = null;
  let bloomPass = null;
  let gradePass = null;
  let smaaPass = null;
  let outputPass = null;
  let currentQuality = CONFIG.settings.quality;
  let flashValue = 0;

  function buildComposer(quality) {
    currentQuality = quality;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const pr = quality === 'low' ? 1 : quality === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);

    if (quality === 'low') {
      composer = null;
      bokehPass = null;
      return;
    }

    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);

    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    bokehPass = new BokehPass(scene, camera, {
      focus: 3.0,
      aperture: 0.0005,
      maxblur: 0.006,
    });
    bokehPass.enabled = false;
    composer.addPass(bokehPass);

    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.6, 0.85);
    composer.addPass(bloomPass);

    gradePass = new ShaderPass(BroadcastShader);
    composer.addPass(gradePass);

    smaaPass = new SMAAPass(w * pr, h * pr);
    composer.addPass(smaaPass);

    outputPass = new OutputPass();
    composer.addPass(outputPass);
  }

  function setQuality(q) {
    buildComposer(q);
  }

  function setDof(on, focus) {
    if (!bokehPass || currentQuality === 'low') return;
    bokehPass.enabled = !!on;
    if (typeof focus === 'number' && bokehPass.uniforms && bokehPass.uniforms.focus) {
      bokehPass.uniforms.focus.value = focus;
    }
  }

  function triggerFlash(amount = 0.45) {
    flashValue = Math.max(flashValue, amount);
  }

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = window.devicePixelRatio || 1;
    const pr = currentQuality === 'low' ? 1 : currentQuality === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    if (composer) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      if (bokehPass && typeof bokehPass.setSize === 'function') bokehPass.setSize(w, h);
      if (bloomPass) bloomPass.setSize(w, h);
      if (smaaPass) smaaPass.setSize(w * pr, h * pr);
    }
  }

  window.addEventListener('resize', onResize);
  buildComposer(CONFIG.settings.quality);

  function render(time, dt, isReplay = false) {
    flashValue = Math.max(0, flashValue - dt * 2.4);
    if (composer && currentQuality !== 'low') {
      gradePass.uniforms.uTime.value = time % 100;
      gradePass.uniforms.uFlash.value = flashValue;
      gradePass.uniforms.uReplay.value = isReplay ? 1 : 0;
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  return {
    renderer, scene, camera,
    setQuality, setDof, triggerFlash, render,
    getQuality: () => currentQuality,
  };
})();
