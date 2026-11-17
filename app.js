/* ══════════════════════════════════════════════════════════════════
   AURUM — HAUTE JOAILLERIE GSAP ANIMATION ENGINE
   Choreography: Curtain Reveals · Magnetic CTAs · Parallax · Velvet Easing
══════════════════════════════════════════════════════════════════ */

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

// ════════════════════════════════════
// 1. HAIRLINE SCROLL PROGRESS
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
      scrub: 0.25
    }
  });
})();

// ════════════════════════════════════
// 2. CINEMATIC PRELOADER & OPENING
// ════════════════════════════════════
(function initLoader() {
  const loader = document.getElementById('loader');
  if (!loader) {
    initHeroAnim();
    initNavAnim();
    return;
  }

  // Prepare hero image zoomed-in before reveal
  gsap.set('.hero-img', { scale: 1.18 });

  const tl = gsap.timeline({
    onComplete: () => {
      loader.style.pointerEvents = 'none';
      loader.style.display = 'none';
    }
  });

  tl
    .to('.loader-logo', {
      opacity: 1,
      letterSpacing: '0.62em',
      duration: 1.3,
      ease: 'power3.out'
    })
    .to('.loader-sub', {
      opacity: 1,
      y: 0,
      duration: 0.9,
      ease: 'power2.out'
    }, '-=0.8')
    .to('.loader-line span', {
      width: '100%',
      duration: 1.3,
      ease: 'power3.inOut'
    }, '-=0.7')
    .to('.loader-inner', {
      opacity: 0,
      y: -25,
      duration: 0.7,
      ease: 'power3.in',
      delay: 0.25
    })
    .to(loader, {
      clipPath: 'inset(0% 0% 100% 0%)',
      duration: 1.25,
      ease: 'power4.inOut',
      onStart: () => {
        initHeroAnim();
        initNavAnim();
      }
    }, '-=0.25');
})();

// ════════════════════════════════════
// 3. CONTEXTUAL CUSTOM CURSOR
// ════════════════════════════════════
(function initCursor() {
  const ring = document.getElementById('cursorRing');
  const dot  = document.getElementById('cursorDot');
  const text = document.getElementById('cursorText');
  if (!ring || !dot) return;

  let mx = window.innerWidth / 2, my = window.innerHeight / 2;
  let rx = mx, ry = my;

  document.addEventListener('mousemove', e => {
    mx = e.clientX;
    my = e.clientY;
    gsap.to(dot, { x: mx, y: my, duration: 0.08, ease: 'none' });
  });

  gsap.ticker.add(() => {
    rx += (mx - rx) * 0.11;
    ry += (my - ry) * 0.11;
    gsap.set(ring, { x: rx, y: ry });
  });

  // Standard interactive hover
  document.querySelectorAll('a, button, input, select, textarea, .press-item').forEach(el => {
    el.addEventListener('mouseenter', () => ring.classList.add('hovering'));
    el.addEventListener('mouseleave', () => ring.classList.remove('hovering'));
  });

  // Contextual "VIEW" label on jewellery photography cards
  document.querySelectorAll('.col-card__visual, .lb-item, .hj-img-frame').forEach(el => {
    el.addEventListener('mouseenter', () => {
      if (text) text.textContent = 'VIEW';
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
// 4. MAGNETIC BUTTON INTERACTION
// ════════════════════════════════════
(function initMagneticButtons() {
  document.querySelectorAll('.cta-primary').forEach(btn => {
    btn.addEventListener('mousemove', e => {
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
// 5. NAVIGATION BAR
// ════════════════════════════════════
function initNavAnim() {
  const nav = document.getElementById('nav');

  gsap.to('.nav-left a, .nav-right a, .nav-logo a, .nav-search', {
    opacity: 1,
    y: 0,
    duration: 1.2,
    stagger: 0.08,
    ease: 'power3.out',
    delay: 0.2
  });

  ScrollTrigger.create({
    start: 100,
    onEnter: () => {
      nav.classList.add('scrolled');
      nav.classList.remove('dark-nav', 'light-nav');
    },
    onLeaveBack: () => {
      nav.classList.remove('scrolled');
      const hero = document.getElementById('hero');
      const isLightHero = hero && hero.classList.contains('hero--light');
      nav.classList.add(isLightHero ? 'light-nav' : 'dark-nav');
    }
  });

  // Smooth velvet anchor scroll
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const href = a.getAttribute('href');
      if (href === '#') {
        e.preventDefault();
        gsap.to(window, { scrollTo: 0, duration: 1.5, ease: 'power4.inOut' });
        return;
      }
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      gsap.to(window, {
        scrollTo: { y: target, offsetY: 75 },
        duration: 1.6,
        ease: 'power4.inOut'
      });
    });
  });
}

// ════════════════════════════════════
// 6. HERO — ROLLS-ROYCE MINIMALIST REVEAL
// ════════════════════════════════════
function initHeroAnim() {
  const tl = gsap.timeline({ delay: 0.1 });

  // Regal slow zoom-out settle on the full-viewport physical jewel
  tl
    .fromTo('.hero-img',
      { scale: 1.14 },
      { scale: 1, duration: 2.8, ease: 'power3.out' },
      0
    )
    .fromTo('.hero-title .hero-line',
      { yPercent: 110, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: 1.35, ease: 'power4.out' },
      0.35
    )
    .fromTo('.rr-pill',
      { y: 18, opacity: 0 },
      { y: 0, opacity: 1, duration: 1.0, ease: 'power3.out' },
      0.75
    )
    .fromTo('.hero-indices',
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' },
      0.95
    );

  // Subtle scrubbed depth parallax on scroll
  gsap.to('.hero-img', {
    yPercent: 12,
    scale: 1.05,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: 'top top',
      end: 'bottom top',
      scrub: 1.5
    }
  });

  gsap.to('.hero-minimal', {
    y: 45,
    opacity: 0,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: '35% top',
      end: 'bottom top',
      scrub: 1.2
    }
  });
}

// ── Automatic Rolls-Royce Cinematic Showcase (01 → 02 → 03) ──
(function initHeroAutoShowcase() {
  const pieces = [
    {
      html: `L'Étoile <em class="hero-italic">Solitaire</em>`,
      img: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?w=1920&q=95&fit=crop&crop=center',
      alt: "L'Étoile Solitaire Diamond Ring",
      theme: 'dark' // Matches matte obsidian velvet box
    },
    {
      html: `Lumière <em class="hero-italic">Éternelle</em>`,
      img: 'https://images.unsplash.com/photo-1599643477877-530eb83abc8e?w=1920&q=95&fit=crop&crop=center',
      alt: 'Lumière Éternelle Faceted Emerald Pendant',
      theme: 'dark' // Matches dark champagne bokeh backdrop
    },
    {
      html: `Halo <em class="hero-italic">Diamant</em>`,
      img: 'https://images.unsplash.com/photo-1598560917505-59a3ad559071?w=1920&q=95&fit=crop&crop=center',
      alt: 'Halo Diamant Cushion Platinum Pendant',
      theme: 'light' // Matches luminous pearl studio backdrop
    }
  ];

  // Preload all 3 hero photographs for instantaneous transitions
  pieces.forEach(p => { const i = new Image(); i.src = p.img; });

  const heroEl  = document.getElementById('hero');
  const navEl   = document.getElementById('nav');
  const buttons = document.querySelectorAll('.idx-btn');
  const titleEl = document.getElementById('heroTitle');
  const imgEl   = document.getElementById('heroProductImg');

  if (!buttons.length || !imgEl || !titleEl || !heroEl) return;

  let activeIdx   = 0;
  let isSwitching = false;
  let autoTimer   = null;
  const SLIDE_INTERVAL = 4500; // 4.5s serene luxury cadence

  function goToSlide(idx) {
    if (idx === activeIdx || isSwitching) return;

    isSwitching = true;
    activeIdx = idx;
    const piece = pieces[idx];

    buttons.forEach((b, i) => b.classList.toggle('active', i === idx));

    const tl = gsap.timeline({
      onComplete: () => { isSwitching = false; }
    });

    tl
      .to(titleEl, { y: -14, opacity: 0, duration: 0.4, ease: 'power2.in' }, 0)
      .to(imgEl, { opacity: 0, scale: 1.07, duration: 0.55, ease: 'power2.inOut' }, 0)
      .add(() => {
        imgEl.src = piece.img;
        imgEl.alt = piece.alt;
        titleEl.innerHTML = `<span class="hero-line">${piece.html}</span>`;

        // Adapt Hero & Nav theme seamlessly to match the active image's backdrop
        const isLight = piece.theme === 'light';
        heroEl.classList.toggle('hero--light', isLight);
        if (navEl && !navEl.classList.contains('scrolled')) {
          navEl.classList.toggle('light-nav', isLight);
          navEl.classList.toggle('dark-nav', !isLight);
        }

        gsap.set(imgEl, { scale: 1.12 });
      })
      .to(imgEl, { opacity: 1, scale: 1, duration: 1.6, ease: 'power3.out' })
      .fromTo(titleEl,
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.95, ease: 'power3.out' },
        '<0.2'
      );
  }

  function startAutoCycle() {
    clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      const nextIdx = (activeIdx + 1) % pieces.length;
      goToSlide(nextIdx);
    }, SLIDE_INTERVAL);
  }

  // Optional click override (resets auto timer seamlessly)
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.index, 10);
      goToSlide(idx);
      startAutoCycle();
    });
  });

  // Launch automatic 01 → 02 → 03 cycle right after preloader opens
  setTimeout(startAutoCycle, 3400);
})();

// ════════════════════════════════════
// 7. COLLECTIONS — CURTAIN REVEALS & IMAGE ROLLOVER
// ════════════════════════════════════
(function initCollections() {
  document.querySelectorAll('.col-card').forEach(card => {
    const visual     = card.querySelector('.col-card__visual');
    const primaryImg = card.querySelector('.col-img--primary');
    const hoverImg   = card.querySelector('.col-img--hover');
    const info       = card.querySelector('.col-card__info');

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: card,
        start: 'top 84%',
        once: true
      }
    });

    // Curtain reveal on image wrapper
    tl.fromTo(visual,
      { clipPath: 'inset(14% 0% 0% 0%)', opacity: 0 },
      { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, duration: 1.3, ease: 'power4.out' },
      0
    )
    .fromTo(primaryImg,
      { scale: 1.15 },
      { scale: 1, duration: 1.5, ease: 'power3.out' },
      0
    )
    .from(info.children,
      { y: 22, opacity: 0, stagger: 0.08, duration: 0.9, ease: 'power3.out' },
      0.35
    );

    // Silky GSAP Image Rollover on hover
    card.addEventListener('mouseenter', () => {
      gsap.to(primaryImg, { opacity: 0, scale: 1.06, duration: 0.75, ease: 'power3.out' });
      if (hoverImg) {
        gsap.to(hoverImg, { opacity: 1, scale: 1, duration: 0.85, ease: 'power3.out' });
      }
    });

    card.addEventListener('mousemove', e => {
      const r = card.getBoundingClientRect();
      const dx = ((e.clientX - r.left) / r.width  - 0.5) * -12;
      const dy = ((e.clientY - r.top)  / r.height - 0.5) * -9;
      gsap.to([primaryImg, hoverImg], { x: dx, y: dy, duration: 0.7, ease: 'power2.out' });
    });

    card.addEventListener('mouseleave', () => {
      gsap.to(primaryImg, { opacity: 1, scale: 1, x: 0, y: 0, duration: 0.85, ease: 'power3.out' });
      if (hoverImg) {
        gsap.to(hoverImg, { opacity: 0, scale: 1.09, x: 0, y: 0, duration: 0.75, ease: 'power3.out' });
      }
    });
  });
})();

// ════════════════════════════════════
// 8. HAUTE JOAILLERIE (CURTAIN + COUNTERS)
// ════════════════════════════════════
(function initHighJewellery() {
  const tl = gsap.timeline({
    scrollTrigger: { trigger: '.high-jewellery', start: 'top 72%', once: true }
  });

  tl
    .from('.hj-text .section-eyebrow', { y: 20, opacity: 0, duration: 0.9, ease: 'power3.out' })
    .from('.hj-text .section-title',   { y: 45, opacity: 0, duration: 1.2, ease: 'power4.out' }, '-=0.5')
    .from('.hj-body',                  { y: 30, opacity: 0, duration: 1.0, ease: 'power3.out' }, '-=0.7')
    .from('.hj-stat',                  { y: 24, opacity: 0, stagger: 0.16, duration: 0.9, ease: 'power3.out' }, '-=0.6')
    .from('.hj-text .cta-primary',     { y: 20, opacity: 0, duration: 0.8, ease: 'power3.out' }, '-=0.4')
    .fromTo('.hj-img-frame',
      { clipPath: 'inset(100% 0% 0% 0%)', opacity: 0 },
      { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, duration: 1.5, ease: 'power4.out' },
      0.15
    )
    .fromTo('.hj-img',
      { scale: 1.2 },
      { scale: 1, duration: 1.8, ease: 'power3.out' },
      0.15
    );

  // Subtle inner zoom parallax (all 4 edges stay 100% flush full-bleed)
  gsap.fromTo('.hj-img',
    { scale: 1.12 },
    {
      scale: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: '.high-jewellery',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.5
      }
    }
  );

  // Smooth Number Count-Up (clean suffix without duplicate comma)
  document.querySelectorAll('.hj-num').forEach(el => {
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
          duration: 2.4,
          ease: 'power3.out',
          onUpdate() {
            el.textContent = Math.round(proxy.val).toLocaleString() + suffix;
          }
        });
      }
    });
  });
})();

// ════════════════════════════════════
// 9. PHILOSOPHY — STAGGERED CURTAIN REVEALS
// ════════════════════════════════════
(function initPhilosophy() {
  document.querySelectorAll('.phil-card').forEach((card, idx) => {
    const imgWrap = card.querySelector('.phil-img-wrap');
    const img     = imgWrap ? imgWrap.querySelector('img') : null;

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: '.philosophy-grid',
        start: 'top 80%',
        once: true
      },
      delay: idx * 0.14
    });

    tl.from(card, { y: 48, opacity: 0, duration: 1.1, ease: 'power3.out' }, 0);
    if (imgWrap) {
      tl.fromTo(imgWrap,
        { clipPath: 'inset(20% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.2, ease: 'power4.out' },
        0.1
      );
    }
    if (img) {
      tl.fromTo(img, { scale: 1.18 }, { scale: 1, duration: 1.5, ease: 'power3.out' }, 0.1);
    }
  });
})();

// ════════════════════════════════════
// 10. FEATURED PIECE ("LA MAGNIFIQUE")
// ════════════════════════════════════
(function initFeaturedPiece() {
  gsap.fromTo('.fp-bg-photo',
    { yPercent: -10, scale: 1.12 },
    {
      yPercent: 12,
      scale: 1.02,
      ease: 'none',
      scrollTrigger: {
        trigger: '.featured-piece',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.6
      }
    }
  );

  const tl = gsap.timeline({
    scrollTrigger: { trigger: '.featured-piece', start: 'top 68%', once: true }
  });

  tl
    .from('.fp-label',                { y: 20, opacity: 0, duration: 0.9, ease: 'power3.out' })
    .from('.fp-title',                { y: 60, opacity: 0, duration: 1.4, ease: 'power4.out' }, '-=0.5')
    .from('.fp-body',                 { y: 30, opacity: 0, duration: 1.0, ease: 'power3.out' }, '-=0.7')
    .from('.fp-price',                { y: 20, opacity: 0, duration: 0.8, ease: 'power3.out' }, '-=0.5')
    .from('.fp-content .cta-primary', { y: 20, opacity: 0, duration: 0.8, ease: 'power3.out' }, '-=0.4');
})();

// ════════════════════════════════════
// 11. LOOKBOOK — HORIZONTAL GALLERY DRIFT
// ════════════════════════════════════
(function initLookbook() {
  gsap.from('.lb-item', {
    opacity: 0,
    y: 35,
    duration: 1.2,
    stagger: 0.12,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.lookbook', start: 'top 86%', once: true }
  });

  // Gentle scrubbed horizontal museum glide
  gsap.fromTo('.lookbook-track',
    { xPercent: -3 },
    {
      xPercent: 3,
      ease: 'none',
      scrollTrigger: {
        trigger: '.lookbook',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.8
      }
    }
  );
})();

// ════════════════════════════════════
// 12. PRESS & CONTACT & FOOTER
// ════════════════════════════════════
(function initPressAndContact() {
  gsap.from('.press-item, .press-sep', {
    y: 26,
    opacity: 0,
    duration: 0.9,
    stagger: 0.08,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.press-section', start: 'top 85%', once: true }
  });

  const tl = gsap.timeline({
    scrollTrigger: { trigger: '.contact-section', start: 'top 75%', once: true }
  });

  tl
    .from('.contact-inner .section-eyebrow', { y: 24, opacity: 0, duration: 0.8, ease: 'power3.out' })
    .from('.contact-inner .section-title',   { y: 42, opacity: 0, duration: 1.1, ease: 'power4.out' }, '-=0.4')
    .from('.contact-body',                   { y: 25, opacity: 0, duration: 0.9, ease: 'power3.out' }, '-=0.6')
    .from('.form-field',                     { y: 22, opacity: 0, stagger: 0.09, duration: 0.75, ease: 'power3.out' }, '-=0.5')
    .from('.form-submit',                    { y: 18, opacity: 0, duration: 0.65, ease: 'power3.out' }, '-=0.3');

  const form = document.getElementById('contactForm');
  if (form) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const btn = form.querySelector('.form-submit');
      const orig = btn.textContent;
      btn.textContent = 'Received — We\'ll be in touch';
      gsap.to(btn, { background: 'var(--c-light)', borderColor: 'var(--c-light)', color: 'var(--c-dark)', duration: 0.45 });
      setTimeout(() => {
        btn.textContent = orig;
        gsap.to(btn, { background: 'var(--c-gold)', borderColor: 'var(--c-gold)', color: 'var(--c-dark)', duration: 0.55 });
      }, 4000);
    });
  }

  gsap.from('.footer-brand, .fn-col', {
    y: 32,
    opacity: 0,
    duration: 1.0,
    stagger: 0.12,
    ease: 'power3.out',
    scrollTrigger: { trigger: '.footer', start: 'top 90%', once: true }
  });
})();

// ════════════════════════════════════
// 13. GLOBAL SECTION HEADERS
// ════════════════════════════════════
(function initGlobalHeaders() {
  document.querySelectorAll('.collections-header, .phil-header').forEach(header => {
    const eyebrow = header.querySelector('.section-eyebrow');
    const title   = header.querySelector('.section-title');

    const tl = gsap.timeline({
      scrollTrigger: { trigger: header, start: 'top 85%', once: true }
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
