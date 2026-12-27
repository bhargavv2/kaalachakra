# KAALACHAKRA

> **Playable Release**: [https://kaalachakra-chi.vercel.app](https://kaalachakra-chi.vercel.app)

![KAALACHAKRA 3D Festival Boards Lobby](docs/opening.png)

**KAALACHAKRA — Festival City Arcade** brings four seasonal celebrations into one desktop and mobile 3D arcade platform. Select any festival board—or compete across all four in **Championship**, **Family Pass & Play**, and seeded **Daily Challenge** modes—set inside lively cities filled with cheering crowds, palace terraces, painted rooftops, and palm-lined Kerala backwaters.

---

## System Architecture

```mermaid
flowchart LR
  UI["3D Board Lobby & Touch/Key Input"] --> Controller["ArcadeController (Fixed 60 Hz Loop)"]
  Controller --> Holi["holiEngine.ts (Targets, Combos & Slow-Mo)"]
  Controller --> Diwali["diwaliEngine.ts (Wind Gusts & Chain Diyas)"]
  Controller --> Sankranti["sankrantiEngine.ts (Flight, Stars & Kite Cuts)"]
  Controller --> Onam["onamEngine.ts (River AI Boats & Overtakes)"]
  Controller --> Storage["storage.ts (Best Scores, Daily Seeds & Trophies)"]
  Controller --> Scene["ArcadeScene3D + Backdrop3D / Canvas 2D Fallback"]
  Controller --> Audio["Web Audio SoundEngine"]
```

### Architecture & Engineering Highlights
- **Four Independent Engines Under One Shared Architecture**: Each festival runs a pure headless state runtime (`src/game/engines/`) driven by a unified fixed-`60 Hz` loop (`MAX_FRAME_DT = 0.1s`) in `ArcadeController`.
- **Dual-Stage WebGL2 Rendering + Canvas 2D Fallback**: `Backdrop3D` renders curved brass-framed 3D paintings with pointer parallax in depth behind `ArcadeScene3D` (3D city squares, palace balconies, rooftop skylines, river snake boats, cheering spectators, and dynamic particle bursts), with automatic fallback to `Fallback2DRenderer` if WebGL2 is unavailable.
- **Deterministic Seeded PRNG (`mulberry32`)**: Daily Challenges (`FEST-YYYYMMDD`) and shareable invite links (`?daily=...`) produce identical target waves, wind gusts, and river spawns across devices.

### Repository & Module Organization

```text
kaalachakra/
├── index.html                  # Application shell and document metadata
├── package.json                # Dependencies and npm scripts (dev, test, build, e2e)
├── tsconfig.json               # Strict TypeScript compiler configuration
├── vite.config.ts              # Vite production bundler configuration
├── playwright.config.ts        # Playwright end-to-end test configuration
├── LICENSE                     # MIT License
├── CREDITS.md                  # Cultural inspirations and libraries
├── README.md                   # Architecture, gameplay guide, and documentation
├── public/
│   ├── favicon.svg             # Four-season mandala icon
│   └── backgrounds/            # 16:9 festival backdrop artworks (holi, diwali, sankranti, onam)
├── src/
│   ├── main.ts                 # Lifecycle, resize, raycast picking, drag/key bindings, RAF loop
│   ├── game/
│   │   ├── types.ts            # Shared state interfaces, catalog, PRNG, and achievement schemas
│   │   ├── storage.ts          # Safe versioned persistence (kaalachakra:v2), scores, trophies
│   │   ├── arcadeController.ts # Fixed 60 Hz orchestrator, modes, and turn/round state machine
│   │   └── engines/
│   │       ├── holiEngine.ts   # Moving balloons, combo streaks, slow-mo bursts, mud decoys
│   │       ├── diwaliEngine.ts # 12 palace diyas, accelerating night wind, golden chain waves
│   │       ├── sankrantiEngine.ts # Sky kite flight, wind gusts, stars, rival cuts, crows
│   │       └── onamEngine.ts   # 5-lane snake boat racing, lotus flowers, boosts, AI rivals
│   ├── audio/
│   │   └── soundEngine.ts      # Event-driven procedural Web Audio SFX synthesizer
│   ├── view/
│   │   ├── types.ts            # Unified renderer contract with ground picking
│   │   ├── index.ts            # WebGL2 / Canvas 2D factory with fallback
│   │   ├── backdrop3d.ts       # Perspective 3D gallery & full-bleed festival murals
│   │   ├── arcadeScene.ts      # Three.js 3D city scenes, cheering crowds, boats & particles
│   │   └── fallback2d.ts       # Canvas 2D multi-game renderer
│   └── ui/
│       ├── hud.ts              # 3D Game Boards lobby, Family/Trophies tabs, HUD & podium modals
│       ├── icons.ts            # Layered 3D SVG festival emblems
│       └── styles.css          # Responsive festive desktop/mobile theme
├── tests/
│   └── engines.test.ts         # 10 Vitest specs covering all 4 engines, modes & persistence
├── e2e/
│   └── arcade.e2e.ts           # Playwright verification across desktop, mobile & WebGL2 fallback
└── docs/                       # Verified screenshots across lobby and all 4 games
```

---

## How to Play

1. **Select a Mode & Festival from the 3D Boards Lobby**:
   - **Quick Play**: Click **`Play`** on any of the four interactive 3D festival boards to jump straight in.
   - **Championship (All 4)**: Play all four festivals sequentially and compete for the highest combined score.
   - **Family Pass & Play**: Choose 2–4 players and take turns on the same device using a shared deterministic seed.
   - **Daily Challenge**: Compete on today’s seeded festival lineup (`FEST-YYYYMMDD`) and share your seed link with friends.
2. **Play Every Festival with Simple, Direct Controls**:

| Festival Game | Objective & Special Features | Controls |
|---|---|---|
| **Holi — Colour Blast** | Throw balloons at moving targets across the plaza. Build up to **5× combos**, hit golden orbs for slow-motion bursts, and avoid dark decoys (`-75`). | Click or Tap moving targets |
| **Diwali — Light the Night** | Re-ignite dark palace diyas before accelerating wind waves blow them out. Tap **Golden Diyas** for chain-lighting cascades! | Click or Tap dark unlit diyas |
| **Sankranti — Kite Clash** | Fly your kite above painted rooftops, grab **Golden Stars** & Wind Aura magnets, cut rival kites from above (`+220`), and dodge crows. | `Arrow Keys`, `WASD`, or Mouse/Touch Drag |
| **Onam — Boat Rush** | Steer your Kerala snake boat down palm-lined backwaters, collect lotus flowers, hit blue current boosts, dodge logs, and overtake 3 AI rival boats! | `← / →`, `A / D`, Drag Left/Right, or Steer buttons |

---

## How the 3D Backgrounds & Worlds Change Level After Level

- **Desktop 3D Boards Lobby & Summary**: `Backdrop3D` displays all four curved, brass-framed 3D festival paintings behind the selection lobby with pointer parallax and floating sparkles; hovering any game board elevates its matching mural forward.
- **Festival Switching During Play**:
  - **Holi Plaza**: Swaps in the sunlit Gulal courtyard mural behind an open city marketplace lined with colorful awnings and bouncing cheering spectators.
  - **Diwali Palace Steps**: Shifts to golden-lantern twilight walls as stepped temple tiers fill with lantern-holding citizens and warm flickering flames.
  - **Sankranti Skyline**: Sweeps in the open sky vista above scrolling Jaipur-style terraced rooftops with cheering rooftop kiters and spinning kites.
  - **Onam Backwaters**: Transitions into rich Kerala lagoon florals framing emerald water waves, palm-lined village banks, cheering flag-wavers, and racing snake boats.

---

## Screenshots

| 3D Game Boards Lobby | Holi — Colour Blast | Diwali — Light the Night |
|---|---|---|
| ![Lobby](docs/opening.png) | ![Holi](docs/holi.png) | ![Diwali](docs/diwali.png) |

| Sankranti — Kite Clash | Onam — Boat Rush | Mobile Portrait (`360×800`) |
|---|---|---|
| ![Sankranti](docs/sankranti.png) | ![Onam](docs/onam.png) | ![Mobile](docs/mobile.png) |

---

## Local Setup, Build & Verification

### Prerequisites
- Node.js `>= 22.12.0` (verified on Node `v26.5.0`)
- npm `>= 10`

### Commands

```bash
npm ci                 # Install dependencies cleanly
npm run dev            # Start Vite development server
npm test               # Run Vitest unit suite (10 tests covering engines, modes & storage)
npm run build          # Type-check with tsc --noEmit and bundle for production
npm run e2e            # Run Playwright end-to-end verification (3 specs across desktop, mobile & fallback)
npm run preview        # Preview the production bundle locally
```

---

## Browser Compatibility & Credits
- **Verified Targets**: Desktop Chromium (`1366×768`) and Mobile Chromium (`360×800`) with WebGL2 enabled as well as forced Canvas 2D fallback (`getContext('webgl2') -> null`) and blocked storage modes.
- **Author & License**: Developed by **Bhargav Tanguturi**. See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) (MIT).
