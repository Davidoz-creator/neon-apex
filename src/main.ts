import "./style.css";
import { GameAudio } from "./audio";
import {
  MAX_SHIELDS,
  createGame,
  createInitialTraffic,
  readBestScore,
  speedKmh,
  stepGame,
  writeBestScore,
  type DriveInput,
  type GameState,
  type TrafficCar,
} from "./logic";
import { GameScene } from "./scene";

type Mode = "menu" | "playing" | "paused" | "gameover";
type Control = "left" | "right" | "throttle" | "brake" | "boost";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const app = el<HTMLDivElement>("app");
const canvas = el<HTMLCanvasElement>("scene");
const menuEl = el<HTMLElement>("menu");
const pauseEl = el<HTMLElement>("pause");
const gameoverEl = el<HTMLElement>("gameover");
const errorEl = el<HTMLElement>("error");
const errorText = el<HTMLElement>("error-text");
const hud = el<HTMLElement>("hud");
const hudBottom = el<HTMLElement>("hud-bottom");

const scoreEl = el<HTMLElement>("hud-score");
const bestEl = el<HTMLElement>("hud-best");
const comboEl = el<HTMLElement>("hud-combo");
const speedEl = el<HTMLElement>("hud-speed");
const distanceEl = el<HTMLElement>("hud-distance");
const nearEl = el<HTMLElement>("hud-near");
const nitroFill = el<HTMLElement>("nitro-fill");
const shieldsEl = el<HTMLElement>("shields");
const menuBestEl = el<HTMLElement>("menu-best");
const muteBtn = el<HTMLButtonElement>("mute-btn");
const pauseBtn = el<HTMLButtonElement>("pause-btn");
const startBtn = el<HTMLButtonElement>("start-btn");
const againBtn = el<HTMLButtonElement>("again-btn");
const menuBtn = el<HTMLButtonElement>("menu-btn");
const resumeBtn = el<HTMLButtonElement>("resume-btn");
const restartPauseBtn = el<HTMLButtonElement>("restart-pause-btn");

const finalScoreEl = el<HTMLElement>("final-score");
const finalDistanceEl = el<HTMLElement>("final-distance");
const finalTopEl = el<HTMLElement>("final-top");
const finalNearEl = el<HTMLElement>("final-near");
const finalBestEl = el<HTMLElement>("final-best");
const newBestEl = el<HTMLElement>("new-best");

const numberFormat = new Intl.NumberFormat("en-US");
const fmt = (value: number) => numberFormat.format(Math.floor(value));

const audio = new GameAudio();
const keys = new Set<Control>();
const touch = { left: false, right: false, boost: false };

let mode: Mode = "menu";
let game: GameState = createGame();
let traffic: TrafficCar[] = [];
let best = loadBest();
let world: GameScene | null = null;
let touchMode = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

const heroState: GameState = { ...createGame(), status: "ready", speed: 0, lateral: 0, steering: 0, boosting: false };

function loadBest(): number {
  try {
    return readBestScore(window.localStorage);
  } catch {
    return 0;
  }
}

function saveBest(score: number): number {
  try {
    return writeBestScore(window.localStorage, score);
  } catch {
    return Math.max(best, Math.floor(score));
  }
}

// Build the shield pips once.
const shieldPips: HTMLElement[] = [];
for (let i = 0; i < MAX_SHIELDS; i++) {
  const pip = document.createElement("span");
  pip.className = "shield-pip";
  shieldsEl.appendChild(pip);
  shieldPips.push(pip);
}

function applyTouchMode(): void {
  document.body.classList.toggle("touch-mode", touchMode);
}

function updateHud(): void {
  scoreEl.textContent = fmt(game.score);
  bestEl.textContent = fmt(best);
  speedEl.textContent = String(speedKmh(game.speed));
  distanceEl.textContent = `${fmt(game.distance)} m`;
  nearEl.textContent = `${game.nearMisses} near ${game.nearMisses === 1 ? "miss" : "misses"}`;
  comboEl.textContent = `x${game.combo}`;
  comboEl.classList.toggle("hot", game.combo > 1);
  nitroFill.style.width = `${Math.max(0, Math.min(100, game.nitro)).toFixed(1)}%`;
  shieldPips.forEach((pip, index) => pip.classList.toggle("on", index < game.shields));
  app.classList.toggle("boosting", mode === "playing" && game.boosting);
}

function setMode(next: Mode): void {
  mode = next;
  menuEl.classList.toggle("hidden", next !== "menu");
  pauseEl.classList.toggle("hidden", next !== "paused");
  gameoverEl.classList.toggle("hidden", next !== "gameover");
  const showHud = next === "playing" || next === "paused";
  hud.classList.toggle("hidden", !showHud);
  hudBottom.classList.toggle("hidden", !showHud);
  if (next !== "playing") app.classList.remove("boosting");
}

function startRun(): void {
  audio.init();
  audio.start();
  game = createGame();
  traffic = createInitialTraffic(game);
  keys.clear();
  resetTouch();
  bestEl.textContent = fmt(best);
  setMode("playing");
  updateHud();
  app.classList.remove("hit-flash");
}

function endRun(): void {
  const previousBest = best;
  best = saveBest(game.score);
  const isNewBest = Math.floor(game.score) > previousBest;
  finalScoreEl.textContent = fmt(game.score);
  finalDistanceEl.textContent = `${fmt(game.distance)} m`;
  finalTopEl.textContent = `${game.topSpeedKmh} km/h`;
  finalNearEl.textContent = String(game.nearMisses);
  finalBestEl.textContent = fmt(best);
  newBestEl.classList.toggle("hidden", !isNewBest);
  menuBestEl.textContent = fmt(best);
  bestEl.textContent = fmt(best);
  audio.gameOver();
  setMode("gameover");
}

function toMenu(): void {
  keys.clear();
  resetTouch();
  game = createGame();
  traffic = [];
  menuBestEl.textContent = fmt(best);
  setMode("menu");
}

function togglePause(): void {
  if (mode === "playing") {
    keys.clear();
    resetTouch();
    setMode("paused");
  } else if (mode === "paused") {
    setMode("playing");
    updateHud();
  }
}

function toggleMute(): void {
  audio.init();
  audio.setMuted(!audio.isMuted());
  muteBtn.classList.toggle("is-off", audio.isMuted());
  muteBtn.setAttribute("aria-pressed", String(audio.isMuted()));
}

function flashHit(): void {
  app.classList.remove("hit-flash");
  void app.offsetWidth;
  app.classList.add("hit-flash");
  window.setTimeout(() => app.classList.remove("hit-flash"), 480);
}

function resetTouch(): void {
  touch.left = false;
  touch.right = false;
  touch.boost = false;
  document.querySelectorAll<HTMLButtonElement>("[data-control]").forEach((button) => button.classList.remove("pressed"));
}

function keyToControl(key: string): Control | null {
  switch (key.toLowerCase()) {
    case "arrowleft":
    case "a":
      return "left";
    case "arrowright":
    case "d":
      return "right";
    case "arrowup":
    case "w":
      return "throttle";
    case "arrowdown":
    case "s":
      return "brake";
    case " ":
      return "boost";
    default:
      return null;
  }
}

function currentInput(): DriveInput {
  return {
    throttle: keys.has("throttle") || touchMode,
    brake: keys.has("brake"),
    left: keys.has("left") || touch.left,
    right: keys.has("right") || touch.right,
    boost: keys.has("boost") || touch.boost,
  };
}

// ---------- Input wiring ----------

window.addEventListener("keydown", (event) => {
  const key = event.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(key)) event.preventDefault();
  if (event.repeat) return;
  const lower = key.toLowerCase();

  if (lower === "m") {
    toggleMute();
    return;
  }
  if (lower === "p" || key === "Escape") {
    if (mode === "playing" || mode === "paused") togglePause();
    return;
  }
  if (mode === "menu" && (key === "Enter" || key === " ")) {
    startRun();
    return;
  }
  if (mode === "gameover" && (key === "Enter" || key === " ")) {
    startRun();
    return;
  }
  if (mode === "playing" || mode === "paused") {
    const control = keyToControl(key);
    if (control) keys.add(control);
  }
});

window.addEventListener("keyup", (event) => {
  const control = keyToControl(event.key);
  if (control) keys.delete(control);
});

window.addEventListener("blur", () => {
  keys.clear();
  resetTouch();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && mode === "playing") togglePause();
});

document.querySelectorAll<HTMLButtonElement>("[data-control]").forEach((button) => {
  const control = button.dataset.control as "left" | "right" | "boost";
  const set = (pressed: boolean) => {
    touch[control] = pressed;
    button.classList.toggle("pressed", pressed);
  };
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (!touchMode) {
      touchMode = true;
      applyTouchMode();
    }
    button.setPointerCapture(event.pointerId);
    set(true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    button.addEventListener(type, () => set(false));
  }
  button.addEventListener("contextmenu", (event) => event.preventDefault());
});

window.addEventListener(
  "touchstart",
  () => {
    if (!touchMode) {
      touchMode = true;
      applyTouchMode();
    }
  },
  { passive: true, once: true },
);

startBtn.addEventListener("click", startRun);
againBtn.addEventListener("click", startRun);
restartPauseBtn.addEventListener("click", startRun);
resumeBtn.addEventListener("click", togglePause);
menuBtn.addEventListener("click", toMenu);
pauseBtn.addEventListener("click", togglePause);
muteBtn.addEventListener("click", toggleMute);

// ---------- Boot ----------

menuBestEl.textContent = fmt(best);
bestEl.textContent = fmt(best);
applyTouchMode();

try {
  world = new GameScene(canvas);
  world.resize(window.innerWidth, window.innerHeight);
} catch (error) {
  console.error(error);
  errorText.textContent = "Neon Apex needs a browser with WebGL enabled. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration on.";
  menuEl.classList.add("hidden");
  errorEl.classList.remove("hidden");
}

window.addEventListener("resize", () => world?.resize(window.innerWidth, window.innerHeight));

let lastFrame = performance.now();
let visualTime = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!world) return;
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  visualTime += dt;

  if (mode === "playing") {
    const input = currentInput();
    const events = stepGame(game, traffic, input, dt);
    if (events.nearMiss) audio.nearMiss();
    if (events.hit) {
      audio.hit();
      world.triggerHit();
      flashHit();
    }
    world.sync(game, traffic, dt, visualTime, { menu: false, braking: input.brake });
    updateHud();
    if (events.wrecked) endRun();
  } else if (mode === "paused") {
    world.sync(game, traffic, 0, visualTime, { menu: false, braking: false });
  } else if (mode === "gameover") {
    world.sync(game, traffic, dt, visualTime, { menu: false, braking: false });
  } else {
    world.sync(heroState, [], dt, visualTime, { menu: true, braking: false });
  }

  audio.setEngine(mode === "menu" ? 0 : speedKmh(game.speed), mode === "playing" && game.boosting, mode === "playing" || mode === "paused");
  world.render();
}

setMode("menu");
requestAnimationFrame(frame);
