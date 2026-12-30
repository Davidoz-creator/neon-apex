import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_COMBO,
  MAX_SHIELDS,
  createGame,
  createInitialTraffic,
  maxSpeedFor,
  readBestScore,
  speedKmh,
  spawnWave,
  stepGame,
  writeBestScore,
  type DriveInput,
  type GameState,
  type TrafficCar,
} from "../src/logic.ts";

const cruise: DriveInput = { throttle: true, brake: false, left: false, right: false, boost: false, handbrake: false };
const idle: DriveInput = { throttle: false, brake: false, left: false, right: false, boost: false, handbrake: false };

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function run(state: GameState, traffic: TrafficCar[], input: DriveInput, seconds: number, rng = seeded(1)) {
  let events = { nearMiss: false, hit: false, wrecked: false, spawned: false };
  const steps = Math.round(seconds / 0.05);
  for (let i = 0; i < steps; i++) {
    events = stepGame(state, traffic, input, 0.05, rng);
    if (events.wrecked) break;
  }
  return events;
}

test("a fresh run starts with sensible defaults", () => {
  const game = createGame();
  assert.equal(game.status, "running");
  assert.equal(game.shields, MAX_SHIELDS);
  assert.equal(game.combo, 1);
  assert.equal(game.speed, 16);
  assert.equal(game.lateral, 2);
  assert.ok(game.nitro > 0 && game.nitro <= 100);
  assert.equal(speedKmh(16), 58);
  assert.ok(maxSpeedFor(1, true) > maxSpeedFor(1, false));
});

test("throttle accelerates, adds score and distance; braking slows the car", () => {
  const game = createGame();
  const traffic: TrafficCar[] = [];
  run(game, traffic, cruise, 2);
  assert.ok(game.speed > 40, `expected speed above 40, got ${game.speed}`);
  assert.ok(game.distance > 60);
  assert.ok(game.score > 30);
  assert.ok(game.topSpeedKmh >= speedKmh(game.speed));

  const before = game.speed;
  run(game, traffic, { ...cruise, brake: true }, 0.5);
  assert.ok(game.speed < before - 10, `braking should slow the car (${before} -> ${game.speed})`);

  // Speed is always bounded by the current top speed and never drops below a rolling minimum.
  const long = createGame();
  run(long, [], { ...cruise, boost: true }, 12);
  assert.ok(long.speed <= maxSpeedFor(long.difficulty, long.boosting) + 0.001);
  const braking = createGame();
  run(braking, [], { ...cruise, brake: true }, 6);
  assert.ok(braking.speed >= 8);
});

test("nitrous drains while boosting, stops at empty, and recharges while off", () => {
  const game = createGame();
  run(game, [], { ...cruise, boost: true }, 1);
  assert.equal(game.boosting, true);
  assert.ok(game.nitro < 32, `nitro should drain quickly, got ${game.nitro}`);
  assert.ok(game.speed > 48, "boost should accelerate harder than normal");

  // Drain to zero: boost switches off and speed falls back toward the normal cap.
  run(game, [], { ...cruise, boost: true }, 3);
  assert.equal(game.boosting, false);
  assert.equal(game.nitro, 0);
  const normalCap = maxSpeedFor(game.difficulty, false);
  assert.ok(game.speed <= normalCap + 0.001, "speed should fall back to the normal cap when nitro is empty");
  run(game, [], cruise, 2);
  assert.ok(game.nitro > 8, "nitro should recharge when not boosting");
  assert.equal(game.boosting, false);
  assert.ok(game.speed <= maxSpeedFor(game.difficulty, false) + 0.001, "cruising must not exceed the normal speed cap");

  // A full tank of nitro never exceeds the declared boost cap.
  const fast = createGame();
  fast.nitro = 100;
  run(fast, [], { ...cruise, boost: true }, 5);
  assert.ok(fast.speed <= maxSpeedFor(fast.difficulty, fast.boosting) + 0.001);
});

test("steering moves across lanes and clamps at the road edges", () => {
  const game = createGame();
  game.lateral = 0;
  run(game, [], { ...cruise, right: true }, 1);
  assert.ok(game.lateral > 5, `expected to move right, got ${game.lateral}`);
  assert.ok(game.lateral <= 8.4 - 1.05);

  run(game, [], { ...cruise, right: true }, 3);
  assert.ok(Math.abs(game.lateral - (8.4 - 1.05)) < 0.001, "right edge should clamp lateral position");

  run(game, [], { ...cruise, left: true }, 5);
  assert.ok(Math.abs(game.lateral + (8.4 - 1.05)) < 0.001, "left edge should clamp lateral position");

  // Steering eases instead of snapping instantly.
  const eased = createGame();
  stepGame(eased, [], { ...cruise, right: true }, 0.05);
  assert.ok(eased.steering > 0 && eased.steering < 0.6, `steering should ease, got ${eased.steering}`);
});

test("a collision costs a shield, slows the car and eventually wrecks it", () => {
  const game = createGame();
  const traffic: TrafficCar[] = [];
  const makeCar = (): TrafficCar => ({
    id: 100 + game.shields,
    x: game.lateral,
    z: 1.2,
    speed: 10,
    color: 0,
    kind: "traffic",
    passed: false,
    collided: false,
  });

  let events = { nearMiss: false, hit: false, wrecked: false, spawned: false };
  for (let hit = 0; hit < MAX_SHIELDS; hit++) {
    game.invulnerable = 0;
    game.speed = 50;
    traffic.length = 0;
    traffic.push(makeCar());
    const speedBefore = game.speed;
    events = stepGame(game, traffic, cruise, 0.05, seeded(3));
    assert.equal(events.hit, true, `collision ${hit + 1} should register`);
    assert.equal(game.shields, MAX_SHIELDS - hit - 1);
    assert.ok(game.speed < speedBefore * 0.5, "collision should cut speed sharply");
    assert.ok(game.invulnerable > 0);
    if (hit < MAX_SHIELDS - 1) {
      assert.equal(events.wrecked, false);
      assert.equal(game.status, "running");
    }
  }
  assert.equal(events.wrecked, true);
  assert.equal(game.status, "gameover");
  assert.equal(game.shields, 0);

  // Once wrecked, the rules stop advancing.
  const frozen = { ...game };
  stepGame(game, traffic, cruise, 0.05);
  assert.equal(game.score, frozen.score);
  assert.equal(game.distance, frozen.distance);
});

test("invulnerability prevents double hits from the same crash", () => {
  const game = createGame();
  game.lateral = 2;
  const traffic: TrafficCar[] = [{ id: 1, x: 2, z: 1.0, speed: 10, color: 0, kind: "traffic", passed: false, collided: false }];
  const first = stepGame(game, traffic, cruise, 0.05);
  assert.equal(first.hit, true);
  assert.equal(game.shields, 2);
  traffic.push({ id: 2, x: 2, z: 1.0, speed: 10, color: 0, kind: "traffic", passed: false, collided: false });
  const second = stepGame(game, traffic, cruise, 0.05);
  assert.equal(second.hit, false);
  assert.equal(game.shields, 2, "no second shield should be lost while invulnerable");
});

test("a close pass is a near miss: combo rises, score and nitro get a bonus", () => {
  const game = createGame();
  game.lateral = 0;
  game.nitro = 40;
  const car: TrafficCar = { id: 1, x: 2.55, z: 0.5, speed: 0, color: 0, kind: "traffic", passed: false, collided: false };
  const traffic = [car];
  let sawNearMiss = false;
  for (let i = 0; i < 12; i++) {
    const events = stepGame(game, traffic, cruise, 0.05, seeded(7));
    assert.equal(events.hit, false, "2.55m to the side should not collide");
    if (events.nearMiss) sawNearMiss = true;
  }
  assert.equal(sawNearMiss, true);
  assert.equal(game.nearMisses, 1);
  assert.equal(game.combo, 2);
  assert.ok(game.comboTimer > 0);
  assert.ok(game.nitro > 40, "near miss should add nitrous");

  // A wide pass gives nothing.
  const wide = createGame();
  wide.lateral = 0;
  const wideTraffic: TrafficCar[] = [{ id: 1, x: 6, z: 0.5, speed: 0, color: 0, kind: "traffic", passed: false, collided: false }];
  for (let i = 0; i < 12; i++) stepGame(wide, wideTraffic, cruise, 0.05, seeded(7));
  assert.equal(wide.nearMisses, 0);
  assert.equal(wide.combo, 1);

  // Combo expires after its timer and returns to x1.
  run(game, [], idle, 3, seeded(7));
  assert.equal(game.combo, 1);
  assert.equal(game.comboTimer, 0);
});

test("combo is capped at the maximum", () => {
  const game = createGame();
  game.lateral = 0;
  const traffic: TrafficCar[] = [];
  for (let i = 0; i < 8; i++) {
    traffic.push({ id: i + 1, x: 2.55, z: 0.4, speed: 0, color: 0, kind: "traffic", passed: false, collided: false });
    for (let step = 0; step < 10; step++) stepGame(game, traffic, cruise, 0.05, seeded(11));
  }
  assert.equal(game.combo, MAX_COMBO);
  assert.ok(game.nearMisses >= MAX_COMBO);
  assert.ok(game.nitro <= 100);
});

test("spawn waves add one or two cars in free lanes and never more than half the road", () => {
  const game = createGame();
  const traffic: TrafficCar[] = [];
  const rng = seeded(42);
  let waves = 0;
  for (let i = 0; i < 30; i++) {
    const before = traffic.length;
    if (spawnWave(game, traffic, rng)) waves++;
    const added = traffic.slice(before);
    assert.ok(added.length >= 1 && added.length <= 2, `wave added ${added.length} cars`);
    assert.equal(new Set(added.map((c) => c.x)).size, added.length, "lanes in a wave must be distinct");
    for (const car of added) {
      assert.ok([-6, -2, 2, 6].includes(car.x));
      assert.ok(car.z >= 235 && car.z <= 310);
      assert.ok(car.speed > 0);
    }
    // Clear for the next iteration so full-lane blocking is not counted.
    traffic.length = 0;
  }
  assert.equal(waves, 30);

  // A lane already occupied near the spawn point is skipped.
  const blocked: TrafficCar[] = [{ id: 99, x: -6, z: 250, speed: 15, color: 0, kind: "traffic", passed: false, collided: false }];
  const rng2 = seeded(5);
  for (let i = 0; i < 50; i++) {
    const snapshotLength = blocked.length;
    spawnWave(game, blocked, rng2);
    const added = blocked.slice(snapshotLength);
    assert.ok(!added.some((c) => c.x === -6), "blocked lane must not receive a second car");
    blocked.length = 1;
  }
});

test("initial traffic fills the road ahead without duplicate ids", () => {
  const game = createGame();
  const traffic = createInitialTraffic(game, seeded(9));
  assert.equal(traffic.length, 4);
  assert.equal(new Set(traffic.map((c) => c.id)).size, 4);
  assert.equal(new Set(traffic.map((c) => c.x)).size, 4);
  assert.equal(game.nextCarId, 5);
  assert.ok(traffic.every((c) => c.z > 80 && c.z < 240));
  assert.ok(traffic.some((c) => c.kind === "rival"));
});

test("best score persistence only ever moves upward and ignores junk", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
  assert.equal(readBestScore(storage), 0);
  assert.equal(writeBestScore(storage, 120.9), 120);
  assert.equal(writeBestScore(storage, 80), 120);
  assert.equal(readBestScore(storage), 120);
  data.set("neon-apex-best", "not-a-number");
  assert.equal(readBestScore(storage), 0);
  data.set("neon-apex-best", "-50");
  assert.equal(readBestScore(storage), 0);
  assert.equal(readBestScore(null), 0);
});

test("handbrake + steering at speed builds slip, slides sideways and banks a clean drift", () => {
  const game = createGame();
  game.lateral = 0;
  game.speed = 55;
  const drift: DriveInput = { ...cruise, right: true, handbrake: true };

  // 0.7 seconds of handbrake + right steering.
  for (let i = 0; i < 14; i++) stepGame(game, [], drift, 0.05, seeded(21));
  assert.ok(game.slipAngle > 0.35, `slip angle should build, got ${game.slipAngle}`);
  assert.ok(game.slipAngle <= 0.58 + 0.001, "slip must stay within the maximum");
  assert.ok(game.driftPoints > 50, `drifting should earn points, got ${game.driftPoints}`);
  assert.ok(game.driftTime > 0.4, `drift time should be tracked, got ${game.driftTime}`);
  assert.equal(game.driftTotal, 0, "nothing is banked until the car straightens up");
  assert.ok(game.lateral > 4, `the car should slide across the road, got lateral ${game.lateral}`);

  // The same steering without the handbrake does not drift, stays faster and carries less drift.
  const normal = createGame();
  normal.lateral = 0;
  normal.speed = 55;
  for (let i = 0; i < 14; i++) stepGame(normal, [], { ...cruise, right: true }, 0.05, seeded(21));
  assert.equal(normal.slipAngle, 0);
  assert.equal(normal.driftPoints, 0);
  assert.equal(normal.driftTime, 0);
  assert.ok(normal.speed > game.speed, "handbrake should scrub speed");

  // Release the handbrake and straighten out: the pot is banked into score, total and best.
  const potBefore = game.driftPoints;
  const scoreBefore = game.score;
  let banked = 0;
  for (let i = 0; i < 40 && banked === 0; i++) {
    const events = stepGame(game, [], cruise, 0.05, seeded(21));
    banked = events.driftBanked;
  }
  assert.ok(banked > 0, "a clean straight-line exit should bank the drift pot");
  assert.ok(Math.abs(banked - Math.floor(potBefore + (game.driftPoints === 0 ? 0 : 0))) <= 60, "banked points should be close to the accumulated pot");
  assert.equal(game.driftPoints, 0);
  assert.equal(game.driftTotal, banked);
  assert.equal(game.bestDrift, banked);
  assert.equal(game.driftsBanked, 1);
  assert.ok(Math.abs(game.slipAngle) < 0.06, "slip should be nearly gone when the bank lands");
  assert.ok(game.score > scoreBefore + banked - 1, "banked points must be added to the score");
});

test("drifting requires speed and steering input; handbrake alone or at low speed does nothing", () => {
  const slow = createGame();
  slow.lateral = 0;
  slow.speed = 14;
  for (let i = 0; i < 10; i++) stepGame(slow, [], { ...cruise, right: true, handbrake: true }, 0.05, seeded(2));
  assert.equal(slow.slipAngle, 0, "low speed should not trigger a drift");
  assert.equal(slow.driftPoints, 0);
  assert.equal(slow.driftTime, 0);

  const straight = createGame();
  straight.lateral = 0;
  straight.speed = 50;
  for (let i = 0; i < 10; i++) stepGame(straight, [], { ...cruise, handbrake: true }, 0.05, seeded(2));
  assert.equal(straight.slipAngle, 0, "handbrake without steering should stay straight");
  assert.equal(straight.driftPoints, 0);
  assert.equal(straight.driftTime, 0);
  assert.ok(straight.speed < 60, "handbrake still scrubs speed");
});

test("crashing mid-drift loses the unbanked pot and does not set a best drift", () => {
  const game = createGame();
  game.lateral = 0;
  game.speed = 55;
  const drift: DriveInput = { ...cruise, right: true, handbrake: true };
  for (let i = 0; i < 10; i++) stepGame(game, [], drift, 0.05, seeded(8));
  assert.ok(game.driftPoints > 20, "test setup should have a live drift pot");
  assert.equal(game.driftTotal, 0);
  assert.equal(game.bestDrift, 0);

  game.invulnerable = 0;
  const crashCar: TrafficCar = { id: 77, x: game.lateral, z: 1.0, speed: 10, color: 0, kind: "traffic", passed: false, collided: false };
  const crash = stepGame(game, [crashCar], drift, 0.05, seeded(8));
  assert.equal(crash.hit, true);
  assert.ok(crash.driftLost > 0, "the unbanked pot should be reported as lost");
  assert.equal(game.driftPoints, 0, "crash wipes the unbanked pot");
  assert.equal(game.driftTotal, 0);
  assert.equal(game.bestDrift, 0);
  assert.equal(game.driftsBanked, 0);

  // Straightening out after the crash must not bank anything.
  let lateBank = 0;
  for (let i = 0; i < 40; i++) {
    const events = stepGame(game, [], cruise, 0.05, seeded(8));
    lateBank += events.driftBanked;
  }
  assert.equal(lateBank, 0);
  assert.equal(game.driftTotal, 0);
  assert.equal(game.bestDrift, 0);
});
