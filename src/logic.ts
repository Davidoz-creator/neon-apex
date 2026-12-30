// Pure game rules for Neon Apex. No DOM or Three.js imports here, so the rules are fast to unit test.

import { nitroTierFor } from "./progression";

export const ROAD_HALF_WIDTH = 8.4;
export const LANES = [-6, -2, 2, 6] as const;
export const CAR_HALF_WIDTH = 1.05;
export const CAR_HALF_LENGTH = 2.2;
export const MAX_SHIELDS = 3;
export const MAX_COMBO = 5;
export const MAX_SLIP_ANGLE = 0.58;
export const DRIFT_START_SPEED = 28;
export const DRIFT_MIN_SPEED = 26;
export const DRIFT_SCORE_RATE = 9;

export interface GameState {
  status: "ready" | "running" | "gameover";
  elapsed: number;
  distance: number;
  speed: number;
  lateral: number;
  steering: number;
  slipAngle: number;
  driftPoints: number;
  driftTotal: number;
  driftTime: number;
  driftsBanked: number;
  bestDrift: number;
  nitro: number;
  nitroMax: number;
  nitroDrain: number;
  nitroRegen: number;
  boosting: boolean;
  shields: number;
  score: number;
  combo: number;
  comboTimer: number;
  invulnerable: number;
  difficulty: number;
  spawnTimer: number;
  nearMisses: number;
  carsPassed: number;
  maxCombo: number;
  topSpeedKmh: number;
  nextCarId: number;
}

export interface TrafficCar {
  id: number;
  x: number;
  z: number; // metres ahead of the player
  speed: number; // m/s in the same direction
  color: number;
  kind: "traffic" | "rival";
  passed: boolean;
  collided: boolean;
}

export interface DriveInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  handbrake: boolean;
}

export interface StepEvents {
  nearMiss: boolean;
  hit: boolean;
  wrecked: boolean;
  spawned: boolean;
  driftBanked: number;
  driftLost: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function createGame(nitroLevel = 0): GameState {
  const nitro = nitroTierFor(nitroLevel);
  return {
    status: "running",
    elapsed: 0,
    distance: 0,
    speed: 16,
    lateral: 2,
    steering: 0,
    slipAngle: 0,
    driftPoints: 0,
    driftTotal: 0,
    driftTime: 0,
    driftsBanked: 0,
    bestDrift: 0,
    nitro: Math.round(nitro.capacity * 0.55 * 100) / 100,
    nitroMax: nitro.capacity,
    nitroDrain: nitro.drain,
    nitroRegen: nitro.regen,
    boosting: false,
    shields: MAX_SHIELDS,
    score: 0,
    combo: 1,
    comboTimer: 0,
    invulnerable: 0,
    difficulty: 0,
    spawnTimer: 0.6,
    nearMisses: 0,
    carsPassed: 0,
    maxCombo: 1,
    topSpeedKmh: 58,
    nextCarId: 1,
  };
}

export function speedKmh(speed: number): number {
  return Math.round(speed * 3.6);
}

export function maxSpeedFor(difficulty: number, boosting: boolean): number {
  const base = 72 + difficulty * 8;
  return boosting ? base + 20 : base;
}

/** Four cars spread down the road give the player something to weave through straight away. */
export function createInitialTraffic(state: GameState, rng: () => number = Math.random): TrafficCar[] {
  const layout: Array<{ x: number; z: number; speed: number; kind: "traffic" | "rival" }> = [
    { x: -2, z: 96, speed: 18, kind: "traffic" },
    { x: 6, z: 132, speed: 20, kind: "traffic" },
    { x: -6, z: 172, speed: 31, kind: "rival" },
    { x: 2, z: 214, speed: 23, kind: "traffic" },
  ];
  return layout.map((item, i) => ({
    id: state.nextCarId++,
    x: item.x,
    z: item.z + rng() * 12,
    speed: item.speed + rng() * 4,
    color: i % 6,
    kind: item.kind,
    passed: false,
    collided: false,
  }));
}

export function spawnWave(state: GameState, traffic: TrafficCar[], rng: () => number = Math.random): boolean {
  // One or two cars per wave, never blocking more than half of the four lanes.
  const count = rng() < 0.35 + state.difficulty * 0.3 ? 2 : 1;
  const lanes = [...LANES];
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  let spawned = false;
  for (let i = 0; i < count; i++) {
    const x = lanes[i];
    // Do not drop a car on top of an existing car in the same lane.
    const blocked = traffic.some((car) => Math.abs(car.x - x) < 1.5 && car.z > 190 && car.z < 360);
    if (blocked) continue;
    const rival = rng() < 0.16 + state.difficulty * 0.12;
    traffic.push({
      id: state.nextCarId++,
      x,
      z: 235 + rng() * 75,
      speed: (rival ? 30 : 17) + rng() * (10 + state.difficulty * 8),
      color: Math.floor(rng() * 6),
      kind: rival ? "rival" : "traffic",
      passed: false,
      collided: false,
    });
    spawned = true;
  }
  return spawned;
}

export function stepGame(
  state: GameState,
  traffic: TrafficCar[],
  input: DriveInput,
  rawDt: number,
  rng: () => number = Math.random,
): StepEvents {
  const events: StepEvents = { nearMiss: false, hit: false, wrecked: false, spawned: false, driftBanked: 0, driftLost: 0 };
  if (state.status !== "running") return events;
  const dt = clamp(rawDt, 0, 0.05);
  if (dt === 0) return events;

  state.elapsed += dt;
  state.difficulty = clamp(state.elapsed / 150, 0, 1);
  state.invulnerable = Math.max(0, state.invulnerable - dt);

  // Steering eases towards the input so lane changes feel weighty rather than twitchy.
  const steerTarget = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  state.steering = lerp(state.steering, steerTarget, 1 - Math.exp(-dt * 9));
  const grip = 0.72 + 0.28 * clamp(state.speed / 80, 0, 1);

  // Drift: handbrake + steering above the minimum speed swings the tail out. The slip angle builds
  // while held and decays after release; while sliding it adds lateral travel and earns drift points.
  const initiating = input.handbrake && state.speed >= DRIFT_START_SPEED && Math.abs(steerTarget) > 0.2;
  if (initiating) {
    state.slipAngle = lerp(state.slipAngle, state.steering * MAX_SLIP_ANGLE, 1 - Math.exp(-dt * 6));
  } else {
    state.slipAngle = lerp(state.slipAngle, 0, 1 - Math.exp(-dt * 5));
    if (Math.abs(state.slipAngle) < 0.002) state.slipAngle = 0;
  }
  const sliding = Math.abs(state.slipAngle) > 0.14 && state.speed >= DRIFT_MIN_SPEED;
  const slideBoost = sliding ? state.slipAngle * 8.5 : 0;
  state.lateral += (state.steering * 15.5 * grip + slideBoost) * dt;
  state.lateral = clamp(state.lateral, -ROAD_HALF_WIDTH + 1.05, ROAD_HALF_WIDTH - 1.05);

  // Nitrous: only usable while there is charge; otherwise it trickles back.
  state.boosting = input.boost && state.nitro > 0 && !input.brake;
  if (state.boosting) {
    state.nitro = Math.max(0, state.nitro - state.nitroDrain * dt);
  } else if (!input.boost) {
    // Recharge only once the boost input is released, otherwise an empty tank would stutter on/off.
    state.nitro = Math.min(state.nitroMax, state.nitro + state.nitroRegen * dt);
  }

  const topSpeed = maxSpeedFor(state.difficulty, state.boosting);
  if (input.brake) {
    state.speed = Math.max(8, state.speed - 42 * dt);
  } else if (input.throttle || state.boosting) {
    const accel = state.boosting ? 34 : 17;
    state.speed = Math.min(topSpeed, state.speed + accel * dt);
  } else {
    // Engine braking when coasting, but never below a slow rolling speed.
    state.speed = Math.max(12, state.speed - 5 * dt);
  }
  if (state.speed > topSpeed) state.speed = Math.max(topSpeed, state.speed - 18 * dt);
  if (input.handbrake) state.speed = Math.max(8, state.speed - 7.5 * dt);

  state.distance += state.speed * dt;
  state.topSpeedKmh = Math.max(state.topSpeedKmh, speedKmh(state.speed));

  // Drift score is held as an unbanked pot while the tyres are sliding.
  // Crash before banking and the pot is lost; straighten up cleanly and it is paid into the score.
  if (sliding) {
    state.driftPoints += state.speed * Math.abs(state.slipAngle) * DRIFT_SCORE_RATE * dt;
    state.driftTime += dt;
  }

  // Combo multiplier decays back to x1 if no near miss refreshes it.
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.comboTimer = 0;
      state.combo = 1;
    }
  }
  state.score += state.speed * dt * 0.45 * state.combo;

  // Traffic moves in the same direction; closing speed is the difference.
  for (const car of traffic) {
    car.z -= (state.speed - car.speed) * dt;
  }

  // Near misses fire as a car passes just behind the player's shoulder.
  for (const car of traffic) {
    if (!car.passed && !car.collided && car.z < -CAR_HALF_LENGTH) {
      car.passed = true;
      state.carsPassed += 1;
      if (Math.abs(car.x - state.lateral) < 3.15) {
        events.nearMiss = true;
        state.nearMisses += 1;
        state.combo = Math.min(MAX_COMBO, state.combo + 1);
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        state.comboTimer = 2.6;
        state.score += 90 * state.combo;
        state.nitro = Math.min(state.nitroMax, state.nitro + 7);
      }
    }
  }

  // Collision check against the player's box.
  if (state.invulnerable <= 0) {
    for (const car of traffic) {
      if (car.collided) continue;
      const dx = Math.abs(car.x - state.lateral);
      const dz = Math.abs(car.z);
      if (dx < CAR_HALF_WIDTH * 2 && dz < CAR_HALF_LENGTH * 2) {
        car.collided = true;
        events.hit = true;
        state.shields -= 1;
        state.combo = 1;
        state.comboTimer = 0;
        state.invulnerable = 1.25;
        state.speed = Math.max(10, state.speed * 0.34);
        state.score = Math.floor(state.score * 0.72);
        if (state.driftPoints > 0) {
          events.driftLost = Math.floor(state.driftPoints);
          state.driftPoints = 0;
        }
        state.slipAngle *= 0.25;
        if (state.shields <= 0) {
          state.shields = 0;
          state.status = "gameover";
          events.wrecked = true;
        }
        break;
      }
    }
  }

  // A clean exit pays out the drift pot once the car has straightened up.
  if (!input.handbrake && state.driftPoints > 0 && Math.abs(state.slipAngle) < 0.06) {
    const banked = Math.floor(state.driftPoints);
    state.driftPoints = 0;
    if (banked > 0) {
      state.score += banked;
      state.driftTotal += banked;
      state.driftsBanked += 1;
      state.bestDrift = Math.max(state.bestDrift, banked);
      events.driftBanked = banked;
    }
  }

  // Recycle cars that are well behind the camera and spawn new waves.
  for (let i = traffic.length - 1; i >= 0; i--) {
    if (traffic[i].z < -26) traffic.splice(i, 1);
  }
  if (state.status === "running") {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      events.spawned = spawnWave(state, traffic, rng);
      state.spawnTimer = Math.max(0.42, 1.15 - state.difficulty * 0.5) + rng() * 0.35;
    }
  }
  // Keep traffic sorted so the renderer can update cheaply and deterministically.
  traffic.sort((a, b) => a.id - b.id);
  return events;
}

/** Best score persistence helper shared by the browser UI and tests. */
export function readBestScore(storage: Pick<Storage, "getItem"> | null): number {
  if (!storage) return 0;
  const raw = Number(storage.getItem("neon-apex-best") ?? "0");
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

export function writeBestScore(storage: Pick<Storage, "getItem" | "setItem"> | null, score: number): number {
  const best = Math.max(readBestScore(storage), Math.floor(score));
  storage?.setItem("neon-apex-best", String(best));
  return best;
}
