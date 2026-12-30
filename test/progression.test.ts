import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_NITRO_LEVEL,
  MISSIONS,
  NITRO_TIERS,
  PAINTS,
  PROFILE_STORAGE_KEY,
  buyNitroUpgrade,
  buyOrEquipPaint,
  claimMission,
  commitRun,
  dailyMissions,
  defaultProfile,
  ensureDailyRollover,
  formatDateKey,
  loadProfile,
  missionValue,
  missionViews,
  nitroTierFor,
  normalizeProfile,
  paintById,
  readyMissionCount,
  saveProfile,
  type DailyProgress,
  type MissionDef,
  type Profile,
  type RunMetrics,
  type StorageLike,
} from "../src/progression.ts";
import { CAR_HALF_LENGTH, createGame, stepGame, type DriveInput, type TrafficCar } from "../src/logic.ts";

const DAY = "2026-12-30";
const NEXT_DAY = "2026-12-31";
const cruise: DriveInput = { throttle: true, brake: false, left: false, right: false, boost: false, handbrake: false };

function mission(id: string): MissionDef {
  const found = MISSIONS.find((m) => m.id === id);
  assert.ok(found, `mission ${id} should exist`);
  return found;
}

function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

function profileWith(overrides: Partial<Profile> = {}): Profile {
  return { ...defaultProfile(DAY), ...overrides };
}

function withProgress(patch: Partial<DailyProgress>): DailyProgress {
  return {
    nearMisses: 0,
    distance: 0,
    boostSeconds: 0,
    carsPassed: 0,
    driftSeconds: 0,
    bestScore: 0,
    bestDistance: 0,
    bestTopSpeed: 0,
    bestCombo: 0,
    bestNearMisses: 0,
    bestBoostSeconds: 0,
    bestDrift: 0,
    ...patch,
  };
}

const run = (overrides: Partial<RunMetrics> = {}): RunMetrics => ({
  distance: 0,
  nearMisses: 0,
  boostSeconds: 0,
  carsPassed: 0,
  driftSeconds: 0,
  bestDrift: 0,
  score: 0,
  topSpeedKmh: 0,
  maxCombo: 1,
  ...overrides,
});

test("catalogue data is well-formed and the default profile starts with the free paint", () => {
  assert.equal(PAINTS[0].id, "crimson");
  assert.equal(PAINTS[0].price, 0);
  assert.equal(new Set(PAINTS.map((p) => p.id)).size, PAINTS.length);
  for (const paint of PAINTS) {
    assert.ok(paint.price >= 0 && paint.color >= 0 && paint.glow >= 0);
    assert.ok(paint.blurb.length > 0);
    assert.equal(paintById(paint.id)?.name, paint.name);
  }
  assert.equal(NITRO_TIERS.length, MAX_NITRO_LEVEL + 1);
  for (let i = 1; i < NITRO_TIERS.length; i++) {
    assert.equal(NITRO_TIERS[i].level, i);
    assert.ok(NITRO_TIERS[i].capacity > NITRO_TIERS[i - 1].capacity);
    assert.ok(NITRO_TIERS[i].price > NITRO_TIERS[i - 1].price);
  }
  assert.equal(nitroTierFor(0).capacity, 100);
  assert.equal(nitroTierFor(99).capacity, NITRO_TIERS[MAX_NITRO_LEVEL].capacity);
  assert.equal(nitroTierFor(-5).level, 0);

  const profile = defaultProfile(DAY);
  assert.equal(profile.credits, 0);
  assert.deepEqual(profile.ownedPaints, ["crimson"]);
  assert.equal(profile.paintId, "crimson");
  assert.equal(profile.nitroLevel, 0);
  assert.equal(profile.daily.date, DAY);
  assert.deepEqual(profile.daily.claimed, []);
  assert.equal(profile.daily.progress.nearMisses, 0);
});

test("daily missions are deterministic per day, unique and mix daily with best-run goals", () => {
  const seen = new Set<string>();
  for (const day of [DAY, NEXT_DAY, "2027-01-01", "2027-02-14", "2027-07-04"]) {
    const a = dailyMissions(day);
    const b = dailyMissions(day);
    assert.deepEqual(a.map((m) => m.id), b.map((m) => m.id), "same date must pick the same missions");
    assert.equal(a.length, 3);
    assert.equal(new Set(a.map((m) => m.id)).size, 3);
    assert.ok(a.some((m) => m.scope === "daily"));
    assert.ok(a.some((m) => m.scope === "best"));
    for (const m of a) {
      assert.ok(m.goal > 0 && m.reward > 0 && m.title.length > 0 && m.description.length > 0);
      seen.add(m.id);
    }
  }
  assert.ok(seen.size >= 4, "different days should not always pick the same three missions");
  assert.notDeepEqual(
    dailyMissions(DAY).map((m) => m.id),
    dailyMissions(NEXT_DAY).map((m) => m.id),
  );
});

test("daily rollover resets missions and progress but keeps credits and purchases", () => {
  const profile: Profile = {
    credits: 320,
    ownedPaints: ["crimson", "solar"],
    paintId: "solar",
    nitroLevel: 1,
    daily: { date: DAY, progress: withProgress({ nearMisses: 4, distance: 900, bestScore: 800 }), claimed: ["shave"] },
  };
  assert.equal(ensureDailyRollover(profile, DAY), profile, "same day must not clone or reset");

  const next = ensureDailyRollover(profile, NEXT_DAY);
  assert.equal(next.daily.date, NEXT_DAY);
  assert.deepEqual(next.daily.claimed, []);
  assert.deepEqual(next.daily.progress, withProgress({}));
  assert.equal(next.credits, 320);
  assert.deepEqual(next.ownedPaints, ["crimson", "solar"]);
  assert.equal(next.paintId, "solar");
  assert.equal(next.nitroLevel, 1);
  // Original object was not mutated.
  assert.equal(profile.daily.date, DAY);
  assert.equal(profile.daily.progress.nearMisses, 4);
});

test("mission progress combines stored daily totals with a live run and uses maxima for bests", () => {
  const profile = profileWith({
    daily: { date: DAY, progress: withProgress({ nearMisses: 3, distance: 1000, bestScore: 500, bestCombo: 2 }), claimed: [] },
  });
  assert.equal(missionValue(mission("shave"), profile), 3);
  assert.equal(missionValue(mission("shave"), profile, run({ nearMisses: 2 })), 5);
  assert.equal(missionValue(mission("commuter"), profile, run({ distance: 400 })), 1400);
  assert.equal(missionValue(mission("high"), profile), 500);
  assert.equal(missionValue(mission("high"), profile, run({ score: 1300 })), 1300);
  assert.equal(missionValue(mission("high"), profile, run({ score: 100 })), 500, "a bad run must not lower a best");

  // Drift missions: daily drift seconds accumulate, bestDrift is a single-drift maximum.
  const drifting = profileWith({ daily: { date: DAY, progress: withProgress({ driftSeconds: 2, bestDrift: 300 }), claimed: [] } });
  assert.equal(missionValue(mission("sideways"), drifting), 2);
  assert.equal(missionValue(mission("sideways"), drifting, run({ driftSeconds: 2.5 })), 4.5);
  assert.equal(missionValue(mission("driftking"), drifting), 300);
  assert.equal(missionValue(mission("driftking"), drifting, run({ bestDrift: 450 })), 450);
  assert.equal(missionValue(mission("driftking"), drifting, run({ bestDrift: 120 })), 300);

  const views = missionViews(profile, DAY, run({ nearMisses: 2 }));
  assert.equal(views.length, 3);
  for (const view of views) {
    assert.ok(view.value >= 0);
    assert.equal(view.goal, view.mission.goal);
    assert.equal(view.complete, view.value >= view.goal);
    assert.equal(view.claimed, false);
  }
  assert.equal(readyMissionCount(profile, DAY), 0);
  const readyProfile = profileWith({ daily: { date: DAY, progress: withProgress({ nearMisses: 9, distance: 5000, bestScore: 5000, bestCombo: 5, bestDistance: 5000, bestTopSpeed: 300, bestNearMisses: 9, bestBoostSeconds: 9, boostSeconds: 99, carsPassed: 99, driftSeconds: 99, bestDrift: 9999 }), claimed: [] } });
  assert.equal(readyMissionCount(readyProfile, DAY), 3);
});

test("claimMission pays once, only when complete, and never for unknown missions", () => {
  const fresh = defaultProfile(DAY);
  const incomplete = claimMission(fresh, dailyMissions(DAY)[0].id, DAY);
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.profile.credits, 0);
  assert.equal(incomplete.profile.daily.claimed.length, 0);

  const rich = profileWith({
    daily: {
      date: DAY,
      progress: withProgress({ nearMisses: 99, distance: 99999, boostSeconds: 99, carsPassed: 99, driftSeconds: 99, bestScore: 9999, bestDistance: 9999, bestTopSpeed: 399, bestCombo: 5, bestNearMisses: 99, bestBoostSeconds: 99, bestDrift: 9999 }),
      claimed: [],
    },
  });
  const target = dailyMissions(DAY)[0];
  const first = claimMission(rich, target.id, DAY);
  assert.equal(first.ok, true);
  assert.equal(first.profile.credits, target.reward);
  assert.deepEqual(first.profile.daily.claimed, [target.id]);
  assert.equal(readyMissionCount(first.profile, DAY), 2);

  const second = claimMission(first.profile, target.id, DAY);
  assert.equal(second.ok, false);
  assert.equal(second.reason, "Already claimed");
  assert.equal(second.profile.credits, target.reward);
  assert.equal(second.profile.daily.claimed.length, 1);

  const unknown = claimMission(rich, "does-not-exist", DAY);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.profile.credits, 0);
});

test("claiming a mission from yesterday rolls over first and cannot be claimed again today", () => {
  const old = profileWith({
    daily: {
      date: DAY,
      progress: withProgress({ nearMisses: 99, distance: 99999, boostSeconds: 99, carsPassed: 99, driftSeconds: 99, bestScore: 9999, bestDistance: 9999, bestTopSpeed: 399, bestCombo: 5, bestNearMisses: 99, bestBoostSeconds: 99, bestDrift: 9999 }),
      claimed: [],
    },
  });
  const target = dailyMissions(DAY)[0];
  const result = claimMission(old, target.id, NEXT_DAY);
  assert.equal(result.ok, false, "yesterday's progress is gone after midnight");
  assert.equal(result.profile.daily.date, NEXT_DAY);
  assert.equal(result.profile.credits, 0);
});

test("commitRun adds daily totals and keeps the best value for each single-run metric", () => {
  let profile = defaultProfile(DAY);
  profile = commitRun(profile, run({ distance: 400, nearMisses: 2, boostSeconds: 1.5, carsPassed: 5, driftSeconds: 1.2, bestDrift: 220, score: 600, topSpeedKmh: 160, maxCombo: 3 }), DAY);
  assert.deepEqual(profile.daily.progress, {
    nearMisses: 2,
    distance: 400,
    boostSeconds: 1.5,
    carsPassed: 5,
    driftSeconds: 1.2,
    bestScore: 600,
    bestDistance: 400,
    bestTopSpeed: 160,
    bestCombo: 3,
    bestNearMisses: 2,
    bestBoostSeconds: 1.5,
    bestDrift: 220,
  });

  // Second run: weaker in most bests, stronger in near misses/boost but shorter distance.
  profile = commitRun(profile, run({ distance: 300, nearMisses: 4, boostSeconds: 3.5, carsPassed: 3, driftSeconds: 0.8, bestDrift: 320, score: 500, topSpeedKmh: 210, maxCombo: 2 }), DAY);
  assert.equal(profile.daily.progress.distance, 700, "daily distance accumulates");
  assert.equal(profile.daily.progress.nearMisses, 6);
  assert.equal(profile.daily.progress.boostSeconds, 5);
  assert.equal(profile.daily.progress.carsPassed, 8);
  assert.equal(profile.daily.progress.driftSeconds, 2, "drift seconds accumulate across runs");
  assert.equal(profile.daily.progress.bestScore, 600, "single-run bests never decrease");
  assert.equal(profile.daily.progress.bestDistance, 400);
  assert.equal(profile.daily.progress.bestTopSpeed, 210);
  assert.equal(profile.daily.progress.bestCombo, 3);
  assert.equal(profile.daily.progress.bestNearMisses, 4);
  assert.equal(profile.daily.progress.bestBoostSeconds, 3.5);
  assert.equal(profile.daily.progress.bestDrift, 320);

  // A run committed on a new day starts fresh totals.
  const next = commitRun(profile, run({ distance: 100, nearMisses: 1 }), NEXT_DAY);
  assert.equal(next.daily.date, NEXT_DAY);
  assert.equal(next.daily.progress.distance, 100);
  assert.equal(next.daily.progress.bestScore, 0);
  assert.ok(next.daily.progress.bestScore < profile.daily.progress.bestScore);
});

test("paint purchases check credits, deduct the price once, and equipping an owned paint is free", () => {
  const solar = paintById("solar")!;
  const violet = paintById("violet")!;
  const broke = profileWith({ credits: 10 });
  const denied = buyOrEquipPaint(broke, solar.id, DAY);
  assert.equal(denied.ok, false);
  assert.equal(denied.profile.credits, 10);
  assert.deepEqual(denied.profile.ownedPaints, ["crimson"]);
  assert.equal(denied.profile.paintId, "crimson");

  const buyer = profileWith({ credits: 200 });
  const bought = buyOrEquipPaint(buyer, solar.id, DAY);
  assert.equal(bought.ok, true);
  assert.equal(bought.profile.credits, 200 - solar.price);
  assert.deepEqual(bought.profile.ownedPaints, ["crimson", solar.id]);
  assert.equal(bought.profile.paintId, solar.id);

  // Equipping an owned paint costs nothing.
  const swapped = buyOrEquipPaint(bought.profile, "crimson", DAY);
  assert.equal(swapped.ok, true);
  assert.equal(swapped.profile.credits, bought.profile.credits);
  assert.equal(swapped.profile.paintId, "crimson");

  // Can't afford violet at 50 credits.
  const tooPoor = buyOrEquipPaint(swapped.profile, violet.id, DAY);
  assert.equal(tooPoor.ok, false);
  assert.equal(tooPoor.profile.credits, 50);
  assert.ok(!tooPoor.profile.ownedPaints.includes(violet.id));

  // Unknown paint is rejected without touching the profile.
  const unknown = buyOrEquipPaint(buyer, "invisible", DAY);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.profile, buyer);
});

test("nitrous upgrades are sequential, deduct credits and stop at the top tier", () => {
  const rich = profileWith({ credits: 800 });
  const first = buyNitroUpgrade(rich, DAY);
  assert.equal(first.ok, true);
  assert.equal(first.profile.nitroLevel, 1);
  assert.equal(first.profile.credits, 800 - NITRO_TIERS[1].price);

  const second = buyNitroUpgrade(first.profile, DAY);
  assert.equal(second.ok, true);
  assert.equal(second.profile.nitroLevel, 2);
  assert.equal(second.profile.credits, 800 - NITRO_TIERS[1].price - NITRO_TIERS[2].price);

  const third = buyNitroUpgrade(second.profile, DAY);
  assert.equal(third.ok, false);
  assert.equal(third.reason, "Already at the top tier");
  assert.equal(third.profile.nitroLevel, MAX_NITRO_LEVEL);
  assert.equal(third.profile.credits, second.profile.credits);

  const poor = buyNitroUpgrade(profileWith({ credits: 100 }), DAY);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, "Not enough credits");
  assert.equal(poor.profile.nitroLevel, 0);
  assert.equal(poor.profile.credits, 100);
});

test("storage loading sanitises corrupt or legacy data and round-trips a valid profile", () => {
  assert.deepEqual(loadProfile(null, DAY), defaultProfile(DAY));
  assert.deepEqual(loadProfile(fakeStorage({ [PROFILE_STORAGE_KEY]: "{not json" }), DAY), defaultProfile(DAY));

  const sanitized = normalizeProfile(
    {
      credits: "oops",
      ownedPaints: ["solar", "bogus", "solar"],
      paintId: "gold",
      nitroLevel: 99,
      daily: {
        date: DAY,
        progress: { nearMisses: 3, distance: -5, boostSeconds: "x", bestScore: 700, bestCombo: null },
        claimed: ["shave", "shave", "bogus"],
      },
    },
    DAY,
  );
  assert.equal(sanitized.credits, 0);
  assert.deepEqual(sanitized.ownedPaints, ["crimson", "solar"]);
  assert.equal(sanitized.paintId, "crimson", "an unowned equipped paint falls back to the default");
  assert.equal(sanitized.nitroLevel, MAX_NITRO_LEVEL);
  assert.equal(sanitized.daily.progress.nearMisses, 3);
  assert.equal(sanitized.daily.progress.distance, 0);
  assert.equal(sanitized.daily.progress.boostSeconds, 0);
  assert.equal(sanitized.daily.progress.bestScore, 700);
  assert.equal(sanitized.daily.progress.bestCombo, 0);
  assert.deepEqual(sanitized.daily.claimed, ["shave"]);

  // A stored daily block from another day is discarded.
  const nextDay = normalizeProfile(sanitized, NEXT_DAY);
  assert.equal(nextDay.daily.date, NEXT_DAY);
  assert.deepEqual(nextDay.daily.claimed, []);
  assert.equal(nextDay.daily.progress.bestScore, 0);
  assert.deepEqual(nextDay.ownedPaints, ["crimson", "solar"]);

  const storage = fakeStorage();
  const profile = profileWith({ credits: 275, ownedPaints: ["crimson", "mint"], paintId: "mint", nitroLevel: 1 });
  saveProfile(storage, profile);
  assert.deepEqual(loadProfile(storage, DAY), profile);
});

test("formatDateKey uses the local calendar day", () => {
  assert.equal(formatDateKey(new Date(2026, 11, 30, 23, 59, 59)), "2026-12-30");
  assert.equal(formatDateKey(new Date(2026, 0, 1, 0, 0, 0)), "2026-01-01");
  assert.equal(formatDateKey(new Date(2027, 0, 1, 0, 0, 0)), "2027-01-01");
});

test("nitrous upgrades change tank capacity, drain and recharge in the game rules", () => {
  const stock = createGame();
  assert.equal(stock.nitroMax, 100);
  assert.equal(stock.nitro, 55);
  assert.equal(stock.nitroDrain, 27);
  assert.equal(stock.nitroRegen, 5.5);

  const tier1 = createGame(1);
  assert.equal(tier1.nitroMax, 115);
  assert.equal(tier1.nitro, 63.25);
  assert.equal(tier1.nitroDrain, 27);
  assert.equal(tier1.nitroRegen, 7);

  const tier2 = createGame(2);
  assert.equal(tier2.nitro, 71.5);
  assert.equal(tier2.nitroMax, 130);
  assert.equal(tier2.nitroDrain, 24);
  assert.equal(tier2.nitroRegen, 8.5);

  // Clamp out-of-range levels.
  assert.equal(createGame(99).nitroMax, 130);
  assert.equal(createGame(-3).nitroMax, 100);

  // After one second of boost, tier 2 burns 24 while stock burns 27.
  const boostedStock = createGame();
  const boostedTier2 = createGame(2);
  const boost: DriveInput = { ...cruise, boost: true };
  for (let i = 0; i < 20; i++) {
    stepGame(boostedStock, [], boost, 0.05);
    stepGame(boostedTier2, [], boost, 0.05);
  }
  assert.ok(Math.abs(boostedStock.nitro - (55 - 27)) < 0.01, `stock nitro after 1s: ${boostedStock.nitro}`);
  assert.ok(Math.abs(boostedTier2.nitro - (130 * 0.55 - 24)) < 0.01, `tier 2 nitro after 1s: ${boostedTier2.nitro}`);
  assert.ok(boostedTier2.nitro > boostedStock.nitro);

  // A near miss tops up to the upgraded capacity, never above it.
  const fullish = createGame(2);
  fullish.nitro = 128;
  fullish.lateral = 0;
  fullish.speed = 60;
  const nearCar: TrafficCar = { id: 1, x: 2.55, z: -1.9, speed: 0, color: 0, kind: "traffic", passed: false, collided: false };
  stepGame(fullish, [nearCar], cruise, 0.05);
  assert.equal(fullish.nitro, 130);
});

test("carsPassed counts every overtake, near misses raise maxCombo, and crashes do not erase the run's best combo", () => {
  const game = createGame();
  game.lateral = 0;
  game.speed = 60;
  const cars: TrafficCar[] = [
    { id: 1, x: 2.55, z: -1.86, speed: 0, color: 0, kind: "traffic", passed: false, collided: false },
    { id: 2, x: 6, z: -1.86, speed: 0, color: 0, kind: "traffic", passed: false, collided: false },
  ];
  const events = stepGame(game, cars, cruise, 0.05);
  assert.equal(events.nearMiss, true);
  assert.equal(events.hit, false);
  assert.equal(game.carsPassed, 2, "both cars were passed");
  assert.equal(game.nearMisses, 1, "only the close car counts as a near miss");
  assert.equal(game.maxCombo, 2);
  assert.equal(game.combo, 2);
  assert.ok(cars.every((car) => car.passed));
  assert.ok(cars[0].z < -CAR_HALF_LENGTH);

  // Let the combo expire: current combo resets, peak combo stays.
  const emptyDrive: DriveInput = { throttle: false, brake: false, left: false, right: false, boost: false, handbrake: false };
  for (let i = 0; i < 70; i++) stepGame(game, [], emptyDrive, 0.05);
  assert.equal(game.combo, 1);
  assert.equal(game.maxCombo, 2);
  assert.equal(game.carsPassed, 2);

  // Crash: current combo resets but the run's max combo remains in the record.
  game.invulnerable = 0;
  game.lateral = 2;
  const crashCar: TrafficCar = { id: 3, x: 2, z: 1.0, speed: 10, color: 0, kind: "traffic", passed: false, collided: false };
  const crash = stepGame(game, [crashCar], cruise, 0.05);
  assert.equal(crash.hit, true);
  assert.equal(game.combo, 1);
  assert.equal(game.maxCombo, 2);
});
