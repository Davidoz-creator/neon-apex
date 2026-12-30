import "./style.css";
import { GameAudio } from "./audio";
import {
  MAX_SHIELDS,
  MAX_SLIP_ANGLE,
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
import {
  NITRO_TIERS,
  PAINTS,
  buyNitroUpgrade,
  buyOrEquipPaint,
  claimMission,
  commitRun,
  ensureDailyRollover,
  formatDateKey,
  loadProfile,
  missionViews,
  nitroTierFor,
  paintById,
  readyMissionCount,
  saveProfile,
  type MissionDef,
  type Profile,
  type RunMetrics,
  type StorageLike,
} from "./progression";
import { GameScene } from "./scene";

type Mode = "menu" | "playing" | "paused" | "gameover";
type Control = "left" | "right" | "throttle" | "brake" | "boost" | "handbrake";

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
const gameoverMissionsEl = el<HTMLElement>("gameover-missions");
const finalDriftEl = el<HTMLElement>("final-drift");
const driftPopEl = el<HTMLElement>("drift-pop");

const garageEl = el<HTMLElement>("garage");
const garageBtn = el<HTMLButtonElement>("garage-btn");
const garageGameoverBtn = el<HTMLButtonElement>("garage-gameover-btn");
const garageCloseBtn = el<HTMLButtonElement>("garage-close");
const garageCreditsEl = el<HTMLElement>("garage-credits");
const garageMessageEl = el<HTMLElement>("garage-message");
const menuCreditsEl = el<HTMLElement>("menu-credits");
const missionsDateEl = el<HTMLElement>("missions-date");
const missionsListEl = el<HTMLElement>("missions-list");
const paintListEl = el<HTMLElement>("paint-list");
const nitroCardEl = el<HTMLElement>("nitro-card");
const nitroLevelLabelEl = el<HTMLElement>("nitro-level-label");

const numberFormat = new Intl.NumberFormat("en-US");
const fmt = (value: number) => numberFormat.format(Math.floor(value));
const hex = (value: number) => `#${value.toString(16).padStart(6, "0")}`;

const audio = new GameAudio();
const keys = new Set<Control>();
const touch = { left: false, right: false, boost: false, handbrake: false };

let mode: Mode = "menu";
let game: GameState = createGame();
let traffic: TrafficCar[] = [];
let best = loadBest();
let world: GameScene | null = null;
let touchMode = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
let garageOpen = false;
let garageReturn: "menu" | "gameover" = "menu";
let garageMessage = "";
let garageMessageWarn = false;
let boostSeconds = 0;
let driftPopTimer: number | undefined;

function browserStorage(): StorageLike | null {
  try {
    const storage = window.localStorage;
    storage.getItem("__neon_apex_probe__");
    return storage;
  } catch {
    return null;
  }
}

const storage = browserStorage();
let profile: Profile = loadProfile(storage, formatDateKey());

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

function setGarageMessage(message: string, warn = false): void {
  garageMessage = message;
  garageMessageWarn = warn;
  garageMessageEl.textContent = message;
  garageMessageEl.classList.toggle("warn", warn);
}

function refreshProfileForToday(): void {
  const next = ensureDailyRollover(profile, formatDateKey());
  if (next !== profile) {
    profile = next;
    saveProfile(storage, profile);
  }
}

function applyEquippedPaint(): void {
  const paint = paintById(profile.paintId) ?? PAINTS[0];
  world?.setPlayerPaint(paint.color, paint.glow);
}

function syncMenuMeta(): void {
  const ready = readyMissionCount(profile, formatDateKey());
  menuCreditsEl.textContent = ready > 0 ? `${fmt(profile.credits)} CR · ${ready} ready` : `${fmt(profile.credits)} CR`;
  menuBestEl.textContent = fmt(best);
}

function missionAmount(mission: MissionDef, value: number): string {
  const v = Math.max(0, value);
  if (mission.unit === "x") return `x${Math.floor(v)}`;
  if (mission.unit === "s") return `${Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1)}s`;
  return fmt(v);
}

function missionUnit(mission: MissionDef, value: number): string {
  if (mission.unit === "x" || mission.unit === "s") return missionAmount(mission, value);
  return `${fmt(Math.max(0, value))} ${mission.unit}`;
}

function renderGarage(): void {
  const today = formatDateKey();
  garageCreditsEl.textContent = fmt(profile.credits);
  missionsDateEl.textContent = today;
  garageMessageEl.textContent = garageMessage;
  garageMessageEl.classList.toggle("warn", garageMessageWarn);

  // Daily missions
  missionsListEl.innerHTML = "";
  for (const view of missionViews(profile, today)) {
    const mission = view.mission;
    const card = document.createElement("article");
    card.className = `mission${view.claimed ? " claimed" : view.complete ? " ready" : ""}`;

    const top = document.createElement("div");
    top.className = "mission-top";
    const info = document.createElement("div");
    const title = document.createElement("h4");
    title.textContent = mission.title;
    const description = document.createElement("p");
    description.textContent = mission.description;
    info.append(title, description);
    const reward = document.createElement("span");
    reward.className = "mission-reward";
    reward.textContent = `+${fmt(mission.reward)} CR`;
    top.append(info, reward);

    const row = document.createElement("div");
    row.className = "mission-bar-row";
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("i");
    fill.style.width = `${Math.min(100, (view.value / mission.goal) * 100).toFixed(1)}%`;
    bar.append(fill);
    const progress = document.createElement("span");
    progress.className = "mission-progress";
    progress.textContent = `${missionAmount(mission, view.displayValue)} / ${missionUnit(mission, mission.goal)}`;
    const button = document.createElement("button");
    button.type = "button";
    if (view.claimed) {
      button.className = "mission-btn done";
      button.disabled = true;
      button.textContent = "Claimed";
    } else if (view.complete) {
      button.className = "mission-btn claim";
      button.dataset.claim = mission.id;
      button.textContent = `Claim +${fmt(mission.reward)}`;
    } else {
      button.className = "mission-btn locked";
      button.disabled = true;
      button.textContent = "In progress";
    }
    row.append(bar, progress, button);
    card.append(top, row);
    missionsListEl.append(card);
  }

  // Paint
  paintListEl.innerHTML = "";
  for (const paint of PAINTS) {
    const owned = profile.ownedPaints.includes(paint.id);
    const equipped = profile.paintId === paint.id;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.paint = paint.id;
    button.title = paint.blurb;
    button.className = `paint${equipped ? " equipped" : ""}`;
    const swatch = document.createElement("span");
    swatch.className = "paint-swatch";
    swatch.style.setProperty("--paint", hex(paint.color));
    swatch.style.setProperty("--glow", hex(paint.glow));
    const info = document.createElement("span");
    info.className = "paint-info";
    const name = document.createElement("span");
    name.className = "paint-name";
    name.textContent = paint.name;
    const meta = document.createElement("span");
    meta.className = "paint-meta";
    meta.textContent = equipped ? "Equipped" : owned ? "Owned · equip" : `${fmt(paint.price)} CR · buy`;
    info.append(name, meta);
    button.append(swatch, info);
    paintListEl.append(button);
  }

  // Nitrous upgrade
  const tier = nitroTierFor(profile.nitroLevel);
  const next = NITRO_TIERS[profile.nitroLevel + 1];
  nitroLevelLabelEl.textContent = `Tier ${tier.level + 1} · ${tier.name}`;
  nitroCardEl.innerHTML = "";

  const current = document.createElement("div");
  current.className = "nitro-current";
  const currentName = document.createElement("strong");
  currentName.textContent = tier.name;
  const currentTier = document.createElement("span");
  currentTier.textContent = `Level ${tier.level + 1} / ${NITRO_TIERS.length}`;
  current.append(currentName, currentTier);

  const stats = document.createElement("div");
  stats.className = "nitro-stats";
  const entries: [string, string][] = [
    ["Capacity", String(tier.capacity)],
    ["Burn", `${tier.drain}/s`],
    ["Recharge", `+${tier.regen}/s`],
  ];
  for (const [label, value] of entries) {
    const cell = document.createElement("div");
    const labelEl = document.createElement("span");
    labelEl.textContent = label;
    const valueEl = document.createElement("strong");
    valueEl.textContent = value;
    cell.append(labelEl, valueEl);
    stats.append(cell);
  }

  const nextRow = document.createElement("div");
  nextRow.className = "nitro-next";
  const nextText = document.createElement("p");
  if (next) {
    nextText.textContent = `Next: ${next.name} — +${next.capacity - tier.capacity} capacity, +${(next.regen - tier.regen).toFixed(1)}/s recharge, burn ${next.drain}/s.`;
    const buy = document.createElement("button");
    buy.type = "button";
    buy.dataset.nitro = "buy";
    buy.className = `nitro-buy${profile.credits < next.price ? " cant" : ""}`;
    buy.textContent = `Upgrade · ${fmt(next.price)} CR`;
    nextRow.append(nextText, buy);
  } else {
    nextText.textContent = "Top-tier system installed. Nothing left to upgrade.";
    const maxed = document.createElement("button");
    maxed.type = "button";
    maxed.disabled = true;
    maxed.className = "nitro-buy maxed";
    maxed.textContent = "Maxed";
    nextRow.append(nextText, maxed);
  }
  nitroCardEl.append(current, stats, nextRow);
  garageMessageEl.textContent = garageMessage;
  garageMessageEl.classList.toggle("warn", garageMessageWarn);
}

function openGarage(from: "menu" | "gameover"): void {
  refreshProfileForToday();
  garageReturn = from;
  garageOpen = true;
  setGarageMessage("");
  if (from === "menu") menuEl.classList.add("hidden");
  else gameoverEl.classList.add("hidden");
  garageEl.classList.remove("hidden");
  applyEquippedPaint();
  renderGarage();
}

function closeGarage(): void {
  if (!garageOpen) return;
  garageOpen = false;
  garageEl.classList.add("hidden");
  if (garageReturn === "gameover") gameoverEl.classList.remove("hidden");
  else menuEl.classList.remove("hidden");
  syncMenuMeta();
}

function updateHud(): void {
  scoreEl.textContent = fmt(game.score);
  bestEl.textContent = fmt(best);
  speedEl.textContent = String(speedKmh(game.speed));
  distanceEl.textContent = `${fmt(game.distance)} m`;
  nearEl.textContent = `${game.nearMisses} near ${game.nearMisses === 1 ? "miss" : "misses"}`;
  comboEl.textContent = `x${game.combo}`;
  comboEl.classList.toggle("hot", game.combo > 1);
  nitroFill.style.width = `${Math.max(0, Math.min(100, (game.nitro / game.nitroMax) * 100)).toFixed(1)}%`;
  shieldPips.forEach((pip, index) => pip.classList.toggle("on", index < game.shields));
  app.classList.toggle("boosting", mode === "playing" && game.boosting);
  app.classList.toggle("drifting", mode === "playing" && Math.abs(game.slipAngle) > 0.14 && game.speed > 26);

  if (mode === "playing" && game.driftPoints >= 1) {
    driftPopEl.textContent = `DRIFT +${fmt(game.driftPoints)}`;
    driftPopEl.classList.remove("banked", "lost");
    driftPopEl.classList.add("show");
  } else if (!driftPopEl.classList.contains("banked") && !driftPopEl.classList.contains("lost")) {
    driftPopEl.classList.remove("show");
  }
}

function showDriftResult(text: string, kind: "banked" | "lost"): void {
  driftPopEl.textContent = text;
  driftPopEl.classList.remove("banked", "lost");
  driftPopEl.classList.add("show", kind);
  if (driftPopTimer !== undefined) window.clearTimeout(driftPopTimer);
  driftPopTimer = window.setTimeout(() => {
    driftPopTimer = undefined;
    if (mode !== "playing" || game.driftPoints < 1) driftPopEl.classList.remove("show", "banked", "lost");
  }, 1200);
}

function setMode(next: Mode): void {
  mode = next;
  menuEl.classList.toggle("hidden", next !== "menu");
  pauseEl.classList.toggle("hidden", next !== "paused");
  gameoverEl.classList.toggle("hidden", next !== "gameover");
  const showHud = next === "playing" || next === "paused";
  hud.classList.toggle("hidden", !showHud);
  hudBottom.classList.toggle("hidden", !showHud);
  if (next !== "playing") app.classList.remove("boosting", "drifting");
}

function startRun(): void {
  refreshProfileForToday();
  audio.init();
  audio.start();
  game = createGame(profile.nitroLevel);
  boostSeconds = 0;
  traffic = createInitialTraffic(game);
  keys.clear();
  resetTouch();
  applyEquippedPaint();
  syncMenuMeta();
  driftPopEl.classList.remove("show", "banked", "lost");
  driftPopEl.textContent = "";
  if (driftPopTimer !== undefined) {
    window.clearTimeout(driftPopTimer);
    driftPopTimer = undefined;
  }
  setMode("playing");
  updateHud();
  app.classList.remove("hit-flash");
}

function endRun(): void {
  const previousBest = best;
  best = saveBest(game.score);
  const today = formatDateKey();
  const run: RunMetrics = {
    distance: game.distance,
    nearMisses: game.nearMisses,
    boostSeconds,
    carsPassed: game.carsPassed,
    driftSeconds: game.driftTime,
    bestDrift: game.bestDrift,
    score: Math.floor(game.score),
    topSpeedKmh: game.topSpeedKmh,
    maxCombo: game.maxCombo,
  };
  profile = commitRun(profile, run, today);
  saveProfile(storage, profile);
  const ready = readyMissionCount(profile, today);
  gameoverMissionsEl.textContent =
    ready > 0
      ? `${ready} daily mission${ready === 1 ? "" : "s"} ready to claim in the Garage.`
      : "Daily missions are waiting in the Garage.";
  const isNewBest = Math.floor(game.score) > previousBest;
  finalScoreEl.textContent = fmt(game.score);
  finalDistanceEl.textContent = `${fmt(game.distance)} m`;
  finalTopEl.textContent = `${game.topSpeedKmh} km/h`;
  finalNearEl.textContent = String(game.nearMisses);
  finalDriftEl.textContent = fmt(game.bestDrift);
  finalBestEl.textContent = fmt(best);
  newBestEl.classList.toggle("hidden", !isNewBest);
  bestEl.textContent = fmt(best);
  syncMenuMeta();
  audio.gameOver();
  setMode("gameover");
}

function toMenu(): void {
  keys.clear();
  resetTouch();
  refreshProfileForToday();
  game = createGame(profile.nitroLevel);
  traffic = [];
  applyEquippedPaint();
  syncMenuMeta();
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
  touch.handbrake = false;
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
    case "shift":
      return "handbrake";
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
    handbrake: keys.has("handbrake") || touch.handbrake,
  };
}

// ---------- Input wiring ----------

window.addEventListener("keydown", (event) => {
  const key = event.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(key)) event.preventDefault();
  if (event.repeat) return;
  const lower = key.toLowerCase();

  if (garageOpen) {
    if (key === "Escape") closeGarage();
    return;
  }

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
  const control = button.dataset.control as "left" | "right" | "boost" | "handbrake";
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
garageBtn.addEventListener("click", () => openGarage("menu"));
garageGameoverBtn.addEventListener("click", () => openGarage("gameover"));
garageCloseBtn.addEventListener("click", closeGarage);

missionsListEl.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-claim]");
  if (!button) return;
  const before = profile.credits;
  const result = claimMission(profile, button.dataset.claim ?? "", formatDateKey());
  if (!result.ok) {
    setGarageMessage(result.reason ?? "Mission is not ready yet.", true);
    return;
  }
  profile = result.profile;
  saveProfile(storage, profile);
  setGarageMessage(`Mission complete — +${fmt(profile.credits - before)} CR added.`);
  syncMenuMeta();
  renderGarage();
});

paintListEl.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-paint]");
  if (!button) return;
  const id = button.dataset.paint ?? "";
  const paint = paintById(id);
  if (!paint) return;
  const alreadyOwned = profile.ownedPaints.includes(id);
  const result = buyOrEquipPaint(profile, id, formatDateKey());
  if (!result.ok) {
    setGarageMessage(result.reason ?? "Could not buy that paint.", true);
    return;
  }
  profile = result.profile;
  saveProfile(storage, profile);
  applyEquippedPaint();
  setGarageMessage(alreadyOwned ? `${paint.name} equipped.` : `${paint.name} bought and equipped for ${fmt(paint.price)} CR.`);
  syncMenuMeta();
  renderGarage();
});

nitroCardEl.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-nitro]");
  if (!button) return;
  const result = buyNitroUpgrade(profile, formatDateKey());
  if (!result.ok) {
    setGarageMessage(result.reason ?? "Could not upgrade nitrous.", true);
    return;
  }
  profile = result.profile;
  saveProfile(storage, profile);
  setGarageMessage(`${nitroTierFor(profile.nitroLevel).name} installed — it applies from your next run.`);
  syncMenuMeta();
  renderGarage();
});

// ---------- Boot ----------

refreshProfileForToday();
syncMenuMeta();
bestEl.textContent = fmt(best);
applyTouchMode();

try {
  world = new GameScene(canvas);
  world.resize(window.innerWidth, window.innerHeight);
  applyEquippedPaint();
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
    if (game.boosting && game.status === "running") boostSeconds += dt;
    if (events.nearMiss) audio.nearMiss();
    if (events.driftBanked > 0) {
      audio.driftBank();
      showDriftResult(`BANKED +${fmt(events.driftBanked)}`, "banked");
    }
    if (events.driftLost > 0) showDriftResult(`DRIFT LOST -${fmt(events.driftLost)}`, "lost");
    if (events.hit) {
      audio.hit();
      world.triggerHit();
      flashHit();
    }
    world.sync(game, traffic, dt, visualTime, { menu: false, braking: input.brake, handbrake: input.handbrake });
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
  const slipIntensity = mode === "playing" && game.speed > 26 ? Math.min(1, Math.abs(game.slipAngle) / MAX_SLIP_ANGLE) : 0;
  audio.setDrift(slipIntensity);
  world.render();
}

setMode("menu");
requestAnimationFrame(frame);
