// Pure progression rules: daily missions, credits, car paints and nitrous upgrades.
// No DOM or Three.js imports, so everything here is deterministic and unit-testable.

export interface Paint {
  id: string;
  name: string;
  color: number;
  glow: number;
  price: number;
  blurb: string;
}

export const PAINTS: readonly Paint[] = [
  { id: "crimson", name: "Crimson Pulse", color: 0xff2f68, glow: 0x3ee8ff, price: 0, blurb: "The factory hot pink. Loud, fast, unmistakable." },
  { id: "solar", name: "Solar Flare", color: 0xffb020, glow: 0xff7a1a, price: 150, blurb: "Burnt orange with a furnace underglow." },
  { id: "mint", name: "Mint Condition", color: 0x22d3a8, glow: 0x7df9ff, price: 180, blurb: "Cool teal that cuts through the neon." },
  { id: "violet", name: "Ultraviolet", color: 0x8b5cf6, glow: 0xff4fd8, price: 220, blurb: "Deep purple with a magenta halo." },
  { id: "chrome", name: "Night Chrome", color: 0xcbd5e1, glow: 0x7df9ff, price: 300, blurb: "Liquid silver for the late-shift crowd." },
  { id: "gold", name: "Street King", color: 0xffc94d, glow: 0xff8a00, price: 450, blurb: "All gold everything. Earn it." },
];

export interface NitroTier {
  level: number;
  name: string;
  capacity: number;
  drain: number;
  regen: number;
  price: number;
  blurb: string;
}

export const NITRO_TIERS: readonly NitroTier[] = [
  { level: 0, name: "Stock injectors", capacity: 100, drain: 27, regen: 5.5, price: 0, blurb: "Factory tank and lines." },
  { level: 1, name: "High-flow injectors", capacity: 115, drain: 27, regen: 7, price: 250, blurb: "+15 tank capacity and a faster recharge." },
  { level: 2, name: "Race-spec nitrous", capacity: 130, drain: 24, regen: 8.5, price: 500, blurb: "+30 tank capacity, slower burn and the fastest recharge." },
];

export const MAX_NITRO_LEVEL = NITRO_TIERS.length - 1;

export function nitroTierFor(level: number): NitroTier {
  const clamped = Math.max(0, Math.min(MAX_NITRO_LEVEL, Math.floor(Number.isFinite(level) ? level : 0)));
  return NITRO_TIERS[clamped];
}

export function paintById(id: string): Paint | undefined {
  return PAINTS.find((paint) => paint.id === id);
}

export type MissionMetric =
  | "nearMisses"
  | "distance"
  | "boostSeconds"
  | "carsPassed"
  | "driftSeconds"
  | "bestScore"
  | "bestDistance"
  | "bestTopSpeed"
  | "bestCombo"
  | "bestNearMisses"
  | "bestBoostSeconds"
  | "bestDrift";

export type MissionScope = "daily" | "best";

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  metric: MissionMetric;
  scope: MissionScope;
  goal: number;
  unit: string;
  reward: number;
}

export const MISSIONS: readonly MissionDef[] = [
  { id: "shave", title: "Shave the paint", description: "Land 5 near misses today.", metric: "nearMisses", scope: "daily", goal: 5, unit: "near misses", reward: 120 },
  { id: "commuter", title: "Night commuter", description: "Drive 1,500 m today.", metric: "distance", scope: "daily", goal: 1500, unit: "m", reward: 100 },
  { id: "bottle", title: "Bottle it up", description: "Burn nitrous for 6 seconds today.", metric: "boostSeconds", scope: "daily", goal: 6, unit: "s", reward: 110 },
  { id: "thread", title: "Thread the needle", description: "Pass 12 cars today.", metric: "carsPassed", scope: "daily", goal: 12, unit: "cars", reward: 100 },
  { id: "sideways", title: "Sideways", description: "Drift for 4 seconds today.", metric: "driftSeconds", scope: "daily", goal: 4, unit: "s", reward: 120 },
  { id: "chain", title: "Chain reaction", description: "Reach a x4 combo in one run.", metric: "bestCombo", scope: "best", goal: 4, unit: "x", reward: 130 },
  { id: "ton", title: "Ton up", description: "Hit 180 km/h in a single run.", metric: "bestTopSpeed", scope: "best", goal: 180, unit: "km/h", reward: 110 },
  { id: "high", title: "High roller", description: "Score 1,200 in a single run.", metric: "bestScore", scope: "best", goal: 1200, unit: "pts", reward: 140 },
  { id: "long", title: "Long haul", description: "Drive 800 m in a single run.", metric: "bestDistance", scope: "best", goal: 800, unit: "m", reward: 120 },
  { id: "danger", title: "Danger is my co-pilot", description: "Land 6 near misses in one run.", metric: "bestNearMisses", scope: "best", goal: 6, unit: "near misses", reward: 160 },
  { id: "fullsend", title: "Full send", description: "Hold nitrous for 3 seconds in one run.", metric: "bestBoostSeconds", scope: "best", goal: 3, unit: "s", reward: 110 },
  { id: "driftking", title: "Drift king", description: "Bank 400 drift points in one drift.", metric: "bestDrift", scope: "best", goal: 400, unit: "pts", reward: 160 },
];

export interface DailyProgress {
  nearMisses: number;
  distance: number;
  boostSeconds: number;
  carsPassed: number;
  driftSeconds: number;
  bestScore: number;
  bestDistance: number;
  bestTopSpeed: number;
  bestCombo: number;
  bestNearMisses: number;
  bestBoostSeconds: number;
  bestDrift: number;
}

export interface DailyState {
  date: string;
  progress: DailyProgress;
  claimed: string[];
}

export interface Profile {
  credits: number;
  ownedPaints: string[];
  paintId: string;
  nitroLevel: number;
  daily: DailyState;
}

export interface RunMetrics {
  distance: number;
  nearMisses: number;
  boostSeconds: number;
  carsPassed: number;
  driftSeconds: number;
  bestDrift: number;
  score: number;
  topSpeedKmh: number;
  maxCombo: number;
}

export interface MissionView {
  mission: MissionDef;
  value: number;
  displayValue: number;
  goal: number;
  complete: boolean;
  claimed: boolean;
}

export interface ActionResult {
  ok: boolean;
  profile: Profile;
  reason?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PROFILE_STORAGE_KEY = "neon-apex-profile-v1";
export const DEFAULT_PAINT_ID = "crimson";

export function emptyProgress(): DailyProgress {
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
  };
}

/** Local calendar day, e.g. 2026-12-30 (not UTC, so missions roll over at local midnight). */
export function formatDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function newDailyState(dateKey: string): DailyState {
  return { date: dateKey, progress: emptyProgress(), claimed: [] };
}

export function defaultProfile(dateKey: string): Profile {
  return {
    credits: 0,
    ownedPaints: [DEFAULT_PAINT_ID],
    paintId: DEFAULT_PAINT_ID,
    nitroLevel: 0,
    daily: newDailyState(dateKey),
  };
}

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Three missions per day: at least one daily grind, one single-run feat, and a third from either pool. */
export function dailyMissions(dateKey: string): MissionDef[] {
  const seed = hashString(dateKey);
  const daily = seededShuffle(MISSIONS.filter((m) => m.scope === "daily"), seed);
  const best = seededShuffle(MISSIONS.filter((m) => m.scope === "best"), seed ^ 0x9e3779b9);
  const third = seed % 2 === 0 ? daily[1] : best[1];
  return [daily[0], best[0], third];
}

export function ensureDailyRollover(profile: Profile, dateKey: string): Profile {
  if (profile.daily.date === dateKey) return profile;
  return { ...profile, daily: newDailyState(dateKey) };
}

function sanitizeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Loads unknown JSON (or a missing record) safely into a valid profile for the current day. */
export function normalizeProfile(raw: unknown, dateKey: string): Profile {
  const base = defaultProfile(dateKey);
  if (!raw || typeof raw !== "object") return base;
  const rec = raw as Record<string, unknown>;
  const credits = Math.floor(sanitizeNumber(rec.credits));
  const ownedSet = new Set<string>([DEFAULT_PAINT_ID]);
  if (Array.isArray(rec.ownedPaints)) {
    for (const id of rec.ownedPaints) {
      if (typeof id === "string" && paintById(id)) ownedSet.add(id);
    }
  }
  let paintId = typeof rec.paintId === "string" && ownedSet.has(rec.paintId) ? rec.paintId : DEFAULT_PAINT_ID;
  if (!paintById(paintId)) paintId = DEFAULT_PAINT_ID;
  const nitroLevel = Math.max(0, Math.min(MAX_NITRO_LEVEL, Math.floor(sanitizeNumber(rec.nitroLevel))));
  const ownedPaints = [...ownedSet];
  if (!ownedPaints.includes(paintId)) paintId = DEFAULT_PAINT_ID;

  let daily = newDailyState(dateKey);
  const rawDaily = rec.daily as Record<string, unknown> | undefined;
  if (rawDaily && typeof rawDaily === "object" && rawDaily.date === dateKey) {
    const rawProgress = (rawDaily.progress ?? {}) as Record<string, unknown>;
    const progress = emptyProgress();
    for (const key of Object.keys(progress) as (keyof DailyProgress)[]) {
      progress[key] = sanitizeNumber(rawProgress[key]);
    }
    const validIds = new Set(MISSIONS.map((m) => m.id));
    const claimed = Array.isArray(rawDaily.claimed)
      ? [...new Set(rawDaily.claimed.filter((id): id is string => typeof id === "string" && validIds.has(id)))]
      : [];
    daily = { date: dateKey, progress, claimed };
  }
  return { credits, ownedPaints, paintId, nitroLevel, daily };
}

export function loadProfile(storage: StorageLike | null, dateKey: string): Profile {
  if (!storage) return defaultProfile(dateKey);
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    return normalizeProfile(raw ? JSON.parse(raw) : null, dateKey);
  } catch {
    return defaultProfile(dateKey);
  }
}

export function saveProfile(storage: StorageLike | null, profile: Profile): void {
  if (!storage) return;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Storage can be unavailable in private mode; progression then lasts for this session only.
  }
}

function bestRunValue(metric: MissionMetric, run: RunMetrics): number {
  switch (metric) {
    case "bestScore":
      return run.score;
    case "bestDistance":
      return run.distance;
    case "bestTopSpeed":
      return run.topSpeedKmh;
    case "bestCombo":
      return run.maxCombo;
    case "bestNearMisses":
      return run.nearMisses;
    case "bestBoostSeconds":
      return run.boostSeconds;
    case "bestDrift":
      return run.bestDrift;
    default:
      return run[metric];
  }
}

/** Current value of a mission, combining persisted progress with an optional in-progress run. */
export function missionValue(mission: MissionDef, profile: Profile, run?: RunMetrics): number {
  const stored = profile.daily.progress[mission.metric];
  if (mission.scope === "daily") {
    const live = run ? run[mission.metric as keyof RunMetrics] : 0;
    return stored + (typeof live === "number" ? live : 0);
  }
  return Math.max(stored, run ? bestRunValue(mission.metric, run) : 0);
}

export function missionViews(profile: Profile, dateKey: string, run?: RunMetrics): MissionView[] {
  return dailyMissions(dateKey).map((mission) => {
    const value = missionValue(mission, profile, run);
    return {
      mission,
      value,
      displayValue: Math.min(value, mission.goal),
      goal: mission.goal,
      complete: value >= mission.goal,
      claimed: profile.daily.claimed.includes(mission.id),
    };
  });
}

export function readyMissionCount(profile: Profile, dateKey: string): number {
  return missionViews(profile, dateKey).filter((view) => view.complete && !view.claimed).length;
}

export function claimMission(profile: Profile, missionId: string, dateKey: string): ActionResult {
  const current = ensureDailyRollover(profile, dateKey);
  const mission = MISSIONS.find((m) => m.id === missionId);
  if (!mission) return { ok: false, profile: current, reason: "Unknown mission" };
  if (current.daily.claimed.includes(missionId)) return { ok: false, profile: current, reason: "Already claimed" };
  if (missionValue(mission, current) < mission.goal) return { ok: false, profile: current, reason: "Mission not complete yet" };
  return {
    ok: true,
    profile: {
      ...current,
      credits: current.credits + mission.reward,
      daily: { ...current.daily, claimed: [...current.daily.claimed, missionId] },
    },
  };
}

/** Adds a finished run to today's daily totals and single-run bests. */
export function commitRun(profile: Profile, run: RunMetrics, dateKey: string): Profile {
  const current = ensureDailyRollover(profile, dateKey);
  const p = current.daily.progress;
  const progress: DailyProgress = {
    nearMisses: p.nearMisses + Math.max(0, run.nearMisses),
    distance: p.distance + Math.max(0, run.distance),
    boostSeconds: p.boostSeconds + Math.max(0, run.boostSeconds),
    carsPassed: p.carsPassed + Math.max(0, run.carsPassed),
    driftSeconds: p.driftSeconds + Math.max(0, run.driftSeconds),
    bestScore: Math.max(p.bestScore, run.score),
    bestDistance: Math.max(p.bestDistance, run.distance),
    bestTopSpeed: Math.max(p.bestTopSpeed, run.topSpeedKmh),
    bestCombo: Math.max(p.bestCombo, run.maxCombo),
    bestNearMisses: Math.max(p.bestNearMisses, run.nearMisses),
    bestBoostSeconds: Math.max(p.bestBoostSeconds, run.boostSeconds),
    bestDrift: Math.max(p.bestDrift, run.bestDrift),
  };
  return { ...current, daily: { ...current.daily, progress } };
}

/** Buys a paint (if needed) and equips it. Unknown, unaffordable or already-owned paints are handled. */
export function buyOrEquipPaint(profile: Profile, paintId: string, dateKey: string): ActionResult {
  const current = ensureDailyRollover(profile, dateKey);
  const paint = paintById(paintId);
  if (!paint) return { ok: false, profile: current, reason: "Unknown paint" };
  if (current.ownedPaints.includes(paintId)) {
    return { ok: true, profile: { ...current, paintId } };
  }
  if (current.credits < paint.price) return { ok: false, profile: current, reason: "Not enough credits" };
  return {
    ok: true,
    profile: {
      ...current,
      credits: current.credits - paint.price,
      ownedPaints: [...current.ownedPaints, paintId],
      paintId,
    },
  };
}

/** Buys the next nitrous tier. Tiers are sequential: stock → high-flow → race-spec. */
export function buyNitroUpgrade(profile: Profile, dateKey: string): ActionResult {
  const current = ensureDailyRollover(profile, dateKey);
  if (current.nitroLevel >= MAX_NITRO_LEVEL) return { ok: false, profile: current, reason: "Already at the top tier" };
  const next = NITRO_TIERS[current.nitroLevel + 1];
  if (current.credits < next.price) return { ok: false, profile: current, reason: "Not enough credits" };
  return {
    ok: true,
    profile: { ...current, credits: current.credits - next.price, nitroLevel: next.level },
  };
}
