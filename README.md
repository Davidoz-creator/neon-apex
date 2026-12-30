# Neon Apex

**An original neon night-city arcade racer that runs in the browser.**

Thread four lanes of traffic, graze danger for combo multipliers, flick the handbrake to hold a smoking drift and bank the points, burn nitrous, protect your shields and chase a personal best under a skyline of neon towers. Complete three daily missions, claim credits, unlock paint and upgrade your nitrous in the garage. Built with **Three.js, TypeScript and Vite** — every visual and sound is generated procedurally, with no external game assets and no affiliation with any film, game or car franchise.

[![CI](https://github.com/Davidoz-creator/neon-apex/actions/workflows/ci.yml/badge.svg)](https://github.com/Davidoz-creator/neon-apex/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

![Neon Apex title screen](docs/screenshot-menu.png)

![Neon Apex gameplay](docs/screenshot-gameplay.png)

![Neon Apex drift with tyre smoke and drift score](docs/screenshot-drift.png)

![Neon Apex missions and garage](docs/screenshot-garage.png)

## Play it

**Requirements:** Node.js 20.19+ (Node 24 recommended) and npm. A desktop or mobile browser with WebGL.

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build:

```bash
npm run build      # type-check, then bundle into dist/
npm run preview    # serve dist/ locally
```

The built site is fully static (HTML + JS + CSS), so `dist/` can be hosted on GitHub Pages, Netlify, Vercel, Cloudflare Pages or any static host.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Throttle | `W` / `↑` | Automatic on touch devices |
| Steer | `A` / `D` / `←` / `→` | ◀ / ▶ buttons |
| Nitrous | `Space` | ⚡ button |
| Handbrake / drift | `Shift` (with steer) | DRIFT button + steer |
| Brake | `S` / `↓` | — |
| Pause / resume | `P` / `Esc` | ❚❚ button |
| Sound on / off | `M` | ♪ button |
| Start / restart | `Enter` / `Space` on menus | Start / Run again buttons |

## The game

- **Endless four-lane highway** with a scrolling night skyline, neon rails, street lamps, moon and stars.
- **Three shields.** Each collision costs a shield, cuts speed sharply and trims your score by 28%. Lose all three and the run ends. A short invulnerability window prevents a single crash from taking multiple shields.
- **Handbrake drifting.** Hold `Shift` (or the DRIFT touch button) while steering above 101 km/h and the rear breaks loose. A slip-angle model swings the car up to 33° sideways, adds lateral slide, scrubs speed and grows an unbanked drift pot at `speed × |slip| × 9` points per second. Release the handbrake and straighten out to **bank** the pot into your score; hit something mid-drift and the unbanked pot is lost (and the crash penalty still applies). Banked drifts count toward daily missions and the "Best drift" result stat. Rear tyres throw world-space smoke, the body yaws and rolls with the slide, the rear light bar brightens and a band-passed noise synth squeals in proportion to slip.
- **Near-miss combo.** Passing within 3.15 m of a car after it clears your bumper counts as a near miss: combo rises up to **x5**, score gets a bonus, and nitrous refills by 7. The combo timer (2.6 s) resets it to x1 if you stop flirting with danger.
- **Nitrous.** Hold boost to drain the tank for a much higher top speed and harder acceleration. Recharge only when you release the boost input — an empty tank does not stutter on and off.
- **Rising difficulty.** Traffic gets faster and waves arrive more often over the first 150 seconds; the normal speed cap also rises slightly.
- **Daily missions.** Each local calendar day picks three objectives from a pool of twelve — a mix of daily totals (near misses, distance, nitrous seconds, cars passed, drift seconds) and single-run feats (x4 combo, 180 km/h, 1,200 score, 800 m, 6 near misses, 3 s of boost, 400 drift points in one drift). Completed missions pay credits; the day resets at local midnight while credits and purchases stay.
- **Garage.** Spend credits on five unlockable paints (Solar Flare, Mint Condition, Ultraviolet, Night Chrome, Street King) that recolour the hero car and its underglow live, or upgrade nitrous across three tiers. Stock holds 100 with a 5.5/s recharge; High-flow holds 115 at 7/s; Race-spec holds 130, burns 24/s instead of 27/s and recharges at 8.5/s. Upgrades apply from the next run.
- **Score chase.** Score grows with speed × combo; near misses add a flat bonus. Your best score is saved in `localStorage`.
- **Feel.** Chase camera with speed-based FOV, camera shake and red flash on impact, body roll while steering, exhaust flames and glow while boosting, speed streaks, wet-road sheen, procedural engine / boost / hit / near-miss audio.

## Architecture

```text
index.html            HUD, menu, pause, results, touch controls
src/
  main.ts             game loop, input (keyboard + touch), UI state machine, HUD binding
  logic.ts            PURE rules: physics, slip-angle drift/handbrake, drift pot & banking,
                      nitro tiers, steering, traffic spawn, near misses, collisions, combo,
                      max-combo/cars-passed, score, persistence helpers
  progression.ts      PURE metagame: daily missions, credits, paints, nitrous tiers, profile storage
  scene.ts            Three.js world: procedural car rigs, city, road, sky shader, camera rig,
                      pooled sprite tyre smoke, drift yaw/roll, live player repaint
  audio.ts            Web Audio synthesis: engine + sub oscillator, slip-driven tyre squeal,
                      near-miss/drift-bank blips, crash noise
  style.css           responsive neon HUD, overlays and garage
test/logic.test.ts        14 Node tests covering the driving and drift rules
test/progression.test.ts  13 Node tests covering missions, garage, profile storage and upgrades
public/favicon.svg    original logo mark
docs/                 README screenshots
```

**Why the rules are separate from the renderer:** `logic.ts` has no DOM or Three.js imports, so the complete game loop for driving, nitrous, traffic, near misses, collisions, combo, scoring and persistence is deterministic and runs in milliseconds under `node --test`. The renderer is a pure view over `GameState` and `TrafficCar[]`, and the scene reuses pooled traffic-car rigs instead of allocating new meshes every wave.

**Performance choices:** low-poly procedural geometry, one directional light + hemisphere light + the player's headlight, no post-processing pass, instanced/reused materials and a capped device pixel ratio. The scene runs without loading any images, 3D models or audio files.

**Accessibility / input:** pause on `Esc`/`P`, automatic pause when the tab is hidden, keyboard and touch controls, `prefers-reduced-motion` handling in CSS, visible focus states, and a WebGL fallback message when rendering cannot start.

## Testing and verification

```bash
npm test           # 27 tests, Node test runner via tsx
npm run typecheck  # tsc --noEmit, strict mode
npm run build      # type-check + Vite production build
```

Verified on **30 December 2026** with Node 24.22.0:

- `npm test` — **27/27 pass**:
  - 14 driving tests: defaults, throttle/brake, nitro drain/empty/recharge/caps, steering and edge clamping, collision/shield/wreck lifecycle, invulnerability, near-miss combo/reward/expiry, combo cap, spawn waves, initial traffic, best-score persistence, handbrake drift build-up/slide/banking, drift preconditions (speed + steering), and losing an unbanked pot on a crash.
  - 13 progression tests: catalogue integrity, deterministic daily mission picks, local-day rollover, live mission progress (including drift metrics), one-time claims, run commits and bests, paint purchases/equipping, sequential nitro tiers, corrupted-storage sanitisation, upgrade effects in the driving rules, cars-passed/max-combo tracking.
- `npm run typecheck` — clean with strict TypeScript.
- `npm run build` — succeeds; the bundle is about 601 kB JS / 152 kB gzipped (mostly Three.js) plus about 20 kB CSS.
- **Headless Chromium smoke test** (Playwright, software WebGL):
  - Menu → Start → HUD updates under `W` + `Space`; `P` pauses/resumes; `M` toggles mute; no page errors.
  - Seeded profile with three ready missions → open Garage → claim all three (credits 200 → 570) → buy Solar Flare (→ 420, equipped) → install High-flow injectors (→ 170, Tier 2) → attempt an unaffordable paint shows "Not enough credits" → close and start a run with the 115-unit tank (initial nitro bar 53.7%). Profile persisted in `localStorage`; no page errors.
  - Drift run: accelerated to 118 km/h with `W` + `Space`, held `Shift` + `→`; HUD showed `DRIFT +33`, the car yawed to the right with the rear smoke trail visible and `0` page errors; releasing the handbrake produced `BANKED +94`. Screenshot: `docs/screenshot-drift.png`.
  - Screenshots in `docs/` were captured from these runs.
- Service-worker/PWA support and a dedicated physical mobile-device test were not part of this verification pass.

## Design notes and honest limitations

- This is an **arcade game**, not a full racing sim: drifting is a tuned slip-angle model (grip, handbrake drag, slide and drift pot), not a per-tyre Pacejka simulation; there are no gear ratios, suspension or trackside collisions yet.
- Traffic and rivals are the same obstacle type with different speeds and paint; rivals do not yet have AI behaviour beyond speed.
- No backend, leaderboard or accounts. Best score lives in local storage.
- Sound is synthesised and deliberately minimal; add a mute-by-default policy if you embed the game in a quiet page.
- The game is an original work. It is not based on, endorsed by or affiliated with any racing film, game or automotive brand.

## Roadmap — where to take it next

| Priority | Feature | Status / where to start |
|---|---|---|
| — | **Missions & garage** (daily objectives, credits, paints, nitrous tiers) | **Shipped in v0.2.0** — rules in `progression.ts`, UI in `main.ts`, `index.html`, `style.css` |
| — | **Drift handling & handbrake** (slip angle, slide, smoke, drift pot, banking, audio, missions) | **Shipped in v0.3.0** — rules in `logic.ts`, particles/yaw in `scene.ts`, squeal in `audio.ts`, HUD in `main.ts` |
| 1 | **Rival AI + police heat** (rubber-banding rivals, patrol cars, pursuit meter) | Next: new `Rival` state in `logic.ts`, simple lane-choice steering, heat in HUD |
| 2 | **More environments** (desert dusk, rain-soaked harbour, tunnel section) | Swap atmosphere palette and skyline builder in `scene.ts` |
| 3 | **PWA + offline play + global leaderboard** | Vite PWA plugin; small serverless function + Postgres/SQLite for scores |
| 4 | **Gamepad support & settings** (sensitivity, sound, quality toggle) | `navigator.getGamepads()` in `main.ts`; quality flag for pixel ratio and shadows |
| 5 | **More garage depth** (car silhouettes, daily mission variety, paint finishes) | New car rig builders in `scene.ts`, more mission definitions in `progression.ts` |

To tune the feel, start with the constants at the top of `src/logic.ts` (`ROAD_HALF_WIDTH`, `LANES`, initial speed, steer rate, acceleration, nitro drain/recharge, combo window) — every balance change is covered by the rules tests.

## License

[MIT](LICENSE) © 2026 David Kuro Zipamone. Original game design, code, procedural visuals and sound.
