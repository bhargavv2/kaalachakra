# KAALACHAKRA

> **Playable Release**: [https://kaalachakra-chi.vercel.app](https://kaalachakra-chi.vercel.app)

![KAALACHAKRA Login Experience](docs/login.png)

**KAALACHAKRA — Festival City Arcade** is a clean, elder-and-family-friendly 3D desktop & mobile festival arcade game featuring four vibrant Indian celebrations—**Holi**, **Diwali**, **Makar Sankranti**, and **Onam**—with personal player login, an interactive 4-step Practice Trial before every round, high-`120 Hz` smooth Three.js physics, and downloadable PNG Score Cards.

---

## System Architecture

```mermaid
flowchart LR
  Login["Player Login Page (src/ui/hud.ts)"] --> Lobby["4 Festival 3D Boards Lobby"]
  Lobby --> Trial["Guided 4-Move Warm-up Trial (phase: trial)"]
  Trial -->|"4 hits / pickups"| Controller["ArcadeController (Fixed 120 Hz Loop)"]
  Controller --> Holi["holiEngine.ts"]
  Controller --> Diwali["diwaliEngine.ts"]
  Controller --> Sankranti["sankrantiEngine.ts"]
  Controller --> Onam["onamEngine.ts"]
  Controller --> Scene["ArcadeScene3D + Backdrop3D / Canvas 2D"]
  Controller --> Audio["Web Audio SoundEngine"]
  Controller --> Share["Shareable PNG Score Card (shareCard.ts)"]
```

### Architecture Highlights
- **High-Hz Fixed-Timestep Engine (`120 Hz`)**: `ArcadeController` steps independent headless game engines every `1/120 s` (`MAX_FRAME_DT = 0.1 s`), delivering silky-smooth movement across `60 Hz`, `120 Hz`, and `144 Hz` displays.
- **Zero-Barrier Guided Warm-Up (`phase: 'trial'`)**: Every game starts with an interactive 4-step practice trial (with countdown timer paused) so kids, adults, and elders learn the exact control gently before the timed match begins.
- **Dual WebGL2 + Canvas 2D Rendering**: `Backdrop3D` renders the curved 3D festival mural panorama behind `ArcadeScene3D` (animated city spectators, palace steps, scrolling rooftops, and river snake boats), falling back cleanly to `Fallback2DRenderer` if WebGL2 is unavailable.
- **Downloadable Share Card Generator**: `renderShareCardDataUrl` (`src/ui/shareCard.ts`) paints a `960×540` celebratory score certificate PNG complete with player name, festival badge, points, star rating, and instant copy-text sharing.

### Repository Structure

```text
kaalachakra/
├── index.html                  # Document shell and metadata
├── package.json                # Scripts (dev, test, build, e2e) and dependencies
├── tsconfig.json               # Strict TypeScript compiler options
├── vite.config.ts              # Vite bundler setup
├── playwright.config.ts        # Cross-viewport Playwright E2E configuration
├── LICENSE                     # MIT License
├── CREDITS.md                  # Cultural inspirations & attributions
├── README.md                   # System architecture, gameplay guide & setup
├── public/
│   ├── favicon.svg             # Four-season mandala icon
│   └── backgrounds/            # 16:9 festival backdrop murals (holi, diwali, sankranti, onam)
├── src/
│   ├── main.ts                 # App lifecycle, pointer raycasting, drag & keyboard routing
│   ├── game/
│   │   ├── types.ts            # Unified state schema, catalog, 120 Hz constants & RNG
│   │   ├── storage.ts          # Safe versioned persistence (kaalachakra:v3)
│   │   ├── arcadeController.ts # Login, 4-move trial, 120 Hz loop & score recording
│   │   └── engines/
│   │       ├── holiEngine.ts   # Moving balloons, combo streaks, slow-mo & mud decoys
│   │       ├── diwaliEngine.ts # 12 palace diyas, night gusts & golden chain waves
│   │       ├── sankrantiEngine.ts # Kite physics, golden stars, rival cuts & crows
│   │       └── onamEngine.ts   # 5-lane snake boat racing, lotus pickups, boosts & AI boats
│   ├── audio/
│   │   └── soundEngine.ts      # Procedural Web Audio chimes & celebration fanfare
│   ├── view/
│   │   ├── types.ts            # Unified renderer contract with ground picking
│   │   ├── index.ts            # WebGL2 / Canvas 2D factory
│   │   ├── backdrop3d.ts       # Perspective 3D festival mural gallery & parallax
│   │   ├── arcadeScene.ts      # Three.js 3D cityscapes, spectators, boats & bursts
│   │   └── fallback2d.ts       # Canvas 2D fallback renderer
│   └── ui/
│       ├── hud.ts              # Login screen, 4-game 3D boards, trial banner & modals
│       ├── icons.ts            # Layered 3D SVG festival emblems
│       ├── shareCard.ts        # Offscreen HTML5 Canvas celebratory PNG score card generator
│       └── styles.css          # Responsive luxury dark-gold festive UI
├── tests/
│   └── engines.test.ts         # 9 Vitest unit specs (login, trials, 4 engines, 120 Hz loop)
├── e2e/
│   └── arcade.e2e.ts           # Playwright E2E specs across desktop, mobile & fallback
└── docs/                       # Verified gameplay screenshots
```

---

## How to Play

1. **Enter Your Name on the Login Page**: Type your name cleanly into the arcade login card and click **Enter Four Festival Games** (`Change Name` is always available later).
2. **Pick Any of the Four 3D Festival Game Boards**:

| Festival Game | Guided Warm-up & Gameplay | Controls |
|---|---|---|
| **Holi — Colour Blast** | Practice popping `4` gentle balloons, then score combos (`1×`–`5×`) across moving targets & golden slow-motion orbs while avoiding dark balloons. | Click or Tap balloons |
| **Diwali — Light the Night** | Practice lighting `4` calm diyas, then tap dark unlit diyas on three temple terraces as wind gusts sweep across; tap Golden Diyas for chain cascades. | Click or Tap dark diyas |
| **Sankranti — Kite Clash** | Practice collecting `4` calm stars, then soar over painted rooftops to catch Golden Stars, ride Wind Auras, cut rival kites from above, and dodge crows. | `Arrow Keys`, `WASD`, Drag, or D-pad |
| **Onam — Boat Rush** | Practice gathering `4` river lotuses, then steer your 3D snake boat between lush palm banks, hit current boosts, avoid logs, and overtake 3 AI rival boats. | `← / →`, `A / D`, Drag, or Steer buttons |

3. **Share Your Score Card**: After each round finishes, click **Share Score Card** to preview your personalized festival score board and download it as a PNG card or copy the celebration text.

---

## How the 3D Backgrounds & City Worlds Change

- **Login & 4-Game Selection Screens**: `Backdrop3D` displays all four curved brass-framed 3D festival artworks floating behind the cards, spotlighting whichever festival board you hover.
- **Festival Play Transitions**:
  - **Holi Plaza**: Bright Gulal courtyard artwork behind market stalls and cheering city crowds.
  - **Diwali Palace Steps**: Illuminated twilight palace artwork behind 3 stepped diya tiers and lantern townsfolk.
  - **Sankranti Skyline**: Open sky vista sweeping above scrolling colorful rooftop houses and cheering kiters.
  - **Onam Backwaters**: Lush Kerala backwater floral art framing emerald river currents, palm trees, cheering villagers, and racing snake boats.

---

## Screenshots

| Festival Login Page | Four 3D Game Boards | Holi — Colour Blast |
|---|---|---|
| ![Login](docs/login.png) | ![Lobby](docs/opening.png) | ![Holi](docs/holi.png) |

| Diwali — Light the Night | Sankranti — Kite Clash | Onam — Boat Rush | Mobile (`360×800`) |
|---|---|---|---|
| ![Diwali](docs/diwali.png) | ![Sankranti](docs/sankranti.png) | ![Onam](docs/onam.png) | ![Mobile](docs/mobile.png) |

---

## Local Setup & Verification

```bash
npm ci        # Install dependencies cleanly
npm run dev   # Start Vite development server
npm test      # Run Vitest unit & 120 Hz engine tests (9 tests)
npm run build # Type-check with tsc --noEmit and build production bundle
npm run e2e   # Run Playwright desktop, mobile & Canvas 2D E2E tests (3 specs)
npm run preview
```

---

## Author & Credits
- **Developed by Bhargav Tanguturi**. See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) (MIT).
