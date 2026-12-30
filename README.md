# Neon Apex

**An original neon night-city arcade racer that runs in the browser.**

Thread four lanes of traffic, graze danger for combo multipliers, burn nitrous, protect your shields and chase a personal best under a skyline of neon towers. Complete three daily missions, claim credits, unlock paint and upgrade your nitrous in the garage. Built with **Three.js, TypeScript and Vite** — every visual and sound is generated procedurally, with no external game assets and no affiliation with any film, game or car franchise.

[![CI](https://github.com/Davidoz-creator/neon-apex/actions/workflows/ci.yml/badge.svg)](https://github.com/Davidoz-creator/neon-apex/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

![Neon Apex title screen](docs/screenshot-menu.png)

![Neon Apex gameplay](docs/screenshot-gameplay.png)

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
| Brake | `S` / `↓` | — |
| Pause / resume | `P` / `Esc` | ❚❚ button |
| Sound on / off | `M` | ♪ button |
| Start / restart | `Enter` / `Space` on menus | Start / Run again buttons |

## The game

- **Endless four-lane highway** with a scrolling night skyline, neon rails, street lamps, moon and stars.
- **Three shields.** Each collision costs a shield, cuts speed sharply and trims your score by 28%. Lose all three and the run ends. A short invulnerability window prevents a single crash from taking multiple shields.
- **Near-miss combo.** Passing within 3.15 m of a car after it clears your bumper counts as a near miss: combo rises up to **x5**, score gets a bonus, and nitrous refills by 7. The combo timer (2.6 s) resets it to x1 if you stop flirting with danger.
- **Nitrous.** Hold boost to drain the tank for a much higher top speed and harder acceleration. Recharge only when you release the boost input — an empty tank does not stutter on and off.
- **Rising difficulty.** Traffic gets faster and waves arrive more often over the first 150 seconds; the normal speed cap also rises slightly.
- **Daily missions.** Each local calendar day picks three objectives from a pool of ten — a mix of daily totals (near misses, distance, nitrous seconds, cars passed) and single-run feats (x4 combo, 180 km/h, 1,200 score, 800 m, 6 near misses, 3 s of boost). Completed missions pay credits; the day resets at local midnight while credits and purchases stay.
- **Garage.** Spend credits on five unlockable paints (Solar Flare, Mint Condition, Ultraviolet, Night Chrome, Street King) that recolour the hero car and its underglow live, or upgrade nitrous across three tiers. Stock holds 100 with a 5.5/s recharge; High-flow holds 115 at 7/s; Race-spec holds 130, burns 24/s instead of 27/s and recharges at 8.5/s. Upgrades apply from the next run.
- **Score chase.** Score grows with speed × combo; near misses add a flat bonus. Your best score is saved in `localStorage`.
- **Feel.** Chase camera with speed-based FOV, camera shake and red flash on impact, body roll while steering, exhaust flames and glow while boosting, speed streaks, wet-road sheen, procedural engine / boost / hit / near-miss audio.

## Architecture

```text
index.html            HUD, menu, pause, results, touch controls
src/
  main.ts             game loop, input (keyboard + touch), UI state machine, HUD binding
  logic.ts            PURE rules: physics, nitro tiers, steering, traffic spawn, near misses,
                      collisions, combo, max-combo/cars-passed, score, persistence helpers
  progression.ts      PURE metagame: daily missions, credits, paints, nitrous tiers, profile storage
  scene.ts            Three.js world: procedural car rigs, city, road, sky shader,
                      camera rig, particles, object pools, live player repaint
  audio.ts            Web Audio synthesis: engine + sub oscillator, near-miss blip, crash noise
  style.css           responsive neon HUD, overlays and garage
test/logic.test.ts        11 Node tests covering the driving rules
test/progression.test.ts  13 Node tests covering missions, garage, profile storage and upgrades
public/favicon.svg    original logo mark
docs/                 README screenshots
```

**Why the rules are separate from the renderer:** `logic.ts` has no DOM or Three.js imports, so the complete game loop for driving, nitrous, traffic, near misses, collisions, combo, scoring and persistence is deterministic and runs in milliseconds under `node --test`. The renderer is a pure view over `GameState` and `TrafficCar[]`, and the scene reuses pooled traffic-car rigs instead of allocating new meshes every wave.

**Performance choices:** low-poly procedural geometry, one directional light + hemisphere light + the player's headlight, no post-processing pass, instanced/reused materials and a capped device pixel ratio. The scene runs without loading any images, 3D models or audio files.

**Accessibility / input:** pause on `Esc`/`P`, automatic pause when the tab is hidden, keyboard and touch controls, `prefers-reduced-motion` handling in CSS, visible focus states, and a WebGL fallback message when rendering cannot start.

## Testing and verification

```bash
npm test           # 24 tests, Node test runner via tsx
npm run typecheck  # tsc --noEmit, strict mode
npm run build      # type-check + Vite production build
```

Verified on **30 December 2026** with Node 24.22.0:

- `npm test` — **24/24 pass**:
  - 11 driving tests: defaults, throttle/brake, nitro drain/empty/recharge/caps, steering and edge clamping, collision/shield/wreck lifecycle, invulnerability, near-miss combo/reward/expiry, combo cap, spawn waves, initial traffic, best-score persistence.
  - 13 progression tests: catalogue integrity, deterministic daily mission picks, local-day rollover, live mission progress, one-time claims, run commits and bests, paint purchases/equipping, sequential nitro tiers, corrupted-storage sanitisation, upgrade effects in the driving rules, cars-passed/max-combo tracking.
- `npm run typecheck` — clean with strict TypeScript.
- `npm run build` — succeeds; the bundle is about 597 kB JS / 151 kB gzipped (mostly Three.js) plus the CSS.
- **Headless Chromium smoke test** (Playwright, software WebGL):
  - Menu → Start → HUD updates under `W` + `Space`; `P` pauses/resumes; `M` toggles mute; no page errors.
  - Seeded profile with three ready missions → open Garage → claim all three (credits 200 → 570) → buy Solar Flare (→ 420, equipped) → install High-flow injectors (→ 170, Tier 2) → attempt an unaffordable paint shows "Not enough credits" → close and start a run with the 115-unit tank (initial nitro bar 53.7%). Profile persisted in `localStorage`; no page errors.
  - Screenshots in `docs/` were captured from these runs.
- Service-worker/PWA support and a dedicated physical mobile-device test were not part of this verification pass.

## Design notes and honest limitations

- This is an **MVP vertical slice**, not a full racing sim: there are no gear ratios, tyre models, drift physics or trackside collisions yet. Steering is a tuned arcade model over four lanes.
- Traffic and rivals are the same obstacle type with different speeds and paint; rivals do not yet have AI behaviour beyond speed.
- No backend, leaderboard or accounts. Best score lives in local storage.
- Sound is synthesised and deliberately minimal; add a mute-by-default policy if you embed the game in a quiet page.
- The game is an original work. It is not based on, endorsed by or affiliated with any racing film, game or automotive brand.

## Roadmap — where to take it next

| Priority | Feature | Status / where to start |
|---|---|---|
| — | **Missions & garage** (daily objectives, credits, paints, nitrous tiers) | **Shipped in v0.2** — rules in `progression.ts`, UI in `main.ts`, `index.html`, `style.css` |
| 1 | **Drift handling & handbrake** (slip angle, tyre smoke, drift score) | Next: add lateral velocity and a handbrake input in `logic.ts`; emit smoke particles from `scene.ts` |
| 2 | **Rival AI + police heat** (rubber-banding rivals, patrol cars, pursuit meter) | New `Rival` state in `logic.ts`, simple lane-choice steering, heat in HUD |
| 3 | **More environments** (desert dusk, rain-soaked harbour, tunnel section) | Swap atmosphere palette and skyline builder in `scene.ts` |
| 4 | **PWA + offline play + global leaderboard** | Vite PWA plugin; small serverless function + Postgres/SQLite for scores |
| 5 | **Gamepad support & settings** (sensitivity, sound, quality toggle) | `navigator.getGamepads()` in `main.ts`; quality flag for pixel ratio and shadows |
| 6 | **More garage depth** (car silhouettes, daily mission variety, paint finishes) | New car rig builders in `scene.ts`, more mission definitions in `progression.ts` |

To tune the feel, start with the constants at the top of `src/logic.ts` (`ROAD_HALF_WIDTH`, `LANES`, initial speed, steer rate, acceleration, nitro drain/recharge, combo window) — every balance change is covered by the rules tests.

## License

[MIT](LICENSE) © 2026 David Kuro Zipamone. Original game design, code, procedural visuals and sound.
