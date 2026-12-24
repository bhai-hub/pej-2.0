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
  let isPaused = false;

  function extractBaseColorPixels(tex) {
    if (!tex || !tex.image) return null;
    const img = tex.image;
    const w = img.width || img.videoWidth || 512;
    const h = img.height || img.videoHeight || 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
  }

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

              let baseMaterial = null;
              let basePixels = null;
              wrapper.traverse((child) => {
                if (child.isMesh && child.material && !baseMaterial) {
                  baseMaterial = child.material;
                  basePixels = extractBaseColorPixels(child.material.map);
                }
              });
              wrapper.userData.baseMaterial = baseMaterial;
              wrapper.userData.basePixels = basePixels;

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
    if (isPaused || document.hidden || visibleStages.size === 0) return;

    const anyInteractive = Array.from(visibleStages).some(
      (s) => s.dragging || s.hovered || s.needsPaint || Math.abs(s.velYaw) > 0.0005
    );
    if (!anyInteractive && now - lastRenderTime < IDLE_FPS_MS) return;
    lastRenderTime = now;

    const elapsedSec = now * 0.001;
    visibleStages.forEach((stage) => renderStage(stage, elapsedSec));
  }

  function setPaused(paused) {
    isPaused = Boolean(paused);
    if (!isPaused) {
      visibleStages.forEach((s) => { s.needsPaint = true; });
    }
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

  return { init, switchStageModel, isDraggingHero, loadModel, isModelReady, setPaused };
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
// 15. FULL-PAGE INTERACTIVE 3D CUSTOMISE STUDIO (DAY-7 EXPERIENCE)
// ════════════════════════════════════
(function initAurumStudio() {
  const STUDIO_PIECES = {
    ring: {
      id: 'ring',
      name: "L'Étoile Solitaire",
      category: 'Ring',
      glb: 'assets/ring.glb',
      basePrice: 18900,
      defaultMetal: '18k-yellow',
      defaultStone: 'sapphire',
      hasColoredGems: true,
    },
    pendant: {
      id: 'pendant',
      name: 'Lumière Éternelle',
      category: 'Pendant',
      glb: 'assets/pendant.glb',
      basePrice: 24500,
      defaultMetal: '18k-yellow',
      defaultStone: 'sapphire',
      hasColoredGems: true,
    },
    bracelet: {
      id: 'bracelet',
      name: 'Lien Céleste',
      category: 'Bracelet Cuff',
      glb: 'assets/bracelet.glb',
      basePrice: 18900,
      defaultMetal: '18k-yellow',
      defaultStone: 'sapphire',
      hasColoredGems: true,
    },
    earrings: {
      id: 'earrings',
      name: 'Éclat Dual',
      category: 'Asymmetric Earrings',
      glb: 'assets/earrings.glb',
      basePrice: 32000,
      defaultMetal: '18k-yellow',
      defaultStone: 'sapphire',
      hasColoredGems: true,
    },
    earrings2: {
      id: 'earrings2',
      name: 'Soleil Torsadé',
      category: 'Drop Earrings',
      glb: 'assets/earrings2.glb',
      basePrice: 14200,
      defaultMetal: '18k-rose',
      defaultStone: 'sapphire',
      hasColoredGems: false,
    },
  };

  const STUDIO_LINES = [
    { slug: 'daily', name: 'Daily', scale: 0.94, delta: -1200 },
    { slug: 'traditional', name: 'Traditional', scale: 1.0, delta: 0 },
    { slug: 'legacy', name: 'Legacy', scale: 1.06, delta: 2400 },
  ];

  const STUDIO_METALS = [
    { id: '14k-yellow', name: '14K Yellow Gold', desc: 'Resilient everyday alloy with pale muted gold tone.', swatch: '#D9BF82', delta: -450 },
    { id: '18k-yellow', name: '18K Yellow Gold', desc: 'Warm classical tone with balanced structural durability.', swatch: '#D1B06B', delta: 0 },
    { id: '18k-rose', name: '18K Rose Gold', desc: 'Muted warm rose sheen against linen and skin tones.', swatch: '#D6A692', delta: 0 },
    { id: '18k-white', name: '18K White Gold', desc: 'Cool restrained lustre without bright rhodium glare.', swatch: '#D8D6CF', delta: 350 },
    { id: '20k-yellow', name: '20K Yellow Gold', desc: 'Richer antique saturation at our structural 20K limit.', swatch: '#C9A24D', delta: 1200 },
    { id: 'platinum', name: 'Platinum 950', desc: 'Dense hypoallergenic weight that develops a soft matte patina.', swatch: '#C5C6C2', delta: 1600 },
  ];

  const STUDIO_STONES = [
    { id: 'sapphire', name: 'Sapphire', meaning: 'Natural corundum · calm and trust.', swatch: '#1c3d72', delta: 0 },
    { id: 'ruby', name: 'Ruby', meaning: 'Natural corundum · endurance and resolve.', swatch: '#7d1728', delta: 900 },
    { id: 'emerald', name: 'Emerald', meaning: 'Natural beryl · renewal and mastery.', swatch: '#165936', delta: 1200 },
  ];

  const STUDIO_SIZES = ['4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'];
  const QUOTE_SUGGESTIONS = ['Keep going', 'Earned in full', 'Pour toujours', 'Atelier Paris'];
  const YEAR_SUGGESTIONS = ['2024', '2025', '2026', '2027'];

  const DRAFT_KEY = 'aurum_studio_draft_v1';
  const SAVED_KEY = 'aurum_studio_saved_v1';

  function loadDraft() {
    const defaults = {
      pieceId: 'ring',
      line: 'traditional',
      metalId: '18k-yellow',
      stoneId: 'sapphire',
      engraving: '',
      year: '',
      font: 'serif',
      size: '6',
      freeSizer: false,
    };
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) return { ...defaults, ...JSON.parse(raw) };
    } catch {}
    return defaults;
  }

  let draft = loadDraft();

  function updateDraft(patch) {
    draft = { ...draft, ...patch };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {}
  }

  function formatEUR(amount) {
    return '€ ' + Math.round(amount).toLocaleString('en-US');
  }

  function getPiece(id) {
    return STUDIO_PIECES[id] || STUDIO_PIECES.ring;
  }

  function getLine(slug) {
    return STUDIO_LINES.find((l) => l.slug === slug) || STUDIO_LINES[1];
  }

  function getMetal(id) {
    return STUDIO_METALS.find((m) => m.id === id) || STUDIO_METALS[1];
  }

  function getStone(id) {
    return STUDIO_STONES.find((s) => s.id === id) || STUDIO_STONES[0];
  }

  function computeStudioPrice(d) {
    const piece = getPiece(d.pieceId);
    const line = getLine(d.line);
    const metal = getMetal(d.metalId);
    const stone = getStone(d.stoneId);
    const engDelta = (d.engraving || '').trim() || (d.year || '').trim() ? 350 : 0;
    return piece.basePrice + line.delta + metal.delta + stone.delta + engDelta;
  }

  // Pixel-accurate variant material cache (recolors any of the 5 GLBs cleanly from original pixels)
  const variantMaterialCache = new Map();

  function getVariantMaterial(glbUrl, baseMaterial, basePixels, stoneId, metalId) {
    if (!baseMaterial) return null;
    const isNativeRose = glbUrl.endsWith('earrings2.glb');
    const isNativeMatch =
      (isNativeRose && metalId === '18k-rose') ||
      (!isNativeRose && stoneId === 'sapphire' && metalId === '18k-yellow');
    if (isNativeMatch) return baseMaterial;

    const cacheKey = `${glbUrl}|${stoneId}|${metalId}`;
    if (variantMaterialCache.has(cacheKey)) return variantMaterialCache.get(cacheKey);
    if (!basePixels || !baseMaterial.map) return baseMaterial;

    const { width, height, data } = basePixels;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return baseMaterial;

    const out = ctx.createImageData(width, height);
    const dst = out.data;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];
      const a = data[i + 3];

      const isBlueStone = (b - r > 18 && b - g > 6) || (b > 42 && b - r > 10 && b >= g);
      const isWarmMetal = !isBlueStone && r - b > 12 && (r >= g || g - b > 6);

      if (isBlueStone) {
        if (stoneId === 'ruby') {
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const span = maxC - minC;
          r = Math.min(255, Math.round(maxC * 0.98));
          g = Math.round(minC * 0.65);
          b = Math.min(255, Math.round(minC * 0.8 + span * 0.16));
        } else if (stoneId === 'emerald') {
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const span = maxC - minC;
          r = Math.round(minC * 0.72 + span * 0.06);
          g = Math.min(255, Math.round(maxC * 0.92));
          b = Math.min(255, Math.round(minC * 0.85 + span * 0.30));
        }
      } else if (isWarmMetal) {
        if (metalId === '18k-rose') {
          const nr = Math.min(255, Math.round(r * 1.06 + 8));
          const ng = Math.round(g * 0.80 + b * 0.10);
          const nb = Math.min(255, Math.round(b * 1.15 + (r - b) * 0.14));
          r = nr; g = ng; b = nb;
        } else if (metalId === '18k-white' || metalId === 'platinum') {
          const luma = 0.30 * r + 0.59 * g + 0.11 * b;
          const cool = Math.min(255, luma * 1.10 + 10);
          r = Math.round(cool * 0.99);
          g = Math.round(cool);
          b = Math.min(255, Math.round(cool * 1.02));
        } else if (metalId === '14k-yellow') {
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const baseG = isNativeRose ? Math.min(255, Math.round(g * 1.14 + (r - g) * 0.35)) : g;
          r = Math.min(255, Math.round(r * 0.85 + luma * 0.15));
          g = Math.min(255, Math.round(baseG * 0.90 + luma * 0.10));
          b = Math.min(255, Math.round(b * 0.80 + luma * 0.20 + 8));
        } else if (metalId === '18k-yellow') {
          if (isNativeRose) {
            g = Math.min(255, Math.round(g * 1.16 + (r - g) * 0.42));
            b = Math.round(b * 0.86);
          }
        } else if (metalId === '20k-yellow') {
          const baseG = isNativeRose ? Math.min(255, Math.round(g * 1.15 + (r - g) * 0.38)) : g;
          r = Math.min(255, Math.round(r * 1.06));
          g = Math.round(baseG * 0.96);
          b = Math.round(b * 0.72);
        }
      }

      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
      dst[i + 3] = a;
    }

    ctx.putImageData(out, 0, 0);
    const origMap = baseMaterial.map;
    const newTex = new THREE.CanvasTexture(canvas);
    newTex.colorSpace = origMap.colorSpace || THREE.SRGBColorSpace;
    newTex.flipY = origMap.flipY;
    newTex.wrapS = origMap.wrapS;
    newTex.wrapT = origMap.wrapT;
    newTex.anisotropy = origMap.anisotropy || 4;
    newTex.needsUpdate = true;

    const clonedMat = baseMaterial.clone();
    clonedMat.map = newTex;
    clonedMat.needsUpdate = true;
    variantMaterialCache.set(cacheKey, clonedMat);
    return clonedMat;
  }

  function createEngravingMesh(d, lineScale) {
    const raw = [d.engraving || '', d.year || ''].map((s) => String(s).trim()).filter(Boolean).join(' · ');
    if (!raw) return null;

    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, c.width, c.height);
    const fontFamily = d.font === 'sans' ? '"Tenor Sans", sans-serif' : 'italic "Cormorant Garamond", Georgia, serif';
    ctx.font = `600 54px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#FFEAB8';
    ctx.fillText(raw, c.width / 2, c.height / 2);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(20, 14, 6, 0.88)';
    ctx.strokeText(raw, c.width / 2, c.height / 2);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    tex.flipY = d.pieceId !== 'ring';

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    if (d.pieceId === 'ring') {
      const thetaLen = Math.PI * 0.78;
      const geo = new THREE.CylinderGeometry(0.74 * lineScale, 0.74 * lineScale, 0.18, 48, 1, true, -thetaLen / 2, thetaLen);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.userData.part = 'engraving';
      return mesh;
    }

    if (d.pieceId === 'bracelet') {
      const thetaLen = Math.PI * 0.65;
      const geo = new THREE.CylinderGeometry(0.68 * lineScale, 0.68 * lineScale, 0.16, 48, 1, true, -thetaLen / 2, thetaLen);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, 0.02, 0);
      mesh.userData.part = 'engraving';
      return mesh;
    }

    // Pendant / Earrings: curved luxury plaque poised neatly beneath the piece
    const thetaLen = Math.PI * 0.44;
    const geo = new THREE.CylinderGeometry(0.92, 0.92, 0.15, 36, 1, true, -thetaLen / 2, thetaLen);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, -1.04 * lineScale, 0);
    mesh.userData.part = 'engraving';
    return mesh;
  }

  function getStudioFocusPreset(pieceId, partName, baseAspect) {
    const responsiveZ = baseAspect < 0.85 ? 7.4 : 4.8;
    const zBoost = baseAspect < 0.85 ? 1.42 : 1.0;
    const isDesktopWide = baseAspect > 1.05;
    const drawerShift = isDesktopWide ? 0.68 : 0;

    if (partName === 'stone') {
      if (pieceId === 'ring') return { camX: drawerShift * 0.55, camY: 0.72, camZ: 2.55 * zBoost, rotX: 0.42, rotY: -0.52, autoRotate: false };
      if (pieceId === 'bracelet') return { camX: drawerShift * 0.55, camY: 1.05, camZ: 2.45 * zBoost, rotX: 0.0, rotY: 0.18, autoRotate: false };
      if (pieceId === 'pendant') return { camX: drawerShift * 0.55, camY: -0.15, camZ: 2.55 * zBoost, rotX: 0.08, rotY: 0.18, autoRotate: false };
      return { camX: drawerShift * 0.6, camY: -0.12, camZ: 2.65 * zBoost, rotX: 0.05, rotY: -0.12, autoRotate: false };
    }

    if (partName === 'metal') {
      if (pieceId === 'ring') return { camX: drawerShift * 0.6, camY: -0.45, camZ: 2.85 * zBoost, rotX: 0.28, rotY: -0.62, autoRotate: false };
      if (pieceId === 'bracelet') return { camX: drawerShift * 0.6, camY: 1.65, camZ: 2.75 * zBoost, rotX: 0.0, rotY: 0.24, autoRotate: false };
      return { camX: drawerShift * 0.6, camY: 0.42, camZ: 2.75 * zBoost, rotX: 0.08, rotY: 0.26, autoRotate: false };
    }

    if (partName === 'engraving') {
      if (pieceId === 'ring') return { camX: drawerShift * 0.52, camY: -0.42, camZ: 2.55 * zBoost, rotX: 0.56, rotY: 0.24, autoRotate: false };
      if (pieceId === 'bracelet') return { camX: drawerShift * 0.52, camY: 0.72, camZ: 2.55 * zBoost, rotX: 0.0, rotY: 0.15, autoRotate: false };
      return { camX: drawerShift * 0.52, camY: -0.82, camZ: 2.75 * zBoost, rotX: 0.06, rotY: 0.0, autoRotate: false };
    }

    if (partName === 'piece' || partName === 'size' || partName === 'review') {
      if (pieceId === 'bracelet') return { camX: drawerShift, camY: 1.55, camZ: responsiveZ * 0.85, rotX: 0.0, rotY: 0.24, autoRotate: true };
      return { camX: drawerShift, camY: 0.08, camZ: responsiveZ * 0.92, rotX: pieceId === 'ring' ? 0.34 : 0.06, rotY: -0.35, autoRotate: true };
    }

    // Overview default
    if (pieceId === 'bracelet') return { camX: 0, camY: 1.65, camZ: responsiveZ * 0.88, rotX: 0.0, rotY: 0.22, autoRotate: true };
    return { camX: 0, camY: 0.08, camZ: responsiveZ, rotX: pieceId === 'ring' ? 0.34 : 0.06, rotY: pieceId === 'ring' ? -0.58 : -0.14, autoRotate: true };
  }

  // Dedicated Studio 3D Renderer (mounted when Studio is open, disposed cleanly on Exit)
  function mountStudioViewport(container, initialDraft, onPartClick) {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.44;
    renderer.setClearColor(0x000000, 0);

    container.innerHTML = '';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'pan-y';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const scene = new THREE.Scene();
    scene.environment = envTex;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 1.55;

    const key = new THREE.DirectionalLight(0xfff5e4, 2.35);
    key.position.set(4, 6, 5);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xeef4ff, 1.55);
    rim.position.set(-5, 3, -3);
    scene.add(rim);

    const fill = new THREE.DirectionalLight(0xc9a97e, 1.25);
    fill.position.set(0.4, -3.4, 2.8);
    scene.add(fill);

    // 56 floating gold dust particles (matching day-7 Studio ambiance)
    const pCount = 56;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 8;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 5;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 3 - 1;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const particlesMesh = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xc9a97e, size: 0.032, transparent: true, opacity: 0.48 })
    );
    scene.add(particlesMesh);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    const pivot = new THREE.Group();
    scene.add(pivot);

    let cfg = { ...initialDraft };
    let activeFocus = 'overview';
    let targetCamX = 0;
    let targetCamY = 0.08;
    let targetCamZ = 4.8;
    let targetRotX = 0.2;
    let targetRotY = -0.35;
    let currentRotX = targetRotX;
    let currentRotY = targetRotY;
    let autoRotateEnabled = true;
    let pointerOffsetX = 0;
    let pointerOffsetY = 0;
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let totalDragDist = 0;
    let jewelGroup = null;
    let buildSeq = 0;
    let destroyed = false;
    let rafId = null;
    let t = 0;

    function applyFocusPreset(partName) {
      activeFocus = partName || 'overview';
      const preset = getStudioFocusPreset(cfg.pieceId, activeFocus, camera.aspect);
      targetCamX = preset.camX;
      targetCamY = preset.camY;
      targetCamZ = preset.camZ;
      targetRotX = preset.rotX;
      if (preset.rotY !== null) targetRotY = preset.rotY;
      autoRotateEnabled = preset.autoRotate;
    }

    function rebuildModel() {
      const piece = getPiece(cfg.pieceId);
      const lineScale = getLine(cfg.line).scale;
      const req = ++buildSeq;

      Aurum3D.loadModel(piece.glb).then((template) => {
        if (destroyed || req !== buildSeq) return;
        if (jewelGroup) pivot.remove(jewelGroup);

        const group = new THREE.Group();
        const model = template.clone(true);
        const variantMat = getVariantMaterial(
          piece.glb,
          template.userData.baseMaterial,
          template.userData.basePixels,
          cfg.stoneId,
          cfg.metalId
        );
        if (variantMat) {
          model.traverse((child) => {
            if (child.isMesh) {
              child.material = variantMat;
              child.userData.pieceId = piece.id;
            }
          });
        }
        model.scale.multiplyScalar(lineScale);
        group.add(model);

        const engMesh = createEngravingMesh(cfg, lineScale);
        if (engMesh) group.add(engMesh);

        jewelGroup = group;
        pivot.add(jewelGroup);
      });
    }

    applyFocusPreset('overview');
    camera.position.set(targetCamX, targetCamY, targetCamZ);
    currentRotX = targetRotX;
    currentRotY = targetRotY;
    rebuildModel();

    const raycaster = new THREE.Raycaster();
    const mouseNDC = new THREE.Vector2();
    const canvas = renderer.domElement;

    const onDown = (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      totalDragDist = 0;
      canvas.style.cursor = 'grabbing';
    };

    const onMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        pointerOffsetX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.2;
        pointerOffsetY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.14;
      }
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      totalDragDist += Math.abs(dx) + Math.abs(dy);
      prevX = e.clientX;
      prevY = e.clientY;
      targetRotY += dx * 0.01;
      targetRotX = Math.max(-0.95, Math.min(0.95, targetRotX + dy * 0.008));
    };

    const onUp = (e) => {
      if (!isDragging) return;
      isDragging = false;
      canvas.style.cursor = 'grab';

      if (totalDragDist < 6 && typeof onPartClick === 'function' && jewelGroup) {
        const rect = canvas.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
          mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(mouseNDC, camera);
          const hits = raycaster.intersectObjects(pivot.children, true);
          if (hits.length > 0) {
            const hit = hits[0];
            if (hit.object.userData.part === 'engraving') {
              onPartClick('engraving');
              return;
            }
            const pt = jewelGroup.worldToLocal(hit.point.clone());
            let part = 'metal';
            if (cfg.pieceId === 'ring') part = pt.y > 0.24 ? 'stone' : 'metal';
            else if (cfg.pieceId === 'bracelet') part = pt.z > 0.16 && Math.abs(pt.x) > 0.12 ? 'stone' : 'metal';
            else if (cfg.pieceId === 'pendant') part = Math.abs(pt.x) > 0.30 && pt.y < 0.36 ? 'stone' : 'metal';
            else part = pt.y < 0.32 ? 'stone' : 'metal';
            onPartClick(part);
          }
        }
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const onResize = () => {
      if (destroyed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      applyFocusPreset(activeFocus);
    };
    window.addEventListener('resize', onResize);

    const animate = () => {
      if (destroyed) return;
      t += 0.016;
      if (!isDragging && autoRotateEnabled) {
        targetRotY += 0.0036;
      }
      currentRotY += (targetRotY + (activeFocus === 'overview' ? pointerOffsetX : 0) - currentRotY) * 0.085;
      currentRotX += (targetRotX + (activeFocus === 'overview' ? pointerOffsetY : 0) - currentRotX) * 0.085;

      pivot.rotation.y = currentRotY;
      pivot.rotation.x = currentRotX;
      pivot.position.y = activeFocus === 'overview' ? Math.sin(t * 1.1) * 0.045 : 0;

      camera.position.x += (targetCamX - camera.position.x) * 0.075;
      camera.position.y += (targetCamY - camera.position.y) * 0.075;
      camera.position.z += (targetCamZ - camera.position.z) * 0.075;
      camera.lookAt(camera.position.x * 0.4, 0, 0);

      particlesMesh.rotation.y = t * 0.03;
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return {
      updateConfig(nextCfg) {
        const changedPiece = nextCfg.pieceId && nextCfg.pieceId !== cfg.pieceId;
        cfg = { ...cfg, ...nextCfg };
        rebuildModel();
        if (changedPiece) applyFocusPreset(activeFocus);
      },
      focusPart(partName) {
        applyFocusPreset(partName);
      },
      pulseSpin() {
        targetRotY += 0.55;
      },
      destroy() {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        canvas.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('resize', onResize);
        pGeo.dispose();
        envTex.dispose();
        pmrem.dispose();
        renderer.dispose();
      },
    };
  }

  // DOM References
  const overlay = document.getElementById('studioOverlay');
  const stageEl = document.getElementById('customise3dStage');
  const rightBox = document.getElementById('studioRightBox');
  const rightBody = document.getElementById('studioRightBoxBody');
  const boxTitle = document.getElementById('studioBoxTitle');
  const exitBtn = document.getElementById('studioExitBtn');
  const closeBoxBtn = document.getElementById('studioCloseBoxBtn');
  const toastEl = document.getElementById('studioToast');

  if (!overlay || !stageEl) return;

  let studioViewport = null;
  let activeTab = null;
  let toastTimer = null;

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  function syncHUD() {
    const piece = getPiece(draft.pieceId);
    const line = getLine(draft.line);
    const metal = getMetal(draft.metalId);
    const stone = getStone(draft.stoneId);

    const titleEl = document.getElementById('studioPieceTitle');
    const specEl = document.getElementById('studioSpecCaption');
    const totalEl = document.getElementById('studioRunningTotal');
    const engEl = document.getElementById('studioEngravingFloating');

    if (titleEl) titleEl.textContent = `${line.name} ${piece.name}`;
    if (specEl) {
      specEl.textContent = `${metal.name} · ${piece.hasColoredGems ? stone.name : 'Pavé Diamonds'} · Size ${draft.size}`;
    }
    if (totalEl) totalEl.textContent = formatEUR(computeStudioPrice(draft));
    if (engEl) {
      const ins = [draft.engraving, draft.year].filter(Boolean).join(' · ');
      engEl.hidden = !ins;
      engEl.style.fontFamily = draft.font === 'sans' ? 'var(--font-body)' : 'var(--font-italic)';
      engEl.textContent = ins ? `Engraved: "${ins}"` : '';
    }
  }

  function renderPanel(tab) {
    if (tab === 'stone') {
      const curDelta = getStone(draft.stoneId).delta;
      return `
        <p class="studio-panel-eyebrow">Choose Gemstone</p>
        ${STUDIO_STONES.map((s) => {
          const diff = s.delta - curDelta;
          const lbl = draft.stoneId === s.id ? 'Selected' : diff >= 0 ? `+${formatEUR(diff)}` : `-${formatEUR(Math.abs(diff))}`;
          return `
            <button type="button" class="studio-option-btn" data-choose-stone="${s.id}" aria-pressed="${draft.stoneId === s.id}">
              <div style="display:flex;align-items:center;gap:12px;">
                <span class="studio-swatch-dot" style="background:${s.swatch};"></span>
                <div>
                  <div class="studio-option-name">${esc(s.name)}</div>
                  <div class="studio-option-desc">${esc(s.meaning)}</div>
                </div>
              </div>
              <span class="studio-option-delta">${lbl}</span>
            </button>`;
        }).join('')}
        ${!getPiece(draft.pieceId).hasColoredGems ? '<p class="studio-option-desc" style="margin-top:8px;">Note: Soleil Torsadé features pavé white diamonds; switch to another piece for sapphire, ruby, or emerald clusters.</p>' : ''}
      `;
    }

    if (tab === 'metal') {
      const curDelta = getMetal(draft.metalId).delta;
      return `
        <p class="studio-panel-eyebrow">Choose Precious Metal (20K ceiling)</p>
        ${STUDIO_METALS.map((m) => {
          const diff = m.delta - curDelta;
          const lbl = draft.metalId === m.id ? 'Selected' : diff >= 0 ? `+${formatEUR(diff)}` : `-${formatEUR(Math.abs(diff))}`;
          return `
            <button type="button" class="studio-option-btn" data-choose-metal="${m.id}" aria-pressed="${draft.metalId === m.id}">
              <div style="display:flex;align-items:center;gap:12px;">
                <span class="studio-swatch-dot" style="background:${m.swatch};"></span>
                <div>
                  <div class="studio-option-name">${esc(m.name)}</div>
                  <div class="studio-option-desc">${esc(m.desc)}</div>
                </div>
              </div>
              <span class="studio-option-delta">${lbl}</span>
            </button>`;
        }).join('')}
      `;
    }

    if (tab === 'piece') {
      return `
        <p class="studio-panel-eyebrow">Design Line</p>
        <div class="studio-pill-grid">
          ${STUDIO_LINES.map((l) => `
            <button type="button" class="studio-pill" data-choose-line="${l.slug}" aria-pressed="${draft.line === l.slug}">
              ${esc(l.name)}
            </button>`).join('')}
        </div>
        <p class="studio-panel-eyebrow">3D Jewellery Model</p>
        ${Object.values(STUDIO_PIECES).map((p) => `
          <button type="button" class="studio-option-btn" data-choose-piece="${p.id}" aria-pressed="${draft.pieceId === p.id}">
            <div>
              <div class="studio-option-name">${esc(p.name)}</div>
              <div class="studio-option-desc">${esc(p.category)}</div>
            </div>
            <span class="studio-option-delta">${formatEUR(p.basePrice)}</span>
          </button>`).join('')}
      `;
    }

    if (tab === 'engraving') {
      return `
        <label class="studio-field-label" for="studioEngravingInput">Inscription (+€ 350 · Max 24 chars)</label>
        <input id="studioEngravingInput" type="text" class="studio-input" value="${esc(draft.engraving)}" placeholder="e.g. Keep going" />
        <div style="display:flex;justify-content:space-between;margin:6px 0 12px;">
          <span id="studioEngravingError" style="font-size:0.78rem;color:#F5B7B7;"></span>
          <span id="studioEngravingCount" style="font-size:0.78rem;color:var(--light-62);">${draft.engraving.length} / 24</span>
        </div>
        <div class="studio-pill-row">
          ${QUOTE_SUGGESTIONS.map((q) => `<button type="button" class="studio-pill" data-quote-chip="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
        <label class="studio-field-label" for="studioYearInput">Milestone Year</label>
        <div class="studio-pill-row" style="align-items:center;">
          <input id="studioYearInput" type="text" maxlength="4" inputmode="numeric" class="studio-input" value="${esc(draft.year)}" placeholder="2026" style="width:92px;" />
          ${YEAR_SUGGESTIONS.map((yr) => `<button type="button" class="studio-pill" data-year-chip="${yr}">${yr}</button>`).join('')}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">
          <button type="button" class="studio-pill" data-choose-font="serif" aria-pressed="${draft.font === 'serif'}">Classical Serif</button>
          <button type="button" class="studio-pill" data-choose-font="sans" aria-pressed="${draft.font === 'sans'}">Humanist Sans</button>
        </div>
        <button type="button" class="studio-action-btn" id="studioApplyEngravingBtn">Apply &amp; zoom out</button>
      `;
    }

    if (tab === 'size') {
      return `
        <p class="studio-panel-eyebrow">Select Size</p>
        <div class="studio-pill-grid" style="margin-bottom:16px;">
          ${STUDIO_SIZES.map((s) => `
            <button type="button" class="studio-pill" data-choose-size="${s}" aria-pressed="${draft.size === s}">
              US ${s}
            </button>`).join('')}
        </div>
        <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--gold-24);cursor:pointer;margin-bottom:12px;">
          <input type="checkbox" id="studioFreeSizer" ${draft.freeSizer ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--c-gold);" />
          <span style="font-size:0.84rem;color:var(--light-82);">Send complimentary sizer before casting</span>
        </label>
      `;
    }

    // Review
    const piece = getPiece(draft.pieceId);
    const line = getLine(draft.line);
    const metal = getMetal(draft.metalId);
    const stone = getStone(draft.stoneId);
    const ins = [draft.engraving, draft.year].filter(Boolean).join(' · ');
    const total = computeStudioPrice(draft);

    return `
      <p class="studio-panel-eyebrow">Configuration Summary</p>
      <div class="studio-summary-list">
        <div class="studio-summary-row"><span>Piece</span><strong>${esc(line.name)} ${esc(piece.name)}</strong></div>
        <div class="studio-summary-row"><span>Metal</span><span>${esc(metal.name)}</span></div>
        <div class="studio-summary-row"><span>Stone</span><span>${esc(piece.hasColoredGems ? stone.name : 'White Diamonds')}</span></div>
        <div class="studio-summary-row"><span>Inscription</span><span>${ins ? esc(ins) : 'None'}</span></div>
        <div class="studio-summary-row"><span>Size</span><span>US ${esc(draft.size)}</span></div>
        <div class="studio-summary-total"><span>Total</span><strong>${formatEUR(total)}</strong></div>
      </div>
      <div style="display:grid;gap:10px;">
        <button type="button" class="studio-action-btn" id="studioReserveBtn">Request Bespoke Commission</button>
        <button type="button" class="studio-action-btn studio-action-btn--ghost" id="studioSaveDesignBtn">Save &amp; Share Design</button>
      </div>
      <div id="studioShareOutput"></div>
    `;
  }

  function bindPanelListeners() {
    rightBody.querySelectorAll('[data-choose-stone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyChoiceAndZoomOut({ stoneId: btn.getAttribute('data-choose-stone') });
      });
    });

    rightBody.querySelectorAll('[data-choose-metal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyChoiceAndZoomOut({ metalId: btn.getAttribute('data-choose-metal') });
      });
    });

    rightBody.querySelectorAll('[data-choose-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateDraft({ line: btn.getAttribute('data-choose-line') });
        studioViewport?.updateConfig(draft);
        syncHUD();
        rightBody.innerHTML = renderPanel('piece');
        bindPanelListeners();
      });
    });

    rightBody.querySelectorAll('[data-choose-piece]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPiece = getPiece(btn.getAttribute('data-choose-piece'));
        applyChoiceAndZoomOut({ pieceId: nextPiece.id });
      });
    });

    rightBody.querySelectorAll('[data-choose-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyChoiceAndZoomOut({ size: btn.getAttribute('data-choose-size') }, false);
      });
    });

    document.getElementById('studioFreeSizer')?.addEventListener('change', (e) => {
      updateDraft({ freeSizer: e.target.checked });
    });

    const engInput = document.getElementById('studioEngravingInput');
    const engErr = document.getElementById('studioEngravingError');
    const engCount = document.getElementById('studioEngravingCount');
    const handleEngraving = (raw) => {
      const cleaned = raw.replace(/[^a-zA-Z0-9 .,'&\-:/]/g, '');
      const msg = cleaned !== raw ? 'Letters, numbers & basic punctuation only.' : cleaned.length > 24 ? 'Max 24 chars.' : '';
      const val = cleaned.slice(0, 24);
      if (engInput && engInput.value !== val) engInput.value = val;
      if (engErr) engErr.textContent = msg;
      if (engCount) engCount.textContent = `${val.length} / 24`;
      updateDraft({ engraving: val });
      studioViewport?.updateConfig(draft);
      syncHUD();
    };
    engInput?.addEventListener('input', () => handleEngraving(engInput.value));

    rightBody.querySelectorAll('[data-quote-chip]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const q = chip.getAttribute('data-quote-chip');
        if (engInput) engInput.value = q;
        handleEngraving(q);
      });
    });

    const yearInput = document.getElementById('studioYearInput');
    yearInput?.addEventListener('input', () => {
      const y = yearInput.value.replace(/\D/g, '').slice(0, 4);
      yearInput.value = y;
      updateDraft({ year: y });
      studioViewport?.updateConfig(draft);
      syncHUD();
    });

    rightBody.querySelectorAll('[data-year-chip]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const yr = chip.getAttribute('data-year-chip');
        if (yearInput) {
          yearInput.value = yr;
          yearInput.dispatchEvent(new Event('input'));
        }
      });
    });

    rightBody.querySelectorAll('[data-choose-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateDraft({ font: btn.getAttribute('data-choose-font') });
        rightBody.querySelectorAll('[data-choose-font]').forEach((b) =>
          b.setAttribute('aria-pressed', String(b === btn))
        );
        studioViewport?.updateConfig(draft);
        syncHUD();
      });
    });

    document.getElementById('studioApplyEngravingBtn')?.addEventListener('click', closeRightBoxAndZoomOut);

    document.getElementById('studioReserveBtn')?.addEventListener('click', () => {
      showToast('Atelier commission specification saved');
      closeRightBoxAndZoomOut();
    });

    document.getElementById('studioSaveDesignBtn')?.addEventListener('click', () => {
      const id = 'AUR-' + Date.now().toString(36).toUpperCase().slice(-5);
      try {
        const list = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
        list.unshift({ id, ...draft, price: computeStudioPrice(draft), savedAt: new Date().toISOString() });
        localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 20)));
      } catch {}
      const base = window.location.href.split('#')[0];
      const shareUrl = `${base}#studio?piece=${encodeURIComponent(draft.pieceId)}&stone=${encodeURIComponent(draft.stoneId)}&metal=${encodeURIComponent(draft.metalId)}&line=${encodeURIComponent(draft.line)}`;
      const out = document.getElementById('studioShareOutput');
      if (out) {
        out.innerHTML = `
          <div class="studio-notice-box">
            <div style="font-weight:500;margin-bottom:6px;">Saved (${esc(id)})</div>
            <input type="text" readonly value="${esc(shareUrl)}" class="studio-input" style="font-size:0.8rem;margin-bottom:8px;" onclick="this.select()" />
            <button type="button" class="studio-inline-link" id="studioCopyShareBtn">Copy share link →</button>
          </div>`;
        document.getElementById('studioCopyShareBtn')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(shareUrl).catch(() => {});
          showToast('Shareable link copied');
        });
      }
    });
  }

  function openRightBox(tab) {
    activeTab = tab;
    const labels = {
      piece: 'Piece & Line',
      metal: 'Precious Metal',
      stone: 'Gemstone',
      engraving: 'Engraving',
      size: 'Ring Size',
      review: 'Review',
    };
    if (boxTitle) boxTitle.textContent = labels[tab] || 'Select';

    overlay.querySelectorAll('[data-studio-tab]').forEach((btn) => {
      btn.setAttribute('aria-expanded', String(btn.getAttribute('data-studio-tab') === tab));
    });

    studioViewport?.focusPart(tab);

    if (rightBody && rightBox) {
      rightBody.innerHTML = renderPanel(tab);
      rightBox.hidden = false;
      requestAnimationFrame(() => rightBox.classList.add('is-open'));
      bindPanelListeners();
    }
  }

  function closeRightBoxAndZoomOut() {
    activeTab = null;
    overlay.querySelectorAll('[data-studio-tab]').forEach((btn) => btn.setAttribute('aria-expanded', 'false'));
    studioViewport?.focusPart('overview');
    if (rightBox) {
      rightBox.classList.remove('is-open');
      setTimeout(() => {
        if (!activeTab) rightBox.hidden = true;
      }, 320);
    }
  }

  function applyChoiceAndZoomOut(patch, spin = true) {
    updateDraft(patch);
    studioViewport?.updateConfig(draft);
    if (spin) studioViewport?.pulseSpin();
    syncHUD();
    closeRightBoxAndZoomOut();
  }

  function openStudio(pieceId) {
    if (pieceId && STUDIO_PIECES[pieceId]) {
      const p = STUDIO_PIECES[pieceId];
      updateDraft({ pieceId: p.id, metalId: p.defaultMetal, stoneId: p.defaultStone });
    }
    Aurum3D.setPaused(true);
    overlay.hidden = false;
    document.body.classList.add('studio-active');
    document.body.style.overflow = 'hidden';
    syncHUD();

    if (studioViewport) {
      studioViewport.destroy();
      studioViewport = null;
    }
    studioViewport = mountStudioViewport(stageEl, draft, (part) => {
      if (part === 'stone') openRightBox('stone');
      else if (part === 'engraving') openRightBox('engraving');
      else openRightBox('metal');
    });
  }

  function closeStudio() {
    closeRightBoxAndZoomOut();
    if (studioViewport) {
      studioViewport.destroy();
      studioViewport = null;
    }
    overlay.hidden = true;
    document.body.classList.remove('studio-active');
    document.body.style.overflow = '';
    Aurum3D.setPaused(false);
    if (window.location.hash.startsWith('#studio')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  // Bind Studio open triggers across Nav, Mobile Drawer, Hero, Collections, High Jewellery & Icon
  document.querySelectorAll('[data-open-studio]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      const drawer = document.getElementById('mobileDrawer');
      const hamburger = document.getElementById('navHamburger');
      if (drawer && drawer.classList.contains('is-open')) {
        drawer.classList.remove('is-open');
        hamburger?.classList.remove('is-open');
        hamburger?.setAttribute('aria-expanded', 'false');
        drawer.setAttribute('aria-hidden', 'true');
      }
      openStudio(trigger.getAttribute('data-open-studio'));
    });
  });

  overlay.querySelectorAll('[data-studio-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-studio-tab');
      if (activeTab === tab) closeRightBoxAndZoomOut();
      else openRightBox(tab);
    });
  });

  closeBoxBtn?.addEventListener('click', closeRightBoxAndZoomOut);
  exitBtn?.addEventListener('click', closeStudio);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) {
      if (activeTab) closeRightBoxAndZoomOut();
      else closeStudio();
    }
  });

  // Support #studio?piece=...&stone=...&metal=...&line=... share links
  function handleStudioHash() {
    const h = window.location.hash || '';
    if (!h.startsWith('#studio')) return;
    const qs = h.includes('?') ? new URLSearchParams(h.split('?')[1]) : new URLSearchParams();
    const patch = {};
    if (qs.get('piece') && STUDIO_PIECES[qs.get('piece')]) patch.pieceId = qs.get('piece');
    if (qs.get('stone') && STUDIO_STONES.some((s) => s.id === qs.get('stone'))) patch.stoneId = qs.get('stone');
    if (qs.get('metal') && STUDIO_METALS.some((m) => m.id === qs.get('metal'))) patch.metalId = qs.get('metal');
    if (qs.get('line') && STUDIO_LINES.some((l) => l.slug === qs.get('line'))) patch.line = qs.get('line');
    if (Object.keys(patch).length) updateDraft(patch);
    openStudio();
  }

  window.__aurumStudioApi = {
    PIECES: STUDIO_PIECES,
    getVariantMaterial,
    getDraft: () => ({ ...draft }),
    closeStudio,
  };

  window.addEventListener('hashchange', handleStudioHash);
  handleStudioHash();
})();

// ════════════════════════════════════
// 16. LIVE AR TRY-ON (MEDIAPIPE HANDS + MINDAR FACE + THREE.JS)
// ════════════════════════════════════
(function initAurumAR() {
  const overlay = document.getElementById('arOverlay');
  const stageEl = document.getElementById('arStage');
  const videoEl = document.getElementById('arVideo');
  const canvasHost = document.getElementById('arCanvasHost');
  const statusEl = document.getElementById('arStatusBadge');
  const titleEl = document.getElementById('arPieceTitle');
  const permCard = document.getElementById('arPermissionCard');
  const permMsg = document.getElementById('arPermissionMsg');
  const exitBtn = document.getElementById('arExitBtn');
  const flipBtn = document.getElementById('arFlipCamBtn');
  const captureBtn = document.getElementById('arCaptureBtn');
  const retryCamBtn = document.getElementById('arRetryCamBtn');
  const cancelPermBtn = document.getElementById('arCancelPermBtn');
  const scaleSlider = document.getElementById('arScaleSlider');
  const studioLaunchArBtn = document.getElementById('studioLaunchArBtn');

  if (!overlay || !stageEl || !videoEl || !canvasHost) return;

  const AR_PIECES = {
    ring:      { id: 'ring',      name: "L'Étoile Solitaire", tracker: 'hands', glb: 'assets/ring.glb' },
    bracelet:  { id: 'bracelet',  name: 'Lien Céleste',       tracker: 'hands', glb: 'assets/bracelet.glb' },
    earrings:  { id: 'earrings',  name: 'Éclat Dual',         tracker: 'mindar', glb: 'assets/earrings.glb' },
    earrings2: { id: 'earrings2', name: 'Soleil Torsadé',     tracker: 'mindar', glb: 'assets/earrings2.glb' },
  };

  let activePieceId = 'ring';
  let activeMetal = '18k-yellow';
  let activeStone = 'sapphire';
  let userScale = 1.0;
  let facingMode = 'user';
  let isOpen = false;

  let mediaStream = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let envTex = null;
  let pmrem = null;

  // Hand tracking state (MediaPipe Hands)
  let handLandmarker = null;
  let handLandmarkerPromise = null;
  let handLoopRaf = null;
  let lastHandVideoTs = -1;
  let handRoot = null;
  let handJewelHolder = null;
  let handOccluder = null;
  let handSmoothInitialized = false;
  const smoothHandPos = new THREE.Vector3();
  const smoothHandQuat = new THREE.Quaternion();
  let smoothHandScale = 1;

  // Face tracking state (MindAR Face Controller)
  let mindarController = null;
  let mindarSetupMirrored = null;
  let mindarInitPromise = null;
  let mindarRunning = false;
  let arOpSeq = 0;
  let faceOccluder = null;
  let leftEarAnchor = null;
  let rightEarAnchor = null;

  // Cached split earring geometries (derived from existing earrings.glb & earrings2.glb)
  const splitEarringCache = new Map();

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function getPieceCfg(id) {
    return AR_PIECES[id] || AR_PIECES.ring;
  }

  function isMirrored() {
    return facingMode === 'user';
  }

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.44;
    renderer.setClearColor(0x000000, 0);

    canvasHost.innerHTML = '';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    canvasHost.appendChild(renderer.domElement);

    pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    scene = new THREE.Scene();
    scene.environment = envTex;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 1.55;

    const key = new THREE.DirectionalLight(0xfff5e4, 2.35);
    key.position.set(3, 5, 4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xeef4ff, 1.55);
    rim.position.set(-4, 2, 3);
    scene.add(rim);

    const fill = new THREE.DirectionalLight(0xffe6c7, 1.25);
    fill.position.set(0, -3, 3);
    scene.add(fill);

    camera = new THREE.PerspectiveCamera(45, 1, 0.2, 500);

    // Hand tracking group + cylindrical depth occluder
    handRoot = new THREE.Group();
    handRoot.visible = false;
    handJewelHolder = new THREE.Group();
    handRoot.add(handJewelHolder);
    handOccluder = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 24),
      new THREE.MeshBasicMaterial({ colorWrite: false })
    );
    handOccluder.renderOrder = 0;
    handRoot.add(handOccluder);
    scene.add(handRoot);

    // MindAR Face ear anchors
    leftEarAnchor = new THREE.Group();
    leftEarAnchor.matrixAutoUpdate = false;
    leftEarAnchor.visible = false;
    scene.add(leftEarAnchor);

    rightEarAnchor = new THREE.Group();
    rightEarAnchor.matrixAutoUpdate = false;
    rightEarAnchor.visible = false;
    scene.add(rightEarAnchor);
  }

  function syncCoverLayout() {
    if (!renderer || !videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return;
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const cw = stageEl.clientWidth || window.innerWidth;
    const ch = stageEl.clientHeight || window.innerHeight;
    const videoAspect = vw / vh;
    const stageAspect = cw / ch;

    let drawW, drawH;
    if (videoAspect > stageAspect) {
      drawH = ch;
      drawW = drawH * videoAspect;
    } else {
      drawW = cw;
      drawH = drawW / videoAspect;
    }
    const top = -(drawH - ch) / 2;
    const left = -(drawW - cw) / 2;

    videoEl.setAttribute('width', vw);
    videoEl.setAttribute('height', vh);
    videoEl.style.width = `${drawW}px`;
    videoEl.style.height = `${drawH}px`;
    videoEl.style.top = `${top}px`;
    videoEl.style.left = `${left}px`;
    videoEl.style.transform = isMirrored() ? 'scaleX(-1)' : 'scaleX(1)';

    canvasHost.style.width = `${drawW}px`;
    canvasHost.style.height = `${drawH}px`;
    canvasHost.style.top = `${top}px`;
    canvasHost.style.left = `${left}px`;

    renderer.setSize(vw, vh, false);

    if (getPieceCfg(activePieceId).tracker === 'mindar' && mindarController && mindarRunning) {
      mindarController.onInputResized(videoEl);
      const cp = mindarController.getCameraParams();
      camera.fov = cp.fov;
      camera.aspect = cp.aspect;
      camera.near = cp.near;
      camera.far = cp.far;
      camera.updateProjectionMatrix();
    } else {
      camera.fov = 45;
      camera.aspect = videoAspect;
      camera.near = 0.2;
      camera.far = 500;
      camera.updateProjectionMatrix();
    }
  }

  function applyVariantAndOrder(rootObj, template, glbUrl) {
    const api = window.__aurumStudioApi;
    const mat = api
      ? api.getVariantMaterial(glbUrl, template.userData.baseMaterial, template.userData.basePixels, activeStone, activeMetal)
      : template.userData.baseMaterial;
    rootObj.traverse((c) => {
      if (c.isMesh) {
        if (mat) c.material = mat;
        c.renderOrder = 2;
      }
    });
  }

  function splitEarringPair(glbUrl, template) {
    if (splitEarringCache.has(glbUrl)) return splitEarringCache.get(glbUrl);
    const rootChild = template.children[0];
    let srcMesh = null;
    rootChild.traverse((c) => {
      if (c.isMesh && !srcMesh) srcMesh = c;
    });
    if (!srcMesh || !srcMesh.geometry) return null;

    const geo = srcMesh.geometry;
    const pos = geo.attributes.position;
    const idx = geo.index;
    const leftIdx = [];
    const rightIdx = [];

    if (idx) {
      const arr = idx.array;
      for (let i = 0; i < arr.length; i += 3) {
        const cx = (pos.getX(arr[i]) + pos.getX(arr[i + 1]) + pos.getX(arr[i + 2])) / 3;
        if (cx < 0) leftIdx.push(arr[i], arr[i + 1], arr[i + 2]);
        else rightIdx.push(arr[i], arr[i + 1], arr[i + 2]);
      }
    }

    const buildSideGeo = (indices) => {
      const g = geo.clone();
      g.setIndex(indices);
      g.computeBoundingBox();
      return g;
    };

    const res = {
      leftGeo: buildSideGeo(leftIdx),
      rightGeo: buildSideGeo(rightIdx),
      rootScale: rootChild.scale.clone(),
    };
    splitEarringCache.set(glbUrl, res);
    return res;
  }

  function makeAnchoredEarringMesh(sideGeo, rootScale, mat) {
    const holder = new THREE.Group();
    const m = new THREE.Mesh(sideGeo, mat);
    const bb = sideGeo.boundingBox;
    // Normalize single-earring height to 1.0 with hook top at origin so MindAR faceScale anchors size consistently
    const rawH = Math.max(1e-4, (bb.max.y - bb.min.y) * rootScale.y);
    const invH = 1 / rawH;
    m.scale.set(rootScale.x * invH, rootScale.y * invH, rootScale.z * invH);
    const cx = ((bb.min.x + bb.max.x) * 0.5) * rootScale.x * invH;
    const topY = bb.max.y * rootScale.y * invH;
    const cz = ((bb.min.z + bb.max.z) * 0.5) * rootScale.z * invH;
    m.position.set(-cx, -topY, -cz);
    m.renderOrder = 2;
    holder.add(m);
    return holder;
  }

  async function refreshActivePieceMesh() {
    const cfg = getPieceCfg(activePieceId);
    if (titleEl) titleEl.textContent = cfg.name;
    overlay.querySelectorAll('[data-ar-piece]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-ar-piece') === activePieceId));
    });

    const template = await Aurum3D.loadModel(cfg.glb);
    if (!isOpen || activePieceId !== cfg.id) return;

    if (cfg.tracker === 'hands') {
      handJewelHolder.clear();
      const clone = template.clone(true);
      applyVariantAndOrder(clone, template, cfg.glb);
      handJewelHolder.add(clone);
    } else {
      leftEarAnchor.clear();
      rightEarAnchor.clear();
      const split = splitEarringPair(cfg.glb, template);
      if (!split) return;
      const api = window.__aurumStudioApi;
      const mat = api
        ? api.getVariantMaterial(cfg.glb, template.userData.baseMaterial, template.userData.basePixels, activeStone, activeMetal)
        : template.userData.baseMaterial;

      const leftMesh = makeAnchoredEarringMesh(split.leftGeo, split.leftGeo ? split.rootScale : new THREE.Vector3(1, 1, 1), mat);
      const rightMesh = makeAnchoredEarringMesh(split.rightGeo, split.rootScale, mat);

      // MindAR getLandmarkMatrix already bakes faceScale (~15.5 cm) into anchor space
      const earScale = (cfg.id === 'earrings2' ? 0.24 : 0.21) * userScale;
      leftMesh.scale.setScalar(earScale);
      rightMesh.scale.setScalar(earScale);
      // Offset hook top from mid-tragus landmarks (93 / 323) directly onto the earlobe piercing
      leftMesh.position.set(-0.018, -0.022, -0.014);
      rightMesh.position.set(0.018, -0.022, -0.014);

      leftEarAnchor.add(leftMesh);
      rightEarAnchor.add(rightMesh);
    }
  }

  async function getHandLandmarker() {
    if (handLandmarker) return handLandmarker;
    if (!handLandmarkerPromise) {
      handLandmarkerPromise = (async () => {
        const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs');
        const { FilesetResolver, HandLandmarker } = vision;
        const fileset = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
        );
        const modelUrl =
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
        try {
          handLandmarker = await HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          handLandmarker = await HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }
        return handLandmarker;
      })();
    }
    return handLandmarkerPromise;
  }

  function updateHandPose(landmarks, worldLandmarks, handednessName) {
    const mirrored = isMirrored();
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));

    const sx0 = mirrored ? 1 - landmarks[0].x : landmarks[0].x;
    const sy0 = landmarks[0].y;
    const sx9 = mirrored ? 1 - landmarks[9].x : landmarks[9].x;
    const sy9 = landmarks[9].y;

    const sPalm = Math.hypot((sx9 - sx0) * camera.aspect, sy9 - sy0);
    const w0 = worldLandmarks[0];
    const w9 = worldLandmarks[9];
    const wPalm = Math.hypot(w9.x - w0.x, w9.y - w0.y, w9.z - w0.z) || 0.092;
    const depthZ = Math.max(14, Math.min(180, (wPalm * 100) / Math.max(0.03, sPalm * tanHalfFov)));

    const unproject = (idx) => {
      const lm = landmarks[idx];
      const wlm = worldLandmarks[idx];
      const sx = mirrored ? 1 - lm.x : lm.x;
      const sy = lm.y;
      const z = depthZ + (wlm ? wlm.z - w9.z : (lm.z - landmarks[9].z) * 0.1) * 100;
      return new THREE.Vector3(
        (sx * 2 - 1) * z * tanHalfFov * camera.aspect,
        -(sy * 2 - 1) * z * tanHalfFov,
        -z
      );
    };

    const p0 = unproject(0);
    const p5 = unproject(5);
    const p9 = unproject(9);
    const p13 = unproject(13);
    const p14 = unproject(14);
    const p17 = unproject(17);

    const vIndex = new THREE.Vector3().subVectors(p5, p0);
    const vPinky = new THREE.Vector3().subVectors(p17, p0);
    const handSign = (handednessName === 'Right' ? 1 : -1) * (mirrored ? 1 : -1);
    const backNormal = new THREE.Vector3().crossVectors(vIndex, vPinky).multiplyScalar(handSign).normalize();

    const targetPos = new THREE.Vector3();
    const basisX = new THREE.Vector3();
    const basisY = new THREE.Vector3();
    const basisZ = new THREE.Vector3();
    let targetScale = 1;

    if (activePieceId === 'ring') {
      targetPos.lerpVectors(p13, p14, 0.36);
      basisZ.subVectors(p14, p13).normalize(); // finger axis passes through ring hole
      basisY.copy(backNormal).addScaledVector(basisZ, -backNormal.dot(basisZ)).normalize();
      basisX.crossVectors(basisY, basisZ).normalize();

      const fingerGap = Math.min(p13.distanceTo(p9), p13.distanceTo(p17));
      targetScale = ((fingerGap * 0.72) / 1.55) * userScale;

      handOccluder.rotation.set(Math.PI / 2, 0, 0);
      handOccluder.scale.set(0.65, 2.8, 0.65);
    } else {
      const forearmDir = new THREE.Vector3().subVectors(p9, p0).normalize();
      const palmLen = p9.distanceTo(p0);
      targetPos.copy(p0).addScaledVector(forearmDir, -palmLen * 0.24);
      basisY.copy(forearmDir); // arm passes along bracelet Y
      basisZ.copy(backNormal).addScaledVector(basisY, -backNormal.dot(basisY)).normalize();
      basisX.crossVectors(basisY, basisZ).normalize();

      const wristW = p5.distanceTo(p17);
      targetScale = ((wristW * 0.94) / 1.85) * userScale;

      handOccluder.rotation.set(0, 0, 0);
      handOccluder.scale.set(0.68, 1.5, 0.56);
    }

    const rotMat = new THREE.Matrix4().makeBasis(basisX, basisY, basisZ);
    const targetQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

    if (!handSmoothInitialized) {
      smoothHandPos.copy(targetPos);
      smoothHandQuat.copy(targetQuat);
      smoothHandScale = targetScale;
      handSmoothInitialized = true;
    } else {
      smoothHandPos.lerp(targetPos, 0.38);
      smoothHandQuat.slerp(targetQuat, 0.35);
      smoothHandScale += (targetScale - smoothHandScale) * 0.35;
    }

    handRoot.position.copy(smoothHandPos);
    handRoot.quaternion.copy(smoothHandQuat);
    handRoot.scale.setScalar(smoothHandScale);
    handRoot.visible = true;
  }

  function stopTrackers() {
    if (handLoopRaf) {
      cancelAnimationFrame(handLoopRaf);
      handLoopRaf = null;
    }
    if (mindarController && mindarRunning) {
      mindarController.stopProcessVideo();
      mindarRunning = false;
    }
    if (handRoot) handRoot.visible = false;
    if (faceOccluder) faceOccluder.visible = false;
    if (leftEarAnchor) leftEarAnchor.visible = false;
    if (rightEarAnchor) rightEarAnchor.visible = false;
    handSmoothInitialized = false;
  }

  async function ensureMindarController(mirrored) {
    if (mindarController && mindarSetupMirrored === mirrored) {
      return mindarController;
    }
    if (mindarInitPromise && mindarSetupMirrored === mirrored) {
      return mindarInitPromise;
    }
    mindarSetupMirrored = mirrored;
    mindarController = null;
    mindarInitPromise = (async () => {
      const { Controller } = await import('https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-face.prod.js');
      const ctrl = new Controller({ filterMinCF: 0.001, filterBeta: 100 });
      await ctrl.setup(mirrored);
      mindarController = ctrl;
      return ctrl;
    })();
    try {
      return await mindarInitPromise;
    } catch (err) {
      mindarInitPromise = null;
      mindarSetupMirrored = null;
      throw err;
    }
  }

  async function startHandsTracker(seq) {
    stopTrackers();
    setStatus('Loading MediaPipe Hands…');
    const hl = await getHandLandmarker();
    if (!isOpen || seq !== arOpSeq || getPieceCfg(activePieceId).tracker !== 'hands') return;

    syncCoverLayout();
    setStatus(activePieceId === 'ring' ? 'Hold up hand for Ring' : 'Show wrist for Bracelet');

    const loop = () => {
      if (!isOpen || seq !== arOpSeq || getPieceCfg(activePieceId).tracker !== 'hands') return;
      handLoopRaf = requestAnimationFrame(loop);
      if (videoEl.readyState < 2) return;

      const ts = performance.now();
      if (ts <= lastHandVideoTs) return;
      lastHandVideoTs = ts;

      try {
        const res = hl.detectForVideo(videoEl, ts);
        if (res && res.landmarks && res.landmarks.length > 0 && res.worldLandmarks && res.worldLandmarks.length > 0) {
          const hName = res.handednesses?.[0]?.[0]?.categoryName || 'Right';
          updateHandPose(res.landmarks[0], res.worldLandmarks[0], hName);
          setStatus(activePieceId === 'ring' ? 'Ring Locked · MediaPipe Hands' : 'Bracelet Locked · MediaPipe Hands');
        } else {
          handRoot.visible = false;
          handSmoothInitialized = false;
          setStatus(activePieceId === 'ring' ? 'Show your hand to try on Ring' : 'Show your wrist to try on Bracelet');
        }
      } catch {}

      renderer.render(scene, camera);
    };
    loop();
  }

  async function startMindARTracker(seq) {
    stopTrackers();
    setStatus('Loading MindAR Face…');
    const mirrored = isMirrored();

    const ctrl = await ensureMindarController(mirrored);
    if (!isOpen || seq !== arOpSeq || getPieceCfg(activePieceId).tracker !== 'mindar') return;

    if (!faceOccluder) {
      const faceGeo = ctrl.createThreeFaceGeometry(THREE);
      faceOccluder = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ colorWrite: false }));
      faceOccluder.matrixAutoUpdate = false;
      faceOccluder.renderOrder = 0;
      faceOccluder.visible = false;
      scene.add(faceOccluder);
    }

    await ctrl.dummyRun(videoEl);
    if (!isOpen || seq !== arOpSeq || getPieceCfg(activePieceId).tracker !== 'mindar') return;

    mindarRunning = true;
    syncCoverLayout();

    ctrl.onUpdate = ({ hasFace, estimateResult }) => {
      if (!isOpen || !mindarRunning) return;
      if (hasFace && estimateResult) {
        faceOccluder.visible = true;
        faceOccluder.matrix.set(...estimateResult.faceMatrix);

        leftEarAnchor.visible = true;
        leftEarAnchor.matrix.set(...ctrl.getLandmarkMatrix(93));

        rightEarAnchor.visible = true;
        rightEarAnchor.matrix.set(...ctrl.getLandmarkMatrix(323));
        setStatus('Earrings Locked · MindAR Face');
      } else {
        faceOccluder.visible = false;
        leftEarAnchor.visible = false;
        rightEarAnchor.visible = false;
        setStatus('Align your face for MindAR Earrings');
      }
      renderer.render(scene, camera);
    };

    ctrl.processVideo(videoEl);
  }

  async function startCamera() {
    permCard.hidden = true;
    setStatus('Starting camera…');
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      permMsg.textContent = 'Camera API is unavailable in this browser. Please open over HTTPS or localhost with webcam permissions.';
      permCard.hidden = false;
      setStatus('Camera Unavailable');
      return false;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      videoEl.srcObject = mediaStream;
      await new Promise((resolve) => {
        if (videoEl.readyState >= 1) resolve();
        else videoEl.addEventListener('loadedmetadata', resolve, { once: true });
      });
      await videoEl.play();
      syncCoverLayout();
      return true;
    } catch (err) {
      permMsg.textContent =
        err && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings and tap Enable Camera.'
          : 'No active webcam was detected or camera access failed. Connect a camera and tap Enable Camera.';
      permCard.hidden = false;
      setStatus('Camera Required');
      return false;
    }
  }

  async function activatePiece(pieceId) {
    const seq = ++arOpSeq;
    activePieceId = AR_PIECES[pieceId] ? pieceId : 'ring';
    await refreshActivePieceMesh();
    if (!isOpen || seq !== arOpSeq || !mediaStream) return;
    if (getPieceCfg(activePieceId).tracker === 'hands') {
      await startHandsTracker(seq);
    } else {
      await startMindARTracker(seq);
    }
  }

  function syncSwatches() {
    overlay.querySelectorAll('[data-ar-metal]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-ar-metal') === activeMetal);
    });
    overlay.querySelectorAll('[data-ar-stone]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-ar-stone') === activeStone);
    });
  }

  async function openAR(pieceId, opts = {}) {
    const targetId = AR_PIECES[pieceId] ? pieceId : 'ring';
    activePieceId = targetId;
    if (opts.metalId) activeMetal = opts.metalId;
    if (opts.stoneId) activeStone = opts.stoneId;

    // Close Studio if launched from inside Studio
    const studioOv = document.getElementById('studioOverlay');
    if (studioOv && !studioOv.hidden && window.__aurumStudioApi) {
      window.__aurumStudioApi.closeStudio();
    }

    isOpen = true;
    Aurum3D.setPaused(true);
    overlay.hidden = false;
    document.body.classList.add('ar-active');
    document.body.style.overflow = 'hidden';

    ensureRenderer();
    syncSwatches();
    refreshActivePieceMesh();

    const ok = await startCamera();
    if (ok && isOpen) {
      await activatePiece(activePieceId);
    }
  }

  function closeAR() {
    isOpen = false;
    arOpSeq++;
    stopTrackers();
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    videoEl.srcObject = null;
    overlay.hidden = true;
    permCard.hidden = true;
    document.body.classList.remove('ar-active');
    document.body.style.overflow = '';
    Aurum3D.setPaused(false);
  }

  // Bind AR triggers across site & Studio
  document.querySelectorAll('[data-open-ar]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      const drawer = document.getElementById('mobileDrawer');
      const hamburger = document.getElementById('navHamburger');
      if (drawer && drawer.classList.contains('is-open')) {
        drawer.classList.remove('is-open');
        hamburger?.classList.remove('is-open');
        hamburger?.setAttribute('aria-expanded', 'false');
        drawer.setAttribute('aria-hidden', 'true');
      }
      openAR(trigger.getAttribute('data-open-ar'));
    });
  });

  studioLaunchArBtn?.addEventListener('click', () => {
    const api = window.__aurumStudioApi;
    if (!api) return openAR('ring');
    const d = api.getDraft();
    const mappedPiece = AR_PIECES[d.pieceId] ? d.pieceId : 'ring';
    openAR(mappedPiece, { metalId: d.metalId, stoneId: d.stoneId });
  });

  overlay.querySelectorAll('[data-ar-piece]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextId = btn.getAttribute('data-ar-piece');
      if (nextId !== activePieceId) activatePiece(nextId);
    });
  });

  overlay.querySelectorAll('[data-ar-metal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeMetal = btn.getAttribute('data-ar-metal');
      syncSwatches();
      refreshActivePieceMesh();
    });
  });

  overlay.querySelectorAll('[data-ar-stone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeStone = btn.getAttribute('data-ar-stone');
      syncSwatches();
      refreshActivePieceMesh();
    });
  });

  scaleSlider?.addEventListener('input', () => {
    userScale = parseFloat(scaleSlider.value) || 1.0;
    if (getPieceCfg(activePieceId).tracker === 'mindar') {
      refreshActivePieceMesh();
    }
  });

  flipBtn?.addEventListener('click', async () => {
    facingMode = facingMode === 'user' ? 'environment' : 'user';
    const ok = await startCamera();
    if (ok && isOpen) await activatePiece(activePieceId);
  });

  captureBtn?.addEventListener('click', () => {
    if (!videoEl.videoWidth || !renderer) return;
    const out = document.createElement('canvas');
    out.width = videoEl.videoWidth;
    out.height = videoEl.videoHeight;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (isMirrored()) {
      ctx.translate(out.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, 0, 0, out.width, out.height);
    ctx.restore();

    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0, out.width, out.height);

    const a = document.createElement('a');
    a.download = `aurum-ar-${activePieceId}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
    setStatus('Snapshot Saved');
  });

  retryCamBtn?.addEventListener('click', async () => {
    const ok = await startCamera();
    if (ok && isOpen) await activatePiece(activePieceId);
  });

  cancelPermBtn?.addEventListener('click', closeAR);
  exitBtn?.addEventListener('click', closeAR);
  window.addEventListener('resize', () => { if (isOpen) syncCoverLayout(); });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) closeAR();
  });
})();

// ════════════════════════════════════
// REFRESH ON LOAD / RESIZE
// ════════════════════════════════════
window.addEventListener('load',   () => { if (window.ScrollTrigger) ScrollTrigger.refresh(); });
window.addEventListener('resize', () => { if (window.ScrollTrigger) ScrollTrigger.refresh(); });
