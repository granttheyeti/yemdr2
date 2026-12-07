(() => {
  "use strict";

  const STORAGE_KEY = "yemdr-settings-v1";
  const MIN_TIMING = 0.4;
  const MAX_TIMING = 3.0;
  const TIMING_STEP = 0.1;

  const BALL_SIZES = {
    small: { preview: 22, session: 34 },
    medium: { preview: 30, session: 48 },
    large: { preview: 38, session: 64 }
  };

  const DEFAULT_SETTINGS = {
    color: "neon-blue",
    passDuration: 1.0,
    size: "medium",
    motion: "smooth"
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
  const previewTrack = document.getElementById("preview-track");
  const previewBall = document.getElementById("preview-ball");
  const previewSummary = document.getElementById("preview-summary");

  const sessionTrack = document.getElementById("session-track");
  const sessionBall = document.getElementById("session-ball");
  const rotateOverlay = document.getElementById("rotate-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");

  const timingSlider = document.getElementById("timing-slider");
  const timingValue = document.getElementById("timing-value");
  const pauseTimingValue = document.getElementById("pause-timing-value");
  const pauseColorDot = document.getElementById("pause-color-dot");

  const colorButtons = Array.from(document.querySelectorAll("[data-color]"));
  const timingChips = Array.from(document.querySelectorAll("[data-timing]"));
  const sizeButtons = Array.from(document.querySelectorAll("[data-size]"));
  const motionButtons = Array.from(document.querySelectorAll("[data-motion]"));

  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const exitBtn = document.getElementById("exit-btn");
  const fasterBtn = document.getElementById("faster-btn");
  const slowerBtn = document.getElementById("slower-btn");
  const toggleColorBtn = document.getElementById("toggle-color-btn");
  const rotateBackBtn = document.getElementById("rotate-back-btn");
  const allowPortraitBtn = document.getElementById("allow-portrait-btn");

  function clampTiming(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULT_SETTINGS.passDuration;
    const clamped = Math.min(MAX_TIMING, Math.max(MIN_TIMING, num));
    return Math.round(clamped * 10) / 10;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        color: parsed.color === "white" ? "white" : "neon-blue",
        passDuration: clampTiming(parsed.passDuration),
        size: Object.prototype.hasOwnProperty.call(BALL_SIZES, parsed.size)
          ? parsed.size
          : DEFAULT_SETTINGS.size,
        motion: parsed.motion === "steady" ? "steady" : "smooth"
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

  function applyBallStyle(el, diameterPx) {
    el.classList.toggle("ball--white", state.settings.color === "white");
    el.classList.toggle("ball--neon-blue", state.settings.color === "neon-blue");
    el.style.width = `${diameterPx}px`;
    el.style.height = `${diameterPx}px`;
  }

  function syncUI() {
    const { color, passDuration, size, motion } = state.settings;
    const formatted = formatSeconds(passDuration);
    const colorLabel = color === "white" ? "White" : "Neon Blue";

    timingSlider.value = passDuration.toFixed(1);
    timingValue.textContent = formatted;
    pauseTimingValue.textContent = formatted;
    previewSummary.textContent = `${colorLabel} \u00B7 ${formatted} per pass`;

    colorButtons.forEach((btn) => {
      const selected = btn.dataset.color === color;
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

    pauseColorDot.classList.toggle("swatch--white", color === "white");
    pauseColorDot.classList.toggle("swatch--neon-blue", color === "neon-blue");

    applyBallStyle(previewBall, BALL_SIZES[size].preview);
    applyBallStyle(sessionBall, BALL_SIZES[size].session);

    renderBallPosition();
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
    sessionBall.classList.toggle("is-hidden", showRotate);
    sessionScreen.classList.toggle("is-running", !showRotate && !showPause);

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

  function renderBallPosition() {
    const activeTrack = state.mode === "session" ? sessionTrack : previewTrack;
    const activeBall = state.mode === "session" ? sessionBall : previewBall;
    const diameter = BALL_SIZES[state.settings.size][state.mode === "session" ? "session" : "preview"];

    const trackWidth = activeTrack.clientWidth;
    const travel = Math.max(0, trackWidth - diameter);
    const t = normalizedPosition(state.phase, state.settings.motion);
    const x = t * travel;

    activeBall.style.transform = `translate3d(${x.toFixed(2)}px, -50%, 0)`;
  }

  function tick(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }

    const dt = Math.min(0.1, Math.max(0, (timestamp - state.lastTimestamp) / 1000));
    state.lastTimestamp = timestamp;

    if (isActivelyMoving()) {
      state.phase = (state.phase + dt / state.settings.passDuration) % 2;
      renderBallPosition();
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
    renderBallPosition();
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
    renderBallPosition();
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

  function setColor(color) {
    state.settings.color = color === "white" ? "white" : "neon-blue";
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
    state.settings.motion = motion === "steady" ? "steady" : "smooth";
    saveSettings();
    syncUI();
  }

  // Event Listeners
  colorButtons.forEach((btn) => {
    btn.addEventListener("click", () => setColor(btn.dataset.color));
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

  toggleColorBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setColor(state.settings.color === "white" ? "neon-blue" : "white");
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
    renderBallPosition();
  });

  function handleViewportChange() {
    if (state.mode === "session" && !isPortraitViewport()) {
      // Automatically clear portrait override once rotated to landscape
      state.allowPortrait = false;
    }
    updateSessionOverlays();
    renderBallPosition();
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
