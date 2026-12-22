import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const { gsap, ScrollTrigger, ScrollToPlugin } = window;
gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

// ══════════════════════════════════════════════════════════════════
// 1. SHARED SINGLE-CONTEXT 3D GLB SHOWCASE ENGINE
//    - 1 WebGL context for the entire site (prevents context loss)
//    - Shared GLB geometry/material/texture cache (loads each file once)
//    - Viewport culling + adaptive DPR (smooth on low-end devices)
// ══════════════════════════════════════════════════════════════════
const Aurum3D = (function createAurum3DEngine() {
  const isLowEnd =
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const MAX_DPR = isLowEnd ? 1.15 : Math.min(window.devicePixelRatio || 1, 1.5);
  const IDLE_FPS_MS = isLowEnd ? 32 : 16;

  // Single offscreen WebGLRenderer shared across every .glb-stage
  const glCanvas = document.createElement('canvas');
  let glWidth = 640;
  let glHeight = 480;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(glWidth, glHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.44;
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const scene = new THREE.Scene();
  scene.environment = envTexture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = 1.55;
  }

  // Luxury 3-point jewellery lighting rig (champagne key + cool diamond rim + bottom bounce)
  const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.4);
  keyLight.position.set(2.8, 3.6, 4.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xeef4ff, 1.55);
  rimLight.position.set(-3.4, 2.2, 2.4);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xffe6c7, 1.25);
  fillLight.position.set(0.4, -3.2, 2.8);
  scene.add(fillLight);

  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);

  // Fast single-file Meshopt + GLTF loader with cached normalized template per URL
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const modelCache = new Map();
  const readyModels = new Set();

  function loadWithRetry(url, retriesLeft = 2) {
    return new Promise((resolve, reject) => {
      Promise.resolve(MeshoptDecoder.ready)
        .then(() => {
          gltfLoader.load(
            url,
            (gltf) => {
              const root = gltf.scene;
              const box = new THREE.Box3().setFromObject(root);
              const size = box.getSize(new THREE.Vector3());
              const center = box.getCenter(new THREE.Vector3());
              root.position.sub(center);

              const maxDim = Math.max(size.x, size.y, size.z) || 1;
              const wrapper = new THREE.Group();
              root.scale.setScalar(2.0 / maxDim);
              wrapper.add(root);
              readyModels.add(url);
              resolve(wrapper);
            },
            undefined,
            (err) => {
              if (retriesLeft > 0) {
                setTimeout(() => {
                  loadWithRetry(url, retriesLeft - 1).then(resolve, reject);
                }, 600);
              } else {
                reject(err);
              }
            }
          );
        })
        .catch(reject);
    });
  }

  function loadModel(url) {
    if (!modelCache.has(url)) {
      modelCache.set(
        url,
        loadWithRetry(url).catch((err) => {
          modelCache.delete(url);
          throw err;
        })
      );
    }
    return modelCache.get(url);
  }

  function isModelReady(url) {
    return readyModels.has(url);
  }

  // Framing presets tailored to each model's geometry & section layout
  const PRESETS = {
    'hero-ring':     { camPos: [0, 0.14, 5.15], targetY: -0.14, rotX: 0.34, rotY: -0.68, mode: 'spin',  speed: 0.24, amp: 0 },
    'hero-pendant':  { camPos: [0, 0.04, 5.10], targetY: -0.14, rotX: 0.08, rotY: 0.18,  mode: 'swing', speed: 0.48, amp: 0.42 },
    'hero-earrings': { camPos: [0, 0.02, 5.05], targetY: -0.14, rotX: 0.05, rotY: -0.16, mode: 'swing', speed: 0.45, amp: 0.44 },

    'card-pendant':   { camPos: [0, 0.02, 3.95], targetY: 0, rotX: 0.06, rotY: 0.15,  mode: 'swing', speed: 0.50, amp: 0.38 },
    'card-bracelet':  { camPos: [0, 2.05, 3.30], targetY: 0, rotX: 0.0,  rotY: 0.24,  mode: 'swing', speed: 0.46, amp: 0.52 },
    'card-earrings':  { camPos: [0, 0.02, 3.85], targetY: 0, rotX: 0.04, rotY: -0.12, mode: 'swing', speed: 0.48, amp: 0.38 },
    'card-earrings2': { camPos: [0, 0.00, 3.95], targetY: 0, rotX: 0.04, rotY: 0.12,  mode: 'swing', speed: 0.52, amp: 0.40 },

    'hj-ring':       { camPos: [0, 0.15, 3.65], targetY: 0, rotX: 0.42, rotY: -0.58, mode: 'spin',  speed: 0.20, amp: 0 },

    'phil-earrings':  { camPos: [0, 0.02, 3.90], targetY: 0, rotX: 0.04, rotY: -0.12, mode: 'swing', speed: 0.42, amp: 0.34 },
    'phil-bracelet':  { camPos: [0, 2.05, 3.35], targetY: 0, rotX: 0.0,  rotY: 0.22,  mode: 'swing', speed: 0.40, amp: 0.48 },
    'phil-pendant':   { camPos: [0, 0.02, 3.95], targetY: 0, rotX: 0.06, rotY: 0.14,  mode: 'swing', speed: 0.42, amp: 0.34 },
    'phil-earrings2': { camPos: [0, 0.00, 4.00], targetY: 0, rotX: 0.04, rotY: 0.12,  mode: 'swing', speed: 0.44, amp: 0.36 },

    'fp-earrings':   { camPos: [0, 0.03, 4.35], targetY: 0, rotX: 0.04, rotY: -0.14, mode: 'swing', speed: 0.42, amp: 0.34, desktopOffsetX: -0.92 },

    'lb-ring':       { camPos: [0, 0.15, 3.95], targetY: 0, rotX: 0.36, rotY: -0.55, mode: 'spin',  speed: 0.22, amp: 0 },
    'lb-pendant':    { camPos: [0, 0.02, 4.00], targetY: 0, rotX: 0.06, rotY: 0.14,  mode: 'swing', speed: 0.45, amp: 0.34 },
    'lb-bracelet':   { camPos: [0, 2.00, 3.35], targetY: 0, rotX: 0.0,  rotY: 0.20,  mode: 'swing', speed: 0.42, amp: 0.48 },
    'lb-earrings':   { camPos: [0, 0.02, 3.95], targetY: 0, rotX: 0.04, rotY: -0.14, mode: 'swing', speed: 0.44, amp: 0.36 },
    'lb-earrings2':  { camPos: [0, 0.00, 4.05], targetY: 0, rotX: 0.04, rotY: 0.14,  mode: 'swing', speed: 0.46, amp: 0.36 },
  };

  const stages = new Map();
  const visibleStages = new Set();
  let lastRenderTime = 0;

  function ensureGlBufferSize(w, h) {
    if (w <= glWidth && h <= glHeight) return;
    glWidth = Math.max(glWidth, w);
    glHeight = Math.max(glHeight, h);
    renderer.setSize(glWidth, glHeight, false);
  }

  function syncStageCanvasSize(stage) {
    const rect = stage.el.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const cap = stage.isShowcase ? MAX_DPR : Math.min(MAX_DPR, 1.25);
    const pxW = Math.max(2, Math.round(cssW * cap));
    const pxH = Math.max(2, Math.round(cssH * cap));
    if (stage.canvas.width !== pxW || stage.canvas.height !== pxH) {
      stage.canvas.width = pxW;
      stage.canvas.height = pxH;
    }
    stage.pxW = pxW;
    stage.pxH = pxH;
  }

  function attachStageMesh(stage, url, presetName) {
    stage.url = url;
    stage.preset = PRESETS[presetName] || PRESETS['card-pendant'];
    stage.userYaw = 0;
    stage.userPitch = 0;
    stage.velYaw = 0;
    stage.velPitch = 0;
    stage.phase = Math.random() * Math.PI * 2;
    if (!stage.mesh) {
      stage.el.classList.add('is-loading');
    }

    const reqId = ++stage.reqId;
    loadModel(url)
      .then((template) => {
        if (stage.reqId !== reqId) return;
        stage.mesh = template.clone();
        stage.el.classList.remove('is-loading');
        stage.el.classList.add('is-ready');
        stage.needsPaint = true;
      })
      .catch((err) => {
        console.error('Failed to load GLB:', url, err);
      });
  }

  function registerStage(el) {
    const url = el.dataset.glb;
    if (!url) return null;
    const presetName = el.dataset.preset || 'card-pendant';

    const canvas = document.createElement('canvas');
    canvas.className = 'glb-canvas';
    el.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    const stage = {
      el,
      canvas,
      ctx,
      isHero: el.classList.contains('glb-stage--hero'),
      isShowcase:
        el.classList.contains('glb-stage--hero') ||
        el.classList.contains('glb-stage--fp') ||
        el.classList.contains('hj-img'),
      mesh: null,
      preset: PRESETS[presetName] || PRESETS['card-pendant'],
      url,
      reqId: 0,
      pxW: 0,
      pxH: 0,
      hovered: false,
      dragging: false,
      lastX: 0,
      lastY: 0,
      userYaw: 0,
      userPitch: 0,
      velYaw: 0,
      velPitch: 0,
      phase: Math.random() * Math.PI * 2,
      needsPaint: true,
    };

    // Interactive drag-to-rotate without blocking vertical scroll
    el.addEventListener('mouseenter', () => { stage.hovered = true; });
    el.addEventListener('mouseleave', () => { stage.hovered = false; });

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      stage.dragging = true;
      stage.lastX = e.clientX;
      stage.lastY = e.clientY;
      stage.velYaw = 0;
      stage.velPitch = 0;
    });

    window.addEventListener('pointermove', (e) => {
      if (!stage.dragging) return;
      const dx = e.clientX - stage.lastX;
      const dy = e.clientY - stage.lastY;
      stage.lastX = e.clientX;
      stage.lastY = e.clientY;
      const deltaYaw = dx * 0.01;
      const deltaPitch = dy * 0.008;
      stage.userYaw += deltaYaw;
      stage.userPitch = Math.max(-0.85, Math.min(0.85, stage.userPitch + deltaPitch));
      stage.velYaw = deltaYaw;
      stage.velPitch = deltaPitch;
      stage.needsPaint = true;
    });

    const endDrag = () => { stage.dragging = false; };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    stages.set(el, stage);
    syncStageCanvasSize(stage);
    return stage;
  }

  // Render only stages currently visible in the viewport
  const visibleObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const stage = stages.get(entry.target);
        if (!stage) return;
        if (entry.isIntersecting) {
          visibleStages.add(stage);
          stage.needsPaint = true;
        } else {
          visibleStages.delete(stage);
        }
      });
    },
    { threshold: 0.01 }
  );

  function renderStage(stage, elapsedSec) {
    if (!stage.mesh) return;
    syncStageCanvasSize(stage);
    const { pxW, pxH, preset } = stage;
    if (pxW < 2 || pxH < 2) return;

    ensureGlBufferSize(pxW, pxH);

    // Damped inertia from drag
    if (!stage.dragging) {
      stage.userYaw += stage.velYaw;
      stage.userPitch = Math.max(-0.85, Math.min(0.85, stage.userPitch + stage.velPitch));
      stage.velYaw *= 0.92;
      stage.velPitch *= 0.92;
    }

    const idleRot =
      preset.mode === 'spin'
        ? elapsedSec * preset.speed
        : Math.sin(elapsedSec * preset.speed + stage.phase) * preset.amp;

    modelRoot.clear();
    modelRoot.add(stage.mesh);

    stage.mesh.rotation.x = preset.rotX + stage.userPitch;
    stage.mesh.rotation.y = preset.rotY + idleRot + stage.userYaw;

    const aspect = pxW / pxH;
    camera.aspect = aspect;
    // Slight adaptive pullback on narrow portrait viewports so full piece stays framed
    const portraitBoost = aspect < 1 ? 1 + (1 - aspect) * 0.45 : 1;
    const offsetX = window.innerWidth > 900 ? (preset.desktopOffsetX || 0) : 0;

    camera.position.set(
      preset.camPos[0] + offsetX,
      preset.camPos[1] * portraitBoost,
      preset.camPos[2] * portraitBoost
    );
    camera.lookAt(offsetX, preset.targetY || 0, 0);
    camera.updateProjectionMatrix();

    // Render into top-left aligned scissor region of shared WebGL buffer
    renderer.setViewport(0, glHeight - pxH, pxW, pxH);
    renderer.setScissor(0, glHeight - pxH, pxW, pxH);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    stage.ctx.clearRect(0, 0, pxW, pxH);
    stage.ctx.drawImage(glCanvas, 0, 0, pxW, pxH, 0, 0, pxW, pxH);
    stage.needsPaint = false;
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || visibleStages.size === 0) return;

    const anyInteractive = Array.from(visibleStages).some(
      (s) => s.dragging || s.hovered || s.needsPaint || Math.abs(s.velYaw) > 0.0005
    );
    if (!anyInteractive && now - lastRenderTime < IDLE_FPS_MS) return;
    lastRenderTime = now;

    const elapsedSec = now * 0.001;
    visibleStages.forEach((stage) => renderStage(stage, elapsedSec));
  }

  function init() {
    // Eagerly fetch all 5 compressed GLBs in parallel (total ~1.2 MB)
    loadModel('assets/ring.glb');
    loadModel('assets/pendant.glb');
    loadModel('assets/bracelet.glb');
    loadModel('assets/earrings.glb');
    loadModel('assets/earrings2.glb');

    document.querySelectorAll('.glb-stage').forEach((el) => {
      const stage = registerStage(el);
      if (!stage) return;
      attachStageMesh(stage, stage.url, el.dataset.preset);
      if (stage.isHero) {
        visibleStages.add(stage);
      }
      visibleObserver.observe(el);
    });

    window.addEventListener('resize', () => {
      visibleStages.forEach((s) => { s.needsPaint = true; });
    });

    requestAnimationFrame(tick);
  }

  function switchStageModel(el, url, presetName) {
    const stage = stages.get(el);
    if (!stage) return;
    el.dataset.glb = url;
    el.dataset.preset = presetName;
    attachStageMesh(stage, url, presetName);
  }

  function isDraggingHero(el) {
    const stage = stages.get(el);
    return Boolean(stage && stage.dragging);
  }

  return { init, switchStageModel, isDraggingHero, loadModel, isModelReady };
})();

Aurum3D.init();

// ════════════════════════════════════
// 2. HAIRLINE SCROLL PROGRESS
// ════════════════════════════════════
(function initScrollProgress() {
  const bar = document.getElementById('scrollProgress');
  if (!bar) return;

  gsap.to(bar, {
    scaleX: 1,
    ease: 'none',
    scrollTrigger: {
      trigger: document.body,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.25,
    },
  });
})();

// ════════════════════════════════════
// 3. NAVIGATION BAR (HEIGHT SHRINKS ON VERTICAL SCROLL)
// ════════════════════════════════════
(function bindNavScroll() {
  const nav = document.getElementById('nav');
  if (!nav) return;

  const updateNavOnScroll = () => {
    const scrolled = window.scrollY > 40;
    if (scrolled) {
      nav.classList.add('scrolled');
      nav.classList.remove('dark-nav', 'light-nav');
    } else {
      nav.classList.remove('scrolled');
      const hero = document.getElementById('hero');
      const isLightHero = hero && hero.classList.contains('hero--light');
      nav.classList.toggle('light-nav', Boolean(isLightHero));
      nav.classList.toggle('dark-nav', !isLightHero);
    }
  };

  window.addEventListener('scroll', updateNavOnScroll, { passive: true });
  updateNavOnScroll();
})();

function initNavAnim() {
  gsap.fromTo(
    '.nav-left a, .nav-right a, .nav-logo a, .nav-search, .nav-hamburger',
    { opacity: 0, y: -10 },
    {
      opacity: 1,
      y: 0,
      duration: 0.9,
      stagger: 0.06,
      ease: 'power3.out',
      clearProps: 'transform',
    }
  );

  // Mobile Hamburger Menu Drawer
  const hamburger = document.getElementById('navHamburger');
  const drawer = document.getElementById('mobileDrawer');
  if (hamburger && drawer) {
    const toggleDrawer = (open) => {
      const next = typeof open === 'boolean' ? open : !drawer.classList.contains('is-open');
      drawer.classList.toggle('is-open', next);
      hamburger.classList.toggle('is-open', next);
      hamburger.setAttribute('aria-expanded', String(next));
      drawer.setAttribute('aria-hidden', String(!next));
      document.body.style.overflow = next ? 'hidden' : '';
    };
    hamburger.addEventListener('click', () => toggleDrawer());
    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => toggleDrawer(false));
    });
  }

  // Luxury Search Overlay
  const searchBtn = document.getElementById('navSearch');
  const searchOverlay = document.getElementById('searchOverlay');
  const searchClose = document.getElementById('searchClose');
  const searchInput = document.getElementById('searchInput');
  const searchResults = document.getElementById('searchResults');
  if (searchBtn && searchOverlay && searchInput && searchResults) {
    const catalog = [
      { name: "L'Étoile Solitaire", cat: 'Rings · Hero', target: '#hero' },
      { name: 'Lumière Éternelle', cat: 'Pendants · € 24,500', target: '#collections' },
      { name: 'Lien Céleste', cat: 'Bracelets · € 18,900', target: '#collections' },
      { name: 'Éclat Dual', cat: 'Earrings · € 32,000', target: '#collections' },
      { name: 'Soleil Torsadé', cat: 'Drop Earrings · € 14,200', target: '#collections' },
      { name: 'La Magnifique', cat: 'The Icon · Earrings', target: '#icon' },
    ];
    const renderResults = (q = '') => {
      const term = q.trim().toLowerCase();
      const hits = catalog.filter(
        (c) => c.name.toLowerCase().includes(term) || c.cat.toLowerCase().includes(term)
      );
      searchResults.innerHTML = hits
        .map(
          (h) =>
            `<a href="${h.target}" class="search-result-item"><span class="search-result-item__name">${h.name}</span><span class="search-result-item__cat">${h.cat}</span></a>`
        )
        .join('');
      searchResults.querySelectorAll('a').forEach((a) => {
        a.addEventListener('click', (e) => {
          toggleSearch(false);
          const href = a.getAttribute('href');
          const target = href && document.querySelector(href);
          if (target) {
            e.preventDefault();
            gsap.to(window, {
              scrollTo: { y: target, offsetY: 50 },
              duration: 1.3,
              ease: 'power4.inOut',
            });
          }
        });
      });
    };
    const toggleSearch = (open) => {
      const next = typeof open === 'boolean' ? open : !searchOverlay.classList.contains('is-open');
      searchOverlay.classList.toggle('is-open', next);
      searchOverlay.setAttribute('aria-hidden', String(!next));
      if (next) {
        renderResults('');
        setTimeout(() => searchInput.focus(), 80);
      }
    };
    searchBtn.addEventListener('click', () => toggleSearch(true));
    if (searchClose) searchClose.addEventListener('click', () => toggleSearch(false));
    searchOverlay.addEventListener('click', (e) => {
      if (e.target === searchOverlay) toggleSearch(false);
    });
    searchInput.addEventListener('input', () => renderResults(searchInput.value));
  }

  // Smooth velvet anchor scroll
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const href = a.getAttribute('href');
      if (href === '#') {
        e.preventDefault();
        gsap.to(window, { scrollTo: 0, duration: 1.4, ease: 'power4.inOut' });
        return;
      }
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      gsap.to(window, {
        scrollTo: { y: target, offsetY: 60 },
        duration: 1.5,
        ease: 'power4.inOut',
      });
    });
  });
}

// ════════════════════════════════════
// 4. CINEMATIC PRELOADER & OPENING
// ════════════════════════════════════
(function initLoader() {
  const loader = document.getElementById('loader');
  if (!loader) {
    initHeroAnim();
    initNavAnim();
    return;
  }

  gsap.set('#heroGlbStage', { scale: 1.14 });

  const tl = gsap.timeline({
    onComplete: () => {
      loader.style.pointerEvents = 'none';
      loader.style.display = 'none';
    },
  });

  tl
    .to('.loader-logo', {
      opacity: 1,
      letterSpacing: '0.62em',
      duration: 1.1,
      ease: 'power3.out',
    })
    .to('.loader-sub', {
      opacity: 1,
      y: 0,
      duration: 0.8,
      ease: 'power2.out',
    }, '-=0.7')
    .to('.loader-line span', {
      width: '100%',
      duration: 1.1,
      ease: 'power3.inOut',
    }, '-=0.6')
    .addPause('+=0', () => {
      Promise.race([
        Aurum3D.loadModel('assets/ring.glb').catch(() => {}),
        new Promise((r) => setTimeout(r, 2500)),
      ]).then(() => tl.play());
    })
    .to('.loader-inner', {
      opacity: 0,
      y: -25,
      duration: 0.65,
      ease: 'power3.in',
      delay: 0.2,
    })
    .to(loader, {
      clipPath: 'inset(0% 0% 100% 0%)',
      duration: 1.15,
      ease: 'power4.inOut',
      onStart: () => {
        initHeroAnim();
        initNavAnim();
      },
    }, '-=0.2');
})();

// ════════════════════════════════════
// 5. CONTEXTUAL CUSTOM CURSOR
// ════════════════════════════════════
(function initCursor() {
  const ring = document.getElementById('cursorRing');
  const dot  = document.getElementById('cursorDot');
  const text = document.getElementById('cursorText');
  if (!ring || !dot) return;

  let mx = window.innerWidth / 2;
  let my = window.innerHeight / 2;
  let rx = mx;
  let ry = my;

  document.addEventListener('mousemove', (e) => {
    mx = e.clientX;
    my = e.clientY;
    gsap.to(dot, { x: mx, y: my, duration: 0.08, ease: 'none' });
  });

  gsap.ticker.add(() => {
    rx += (mx - rx) * 0.11;
    ry += (my - ry) * 0.11;
    gsap.set(ring, { x: rx, y: ry });
  });

  document.querySelectorAll('a, button, .press-item').forEach((el) => {
    el.addEventListener('mouseenter', () => ring.classList.add('hovering'));
    el.addEventListener('mouseleave', () => ring.classList.remove('hovering'));
  });

  document.querySelectorAll('.col-card__visual, .lb-item, .hj-img-frame').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      if (text) text.textContent = '3D · DRAG';
      ring.classList.add('has-text');
      dot.classList.add('hidden');
    });
    el.addEventListener('mouseleave', () => {
      ring.classList.remove('has-text');
      dot.classList.remove('hidden');
    });
  });
})();

// ════════════════════════════════════
// 6. MAGNETIC BUTTON INTERACTION
// ════════════════════════════════════
(function initMagneticButtons() {
  document.querySelectorAll('.cta-primary').forEach((btn) => {
    btn.addEventListener('mousemove', (e) => {
      const rect = btn.getBoundingClientRect();
      const relX = (e.clientX - rect.left - rect.width / 2) * 0.25;
      const relY = (e.clientY - rect.top  - rect.height / 2) * 0.28;
      gsap.to(btn, { x: relX, y: relY, duration: 0.45, ease: 'power3.out' });
    });

    btn.addEventListener('mouseleave', () => {
      gsap.to(btn, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.45)' });
    });
  });
})();

// ════════════════════════════════════
// 7. HERO — 3D REVEAL & AUTO SHOWCASE
// ════════════════════════════════════
function initHeroAnim() {
  const tl = gsap.timeline({ delay: 0.1 });

  tl
    .fromTo('#heroGlbStage',
      { scale: 1.12 },
      { scale: 1, duration: 2.4, ease: 'power3.out' },
      0
    )
    .fromTo('.hero-title .hero-line',
      { yPercent: 110, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: 1.3, ease: 'power4.out' },
      0.3
    )
    .fromTo('.rr-pill',
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.95, ease: 'power3.out' },
      0.7
    )
    .fromTo('.hero-indices',
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.85, ease: 'power3.out' },
      0.9
    );

  gsap.to('#heroGlbStage', {
    yPercent: 10,
    scale: 1.04,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: 'top top',
      end: 'bottom top',
      scrub: 1.4,
    },
  });

  gsap.to('.hero-minimal', {
    y: 45,
    opacity: 0,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: '35% top',
      end: 'bottom top',
      scrub: 1.2,
    },
  });
}

(function initHeroAutoShowcase() {
  const pieces = [
    {
      html: `L'Étoile <em class="hero-italic">Solitaire</em>`,
      glb: 'assets/ring.glb',
      preset: 'hero-ring',
      label: "L'Étoile Solitaire 3D Jewellery Model",
      theme: 'dark',
    },
    {
      html: `Lumière <em class="hero-italic">Éternelle</em>`,
      glb: 'assets/pendant.glb',
      preset: 'hero-pendant',
      label: 'Lumière Éternelle 3D Pendant Model',
      theme: 'dark',
    },
    {
      html: `Éclat <em class="hero-italic">Dual</em>`,
      glb: 'assets/earrings.glb',
      preset: 'hero-earrings',
      label: 'Éclat Dual 3D Earrings Model',
      theme: 'light',
    },
  ];

  const heroEl  = document.getElementById('hero');
  const navEl   = document.getElementById('nav');
  const buttons = document.querySelectorAll('.idx-btn');
  const titleEl = document.getElementById('heroTitle');
  const stageEl = document.getElementById('heroGlbStage');

  if (!buttons.length || !stageEl || !titleEl || !heroEl) return;

  let activeIdx   = 0;
  let isSwitching = false;
  let autoTimer   = null;
  const SLIDE_INTERVAL = 5200;

  function goToSlide(idx) {
    if (idx === activeIdx || isSwitching) return;

    isSwitching = true;
    activeIdx = idx;
    const piece = pieces[idx];

    buttons.forEach((b, i) => b.classList.toggle('active', i === idx));

    Aurum3D.loadModel(piece.glb)
      .catch(() => {})
      .finally(() => {
        const tl = gsap.timeline({
          onComplete: () => { isSwitching = false; },
        });

        tl
          .to(titleEl, { y: -14, opacity: 0, duration: 0.38, ease: 'power2.in' }, 0)
          .to(stageEl, { opacity: 0, scale: 1.06, duration: 0.45, ease: 'power2.inOut' }, 0)
          .add(() => {
            Aurum3D.switchStageModel(stageEl, piece.glb, piece.preset);
            stageEl.setAttribute('aria-label', piece.label);
            titleEl.innerHTML = `<span class="hero-line">${piece.html}</span>`;

            const isLight = piece.theme === 'light';
            heroEl.classList.toggle('hero--light', isLight);
            if (navEl && !navEl.classList.contains('scrolled')) {
              navEl.classList.toggle('light-nav', isLight);
              navEl.classList.toggle('dark-nav', !isLight);
            }

            gsap.set(stageEl, { scale: 1.09 });
          })
          .to(stageEl, { opacity: 1, scale: 1, duration: 1.2, ease: 'power3.out' })
          .fromTo(
            titleEl,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.85, ease: 'power3.out' },
            '<0.15'
          );
      });
  }

  function startAutoCycle() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      if (Aurum3D.isDraggingHero(stageEl)) return;
      const nextIdx = (activeIdx + 1) % pieces.length;
      if (!Aurum3D.isModelReady(pieces[nextIdx].glb)) return;
      goToSlide(nextIdx);
    }, SLIDE_INTERVAL);
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.index, 10);
      goToSlide(idx);
      startAutoCycle();
    });
  });

  setTimeout(startAutoCycle, 3400);
})();

// ════════════════════════════════════
// 8. COLLECTIONS — CURTAIN REVEALS
// ════════════════════════════════════
(function initCollections() {
  document.querySelectorAll('.col-card').forEach((card) => {
    const visual   = card.querySelector('.col-card__visual');
    const stage    = card.querySelector('.glb-stage');
    const info     = card.querySelector('.col-card__info');

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: card,
        start: 'top 86%',
        once: true,
      },
    });

    tl.fromTo(
      visual,
      { clipPath: 'inset(14% 0% 0% 0%)', opacity: 0 },
      { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, duration: 1.2, ease: 'power4.out' },
      0
    );

    if (stage) {
      tl.fromTo(
        stage,
        { scale: 1.12 },
        { scale: 1, duration: 1.4, ease: 'power3.out' },
        0
      );
    }

    if (info) {
      tl.from(
        info.children,
        { y: 20, opacity: 0, stagger: 0.07, duration: 0.85, ease: 'power3.out' },
        0.3
      );
    }
  });
})();

// ════════════════════════════════════
// 9. HAUTE JOAILLERIE (CURTAIN + COUNTERS)
// ════════════════════════════════════
(function initHighJewellery() {
  const tl = gsap.timeline({
    scrollTrigger: { trigger: '.high-jewellery', start: 'top 74%', once: true },
  });

  tl
    .from('.hj-text .section-eyebrow', { y: 20, opacity: 0, duration: 0.9, ease: 'power3.out' })
    .from('.hj-text .section-title',   { y: 45, opacity: 0, duration: 1.2, ease: 'power4.out' }, '-=0.5')
    .from('.hj-body',                  { y: 30, opacity: 0, duration: 1.0, ease: 'power3.out' }, '-=0.7')
    .from('.hj-stat',                  { y: 24, opacity: 0, stagger: 0.16, duration: 0.9, ease: 'power3.out' }, '-=0.6')
    .from('.hj-text .cta-primary',     { y: 20, opacity: 0, duration: 0.8, ease: 'power3.out' }, '-=0.4')
    .fromTo(
      '.hj-img-frame',
      { clipPath: 'inset(100% 0% 0% 0%)', opacity: 0 },
      { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, duration: 1.4, ease: 'power4.out' },
      0.15
    )
    .fromTo(
      '.hj-img',
      { scale: 1.16 },
      { scale: 1, duration: 1.6, ease: 'power3.out' },
      0.15
    );

  document.querySelectorAll('.hj-num').forEach((el) => {
    const rawText = el.textContent.trim();
    const numStr  = rawText.replace(/[^0-9]/g, '');
    const suffix  = rawText.replace(/[0-9,]/g, '');
    const target  = parseInt(numStr, 10);
    if (isNaN(target)) return;

    const proxy = { val: 0 };
    ScrollTrigger.create({
      trigger: el,
      start: 'top 86%',
      once: true,
      onEnter: () => {
        gsap.to(proxy, {
          val: target,
          duration: 2.3,
          ease: 'power3.out',
          onUpdate() {
            el.textContent = Math.round(proxy.val).toLocaleString() + suffix;
          },
        });
      },
    });
  });
})();

// ════════════════════════════════════
// 10. PHILOSOPHY — STAGGERED CURTAIN REVEALS
// ════════════════════════════════════
(function initPhilosophy() {
  document.querySelectorAll('.phil-card').forEach((card, idx) => {
    const imgWrap = card.querySelector('.phil-img-wrap');
    const stage   = imgWrap ? imgWrap.querySelector('.glb-stage') : null;

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: '.philosophy-grid',
        start: 'top 82%',
        once: true,
      },
      delay: idx * 0.12,
    });

    tl.from(card, { y: 44, opacity: 0, duration: 1.05, ease: 'power3.out' }, 0);
    if (imgWrap) {
      tl.fromTo(
        imgWrap,
        { clipPath: 'inset(18% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.1, ease: 'power4.out' },
        0.1
      );
    }
    if (stage) {
      tl.fromTo(stage, { scale: 1.14 }, { scale: 1, duration: 1.35, ease: 'power3.out' }, 0.1);
    }
  });
})();

// ════════════════════════════════════
// 11. FEATURED PIECE ("LA MAGNIFIQUE")
// ════════════════════════════════════
(function initFeaturedPiece() {
  gsap.fromTo(
    '.fp-bg-photo',
    { yPercent: -6, scale: 1.08 },
    {
      yPercent: 6,
      scale: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: '.featured-piece',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.6,
      },
    }
  );

  const tl = gsap.timeline({
    scrollTrigger: { trigger: '.featured-piece', start: 'top 80%', once: true },
  });

  tl
    .from('.fp-label',                { y: 18, opacity: 0, duration: 0.6, ease: 'power3.out' })
    .from('.fp-title',                { y: 40, opacity: 0, duration: 0.85, ease: 'power4.out' }, '-=0.4')
    .from('.fp-body',                 { y: 20, opacity: 0, duration: 0.65, ease: 'power3.out' }, '-=0.5')
    .from('.fp-price',                { y: 16, opacity: 0, duration: 0.55, ease: 'power3.out' }, '-=0.4')
    .from('.fp-content .cta-primary', { y: 16, opacity: 0, duration: 0.55, ease: 'power3.out' }, '-=0.35');
})();

// ════════════════════════════════════
// 12. LOOKBOOK — HORIZONTAL GALLERY DRIFT
// ════════════════════════════════════
(function initLookbook() {
  gsap.from('.lb-item', {
    opacity: 0,
    y: 35,
    duration: 1.1,
    stagger: 0.1,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.lookbook', start: 'top 86%', once: true },
  });

  gsap.fromTo(
    '.lookbook-track',
    { xPercent: -3 },
    {
      xPercent: 3,
      ease: 'none',
      scrollTrigger: {
        trigger: '.lookbook',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.8,
      },
    }
  );
})();

// ════════════════════════════════════
// 13. PRESS & FOOTER
// ════════════════════════════════════
(function initPressAndFooter() {
  gsap.from('.press-item, .press-sep', {
    y: 26,
    opacity: 0,
    duration: 0.9,
    stagger: 0.08,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.press-section', start: 'top 86%', once: true },
  });

  gsap.from('.footer-brand, .fn-col', {
    y: 32,
    opacity: 0,
    duration: 1.0,
    stagger: 0.12,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.footer', start: 'top 90%', once: true },
  });
})();

// ════════════════════════════════════
// 14. GLOBAL SECTION HEADERS
// ════════════════════════════════════
(function initGlobalHeaders() {
  document.querySelectorAll('.collections-header, .phil-header').forEach((header) => {
    const eyebrow = header.querySelector('.section-eyebrow');
    const title   = header.querySelector('.section-title');

    const tl = gsap.timeline({
      scrollTrigger: { trigger: header, start: 'top 85%', once: true },
    });

    if (eyebrow) {
      tl.from(eyebrow, { y: 18, opacity: 0, letterSpacing: '0.6em', duration: 1.0, ease: 'power3.out' });
    }
    if (title) {
      tl.from(title, { y: 42, opacity: 0, duration: 1.2, ease: 'power4.out' }, '-=0.65');
    }
  });
})();

// ════════════════════════════════════
// REFRESH ON LOAD / RESIZE
// ════════════════════════════════════
window.addEventListener('load',   () => ScrollTrigger.refresh());
window.addEventListener('resize', () => ScrollTrigger.refresh());
