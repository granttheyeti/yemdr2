(() => {
  "use strict";

  const STORAGE_KEY = "yemdr-settings-v2";
  const MIN_TIMING = 0.4;
  const MAX_TIMING = 3.0;
  const TIMING_STEP = 0.1;

  const BALL_SIZES = {
    small: { preview: 28, session: 44 },
    medium: { preview: 36, session: 60 },
    large: { preview: 46, session: 78 },
    xlarge: { preview: 58, session: 100 }
  };

  // Lamp diameter in CSS pixels, and how many lamp-spacings the bright cluster covers.
  const LIGHT_LOOK = {
    small: { preview: 7, session: 14, spread: 2.2 },
    medium: { preview: 9, session: 18, spread: 3.0 },
    large: { preview: 12, session: 24, spread: 3.8 },
    xlarge: { preview: 16, session: 32, spread: 4.8 }
  };

  const DEFAULT_SETTINGS = {
    theme: "dark",
    stimulus: "ball",
    passDuration: 0.8,
    size: "large",
    motion: "steady"
  };

  const state = {
    settings: loadSettings(),
    mode: "home", // "home" | "session"
    paused: false,
    allowPortrait: false,
    phase: 0, // [0, 2): 0 = left, 1 = right, 2 = left
    lastTimestamp: 0,
    rafId: 0,
    wakeLock: null
  };

  // Elements
  const homeScreen = document.getElementById("home-screen");
  const sessionScreen = document.getElementById("session-screen");
  const previewCard = document.getElementById("preview-card");
  const previewTrack = document.getElementById("preview-track");
  const previewBall = document.getElementById("preview-ball");
  const previewLights = document.getElementById("preview-lights");
  const previewSummary = document.getElementById("preview-summary");

  const sessionTrack = document.getElementById("session-track");
  const sessionBall = document.getElementById("session-ball");
  const sessionLights = document.getElementById("session-lights");
  const rotateOverlay = document.getElementById("rotate-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");
  const themeColorMeta = document.getElementById("theme-color-meta");

  const timingSlider = document.getElementById("timing-slider");
  const timingValue = document.getElementById("timing-value");
  const pauseTimingValue = document.getElementById("pause-timing-value");
  const pauseThemeDot = document.getElementById("pause-theme-dot");
  const pauseStimulusDot = document.getElementById("pause-stimulus-dot");
  const pauseStimulusBall = pauseStimulusDot.querySelector(".mode-preview-ball");
  const pauseStimulusLights = pauseStimulusDot.querySelector(".mode-preview-lights");
  const sizeLabel = document.getElementById("size-label");
  const sizeGroup = document.getElementById("size-group");

  const themeButtons = Array.from(document.querySelectorAll("[data-theme]"));
  const stimulusButtons = Array.from(document.querySelectorAll("[data-stimulus]"));
  const timingChips = Array.from(document.querySelectorAll("[data-timing]"));
  const sizeButtons = Array.from(document.querySelectorAll("[data-size]"));
  const motionButtons = Array.from(document.querySelectorAll("[data-motion]"));

  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const exitBtn = document.getElementById("exit-btn");
  const fasterBtn = document.getElementById("faster-btn");
  const slowerBtn = document.getElementById("slower-btn");
  const toggleThemeBtn = document.getElementById("toggle-theme-btn");
  const toggleStimulusBtn = document.getElementById("toggle-stimulus-btn");
  const rotateBackBtn = document.getElementById("rotate-back-btn");
  const allowPortraitBtn = document.getElementById("allow-portrait-btn");

  function clampTiming(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULT_SETTINGS.passDuration;
    const clamped = Math.min(MAX_TIMING, Math.max(MIN_TIMING, num));
    return Math.round(clamped * 10) / 10;
  }

  function normalizeTheme(value) {
    return value === "light" ? "light" : "dark";
  }

  function normalizeStimulus(value) {
    return value === "lights" ? "lights" : "ball";
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      const legacyLights = parsed.theme === "lights";
      return {
        theme: normalizeTheme(legacyLights ? "dark" : parsed.theme),
        stimulus: normalizeStimulus(legacyLights ? "lights" : parsed.stimulus),
        passDuration: clampTiming(parsed.passDuration),
        size: Object.prototype.hasOwnProperty.call(BALL_SIZES, parsed.size)
          ? parsed.size
          : DEFAULT_SETTINGS.size,
        motion: parsed.motion === "smooth" ? "smooth" : "steady"
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
    } catch {
      // Ignore storage failures (e.g., private browsing quota)
    }
  }

  function formatSeconds(sec) {
    return `${sec.toFixed(1)}s`;
  }

  function isPortraitViewport() {
    return window.innerHeight > window.innerWidth;
  }

  function needsRotation() {
    return state.mode === "session" && !state.allowPortrait && isPortraitViewport();
  }

  function isActivelyMoving() {
    if (state.mode === "home") return true;
    return !state.paused && !needsRotation();
  }

  function applyThemeClasses() {
    const isLight = state.settings.theme === "light";
    const isLights = state.settings.stimulus === "lights";

    previewCard.classList.toggle("theme-dark", !isLight);
    previewCard.classList.toggle("theme-light", isLight);
    sessionScreen.classList.toggle("theme-dark", !isLight);
    sessionScreen.classList.toggle("theme-light", isLight);

    previewBall.classList.toggle("ball--on-dark", !isLight);
    previewBall.classList.toggle("ball--on-light", isLight);
    sessionBall.classList.toggle("ball--on-dark", !isLight);
    sessionBall.classList.toggle("ball--on-light", isLight);

    pauseThemeDot.classList.toggle("mode-preview--dark", !isLight);
    pauseThemeDot.classList.toggle("mode-preview--light", isLight);
    pauseStimulusBall.classList.toggle("is-hidden", isLights);
    pauseStimulusLights.classList.toggle("is-hidden", !isLights);

    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", isLight ? "#ffffff" : "#000000");
    }

    applyStimulusVisibility();
  }

  function applyStimulusVisibility() {
    const isLights = state.settings.stimulus === "lights";
    const hideForRotate = state.mode === "session" && needsRotation();

    previewBall.classList.toggle("is-hidden", isLights);
    previewLights.classList.toggle("is-hidden", !isLights);
    sessionBall.classList.toggle("is-hidden", isLights || hideForRotate);
    sessionLights.classList.toggle("is-hidden", !isLights || hideForRotate);
  }

  function applyBallSize(el, diameterPx) {
    el.style.width = `${diameterPx}px`;
    el.style.height = `${diameterPx}px`;
  }

  function syncUI() {
    const { theme, stimulus, passDuration, size, motion } = state.settings;
    const formatted = formatSeconds(passDuration);
    const lightsMode = stimulus === "lights";
    const themeName = theme === "light" ? "Light" : "Dark";
    const lookName = lightsMode ? "Lights" : "White ball";

    timingSlider.value = passDuration.toFixed(1);
    timingValue.textContent = formatted;
    pauseTimingValue.textContent = formatted;
    previewSummary.textContent = `${themeName} \u00B7 ${lookName} \u00B7 ${formatted} per pass`;
    sizeLabel.textContent = lightsMode ? "Light Size" : "Ball Size";
    sizeGroup.setAttribute("aria-label", lightsMode ? "Light size" : "Ball size");

    themeButtons.forEach((btn) => {
      const selected = btn.dataset.theme === theme;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });

    stimulusButtons.forEach((btn) => {
      const selected = btn.dataset.stimulus === stimulus;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });

    timingChips.forEach((chip) => {
      const chipValue = Number(chip.dataset.timing);
      chip.classList.toggle("is-selected", Math.abs(chipValue - passDuration) < 0.01);
    });

    sizeButtons.forEach((btn) => {
      const selected = btn.dataset.size === size;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });

    motionButtons.forEach((btn) => {
      const selected = btn.dataset.motion === motion;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
    });

    applyThemeClasses();
    applyBallSize(previewBall, BALL_SIZES[size].preview);
    applyBallSize(sessionBall, BALL_SIZES[size].session);
    renderStimulus();
  }

  function updateSessionOverlays() {
    if (state.mode !== "session") {
      rotateOverlay.classList.add("is-hidden");
      pauseOverlay.classList.add("is-hidden");
      sessionScreen.classList.remove("is-running");
      return;
    }

    const showRotate = needsRotation();
    const showPause = !showRotate && state.paused;

    rotateOverlay.classList.toggle("is-hidden", !showRotate);
    pauseOverlay.classList.toggle("is-hidden", !showPause);
    sessionScreen.classList.toggle("is-running", !showRotate && !showPause);
    applyStimulusVisibility();

    if (!showRotate && !showPause) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
  }

  function normalizedPosition(phase, motion) {
    if (motion === "steady") {
      return phase <= 1 ? phase : 2 - phase;
    }
    return (1 - Math.cos(phase * Math.PI)) / 2;
  }

  function lightCountFor(width, dotPx) {
    const minCenterSpacing = dotPx * 1.45;
    const margin = Math.max(dotPx * 2.2, 8);
    const usable = Math.max(minCenterSpacing, width - margin * 2);
    const maxFit = Math.max(2, Math.floor(usable / minCenterSpacing) + 1);

    const preferredSpacing = Math.max(dotPx * 3.4, width < 520 ? 13 : 30);
    const preferred = Math.round((width - dotPx) / preferredSpacing);
    const minCount = Math.min(16, maxFit);
    return Math.max(minCount, Math.min(32, preferred, maxFit));
  }

  // 1 at the traveling peak, falling toward 0 at `spread` lamp-spacings away.
  function peakBrightness(dist, spread) {
    const x = dist / spread;
    if (x >= 1) return 0;
    const brightness = Math.pow(1 - x, 1.4);
    return brightness < 0.045 ? 0 : brightness;
  }

  function drawLightBar(canvas, t, sizeKey, kind, isLight) {
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW < 2 || cssH < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    const look = LIGHT_LOOK[sizeKey];
    const dot = look[kind] * dpr;
    const count = lightCountFor(cssW, look[kind]);
    const margin = Math.max(dot * 2.2, 8 * dpr);
    const span = Math.max(1, w - margin * 2);
    const y = h * 0.5;
    const housing = dot * 0.5;
    const ink = isLight ? "17, 17, 17" : "255, 255, 255";
    const offAlpha = isLight ? 0.16 : 0.14;
    const lamps = [];

    for (let i = 0; i < count; i++) {
      const p = count === 1 ? 0.5 : i / (count - 1);
      const dist = Math.abs(p - t) * (count - 1);
      lamps.push({
        x: margin + p * span,
        b: peakBrightness(dist, look.spread)
      });
    }

    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[i];
      ctx.beginPath();
      ctx.arc(lamp.x, y, housing, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${ink}, ${offAlpha})`;
      ctx.fill();
    }

    if (!isLight) {
      for (let i = 0; i < lamps.length; i++) {
        const lamp = lamps[i];
        if (lamp.b <= 0) continue;
        const glowR = housing * (1.5 + lamp.b * 1.1);
        const glow = ctx.createRadialGradient(lamp.x, y, housing * 0.2, lamp.x, y, glowR);
        glow.addColorStop(0, `rgba(${ink}, ${(0.34 * lamp.b).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${ink}, 0)`);
        ctx.beginPath();
        ctx.fillStyle = glow;
        ctx.arc(lamp.x, y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[i];
      if (lamp.b <= 0) continue;
      const core = housing * (0.94 + lamp.b * 0.16);
      ctx.beginPath();
      ctx.arc(lamp.x, y, core, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${ink}, ${(offAlpha + lamp.b * (1 - offAlpha)).toFixed(3)})`;
      ctx.fill();
    }
  }

  function renderStimulus() {
    const inSession = state.mode === "session";
    const t = normalizedPosition(state.phase, state.settings.motion);

    if (state.settings.stimulus === "lights") {
      drawLightBar(
        inSession ? sessionLights : previewLights,
        t,
        state.settings.size,
        inSession ? "session" : "preview",
        state.settings.theme === "light"
      );
      return;
    }

    const activeTrack = inSession ? sessionTrack : previewTrack;
    const activeBall = inSession ? sessionBall : previewBall;
    const diameter = BALL_SIZES[state.settings.size][inSession ? "session" : "preview"];
    const travel = Math.max(0, activeTrack.clientWidth - diameter);
    activeBall.style.transform = `translate3d(${(t * travel).toFixed(2)}px, -50%, 0)`;
  }

  function tick(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }

    const dt = Math.min(0.1, Math.max(0, (timestamp - state.lastTimestamp) / 1000));
    state.lastTimestamp = timestamp;

    if (isActivelyMoving()) {
      state.phase = (state.phase + dt / state.settings.passDuration) % 2;
      renderStimulus();
    }

    state.rafId = window.requestAnimationFrame(tick);
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator) || state.wakeLock) return;
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      state.wakeLock = sentinel;
      sentinel.addEventListener("release", () => {
        if (state.wakeLock === sentinel) {
          state.wakeLock = null;
        }
      });
    } catch {
      // Wake Lock can be denied on low battery or unsupported contexts
    }
  }

  async function releaseWakeLock() {
    if (!state.wakeLock) return;
    const current = state.wakeLock;
    state.wakeLock = null;
    try {
      await current.release();
    } catch {
      // Ignore release errors
    }
  }

  async function tryEnterFullscreenAndLandscape() {
    const root = document.documentElement;
    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen();
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      }
    } catch {
      // iOS Safari does not support Fullscreen API on documentElement; falls back cleanly
    }

    try {
      if (window.screen && window.screen.orientation && window.screen.orientation.lock) {
        await window.screen.orientation.lock("landscape");
      }
    } catch {
      // Orientation lock is only allowed on some mobile browsers in fullscreen
    }
  }

  async function tryExitFullscreen() {
    try {
      if (window.screen && window.screen.orientation && window.screen.orientation.unlock) {
        window.screen.orientation.unlock();
      }
    } catch {
      // Ignore
    }

    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch {
      // Ignore
    }
  }

  function enterSession() {
    state.mode = "session";
    state.paused = false;
    state.allowPortrait = false;
    state.phase = 0;
    state.lastTimestamp = 0;

    document.body.classList.add("is-session-active");
    homeScreen.classList.add("is-hidden");
    sessionScreen.classList.remove("is-hidden");
    sessionScreen.setAttribute("aria-hidden", "false");

    tryEnterFullscreenAndLandscape();
    updateSessionOverlays();
    renderStimulus();
  }

  function exitSession() {
    state.mode = "home";
    state.paused = false;
    state.allowPortrait = false;
    state.lastTimestamp = 0;

    releaseWakeLock();
    tryExitFullscreen();

    document.body.classList.remove("is-session-active");
    sessionScreen.classList.add("is-hidden");
    sessionScreen.setAttribute("aria-hidden", "true");
    homeScreen.classList.remove("is-hidden");

    updateSessionOverlays();
    renderStimulus();
  }

  function setPaused(paused) {
    if (state.mode !== "session") return;
    state.paused = paused;
    state.lastTimestamp = 0;
    updateSessionOverlays();
  }

  function setTiming(nextSeconds) {
    state.settings.passDuration = clampTiming(nextSeconds);
    saveSettings();
    syncUI();
  }

  function setTheme(theme) {
    state.settings.theme = normalizeTheme(theme);
    saveSettings();
    syncUI();
  }

  function setStimulus(stimulus) {
    state.settings.stimulus = normalizeStimulus(stimulus);
    saveSettings();
    syncUI();
  }

  function setSize(size) {
    if (!Object.prototype.hasOwnProperty.call(BALL_SIZES, size)) return;
    state.settings.size = size;
    saveSettings();
    syncUI();
  }

  function setMotion(motion) {
    state.settings.motion = motion === "smooth" ? "smooth" : "steady";
    saveSettings();
    syncUI();
  }

  // Event Listeners
  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTheme(btn.dataset.theme));
  });

  stimulusButtons.forEach((btn) => {
    btn.addEventListener("click", () => setStimulus(btn.dataset.stimulus));
  });

  timingSlider.addEventListener("input", (event) => {
    setTiming(event.target.value);
  });

  timingChips.forEach((chip) => {
    chip.addEventListener("click", () => setTiming(chip.dataset.timing));
  });

  sizeButtons.forEach((btn) => {
    btn.addEventListener("click", () => setSize(btn.dataset.size));
  });

  motionButtons.forEach((btn) => {
    btn.addEventListener("click", () => setMotion(btn.dataset.motion));
  });

  startBtn.addEventListener("click", enterSession);

  sessionScreen.addEventListener("click", (event) => {
    if (state.mode !== "session") return;
    if (needsRotation()) return;
    if (event.target.closest(".pause-bar")) return;
    setPaused(!state.paused);
  });

  resumeBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setPaused(false);
  });

  exitBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    exitSession();
  });

  fasterBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setTiming(state.settings.passDuration - TIMING_STEP);
  });

  slowerBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setTiming(state.settings.passDuration + TIMING_STEP);
  });

  toggleThemeBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setTheme(state.settings.theme === "dark" ? "light" : "dark");
  });

  toggleStimulusBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setStimulus(state.settings.stimulus === "ball" ? "lights" : "ball");
  });

  rotateBackBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    exitSession();
  });

  allowPortraitBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    state.allowPortrait = true;
    state.lastTimestamp = 0;
    updateSessionOverlays();
    renderStimulus();
  });

  function handleViewportChange() {
    if (state.mode === "session" && !isPortraitViewport()) {
      // Automatically clear portrait override once rotated to landscape
      state.allowPortrait = false;
    }
    updateSessionOverlays();
    renderStimulus();
  }

  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("orientationchange", handleViewportChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", handleViewportChange);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      state.lastTimestamp = 0;
      if (state.mode === "session" && isActivelyMoving()) {
        requestWakeLock();
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if (state.mode !== "session") return;

    if (event.code === "Space") {
      event.preventDefault();
      if (!needsRotation()) {
        setPaused(!state.paused);
      }
    } else if (event.code === "Escape") {
      event.preventDefault();
      exitSession();
    } else if (event.code === "ArrowUp" || event.code === "ArrowRight") {
      event.preventDefault();
      setTiming(state.settings.passDuration - TIMING_STEP);
    } else if (event.code === "ArrowDown" || event.code === "ArrowLeft") {
      event.preventDefault();
      setTiming(state.settings.passDuration + TIMING_STEP);
    }
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Service worker registration is optional
      });
    });
  }

  syncUI();
  state.rafId = window.requestAnimationFrame(tick);
})();
