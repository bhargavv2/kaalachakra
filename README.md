# KAALACHAKRA

> **Playable Release**: [https://kaalachakra-chi.vercel.app](https://kaalachakra-chi.vercel.app)

![KAALACHAKRA Login Experience](docs/login.png)

**KAALACHAKRA — Festival City Arcade** is a smooth, elder-and-family-friendly 3D festival arcade built for both **laptop/desktop** and **mobile** play. Enter your name at login, choose Solo or **2–4 Player Local Multiplayer**, warm up with a bright **4-step Guided Practice Trial**, compete across four Indian celebrations—**Holi**, **Diwali**, **Makar Sankranti**, and **Onam**—at `120 Hz`, and download celebratory PNG Score / Winner Cards.

---

## System Architecture

```mermaid
flowchart LR
  Login["Player Login Page (src/ui/hud.ts)"] --> Lobby["4 Festival 3D Boards + 👥 Multiplayer (2–4)"]
  Lobby --> Trial["High-Contrast Guided Practice Trial (phase: trial)"]
  Trial -->|"4 hits / pickups"| Controller["ArcadeController (Fixed 120 Hz Loop)"]
  Controller --> Holi["holiEngine.ts"]
  Controller --> Diwali["diwaliEngine.ts"]
  Controller --> Sankranti["sankrantiEngine.ts"]
  Controller --> Onam["onamEngine.ts (3 Subway-Style Lanes)"]
  Controller --> Scene["ArcadeScene3D + Backdrop3D / Canvas 2D"]
  Controller --> Audio["Web Audio SoundEngine"]
  Controller --> MP["Multiplayer Winner Podium (mp_summary)"]
  Controller --> Share["Shareable PNG Score / Winner Card (shareCard.ts)"]
```

### Architecture Highlights & 100+ Concurrent User Scalability
- **Stateless Edge-Cached Architecture (`vercel.json`)**: All simulation (`120 Hz` physics), 3D rendering, audio synthesis, and PNG card generation execute client-side with immutable CDN cache headers (`Cache-Control: public, max-age=31536000, immutable`) on `/assets/*` and static festival backdrops, enabling **100+ simultaneous players** with zero server bottlenecks or WebSocket drift.
- **High-Hz Fixed-Timestep Engine (`120 Hz`)**: `ArcadeController` steps deterministic seeded festival engines every `1/120 s` (`MAX_FRAME_DT = 0.1 s`) for responsive motion across `60 Hz`, `120 Hz`, and `144 Hz` screens.
- **Cross-Device Practice Trial Visibility**: Both desktop (`1366×768`) and mobile (`360×800`) lock the 3D viewport below the high-contrast gold-bordered Practice Warm-up banner (and above mobile touch controls) so every age group sees the guidance clearly.
- **Dual WebGL2 + Canvas 2D Rendering**: `Backdrop3D` renders the 3D festival mural panorama behind `ArcadeScene3D` (animated city crowds, palace terraces, scrolling rooftops, and 3-lane backwaters), falling back cleanly to `Fallback2DRenderer` if WebGL2 is unavailable.

### Repository Structure

```text
kaalachakra/
├── index.html                  # Document shell and viewport setup
├── package.json                # Scripts (dev, test, build, e2e) and dependencies
├── vercel.json                 # Global CDN immutable asset caching for 100+ concurrent users
├── tsconfig.json               # Strict TypeScript compiler options
├── vite.config.ts              # Vite bundler setup
├── playwright.config.ts        # Cross-viewport Playwright E2E configuration
├── LICENSE                     # MIT License
├── CREDITS.md                  # Cultural inspirations & attributions
├── README.md                   # System architecture, gameplay guide & setup
├── public/
│   ├── favicon.svg             # Four-season mandala icon
│   └── backgrounds/            # 16:9 festival backdrop murals (holi, diwali, sankranti, onam) + app-icon.jpg
├── src/
│   ├── main.ts                 # App lifecycle, pointer raycasting, swipe thresholds & keyboard routing
│   ├── game/
│   │   ├── types.ts            # Unified state schema, multiplayer standings, 120 Hz constants & RNG
│   │   ├── storage.ts          # Safe versioned persistence (kaalachakra:v3)
│   │   ├── arcadeController.ts # Login, Solo/Multiplayer turns, 4-move trial, 120 Hz loop & scores
│   │   └── engines/
│   │       ├── holiEngine.ts   # Moving balloons, combo streaks, slow-mo & mud decoys
│   │       ├── diwaliEngine.ts # 12 palace diyas, night gusts, Golden chain waves & All-12 Maha Jackpot
│   │       ├── sankrantiEngine.ts # Easy Left/Right kite gliding, SPACE Manja Slash, stars & flapping crows
│   │       └── onamEngine.ts   # Subway-Surfers 3-lane snake boat racing, lotuses, boosts & AI boats
│   ├── audio/
│   │   └── soundEngine.ts      # Procedural Web Audio chimes & celebration fanfare
│   ├── view/
│   │   ├── types.ts            # Unified renderer contract with ground picking
│   │   ├── index.ts            # WebGL2 / Canvas 2D factory
│   │   ├── backdrop3d.ts       # Perspective 3D festival mural gallery & parallax
│   │   ├── arcadeScene.ts      # Three.js 3D cityscapes, spectators, 3-lane dividers & bursts
│   │   └── fallback2d.ts       # Canvas 2D fallback renderer
│   └── ui/
│       ├── hud.ts              # Login screen, 4-game 3D boards, Multiplayer modal, trial banner & podium
│       ├── icons.ts            # Layered 3D SVG festival emblems
│       ├── shareCard.ts        # Offscreen HTML5 Canvas celebratory PNG score & winner card generator
│       └── styles.css          # Responsive laptop + mobile luxury dark-gold festive UI
├── tests/
│   └── engines.test.ts         # Vitest unit specs (login, trials, 4 engines, 3-lane Onam, multiplayer)
├── e2e/
│   └── arcade.e2e.ts           # Playwright E2E specs across desktop, mobile & Canvas 2D fallback
└── docs/                       # Verified gameplay & responsive screenshots
```

---

## How to Play

1. **Enter Your Name on the Login Page**: Type your name and click **Enter Four Festival Games** (`Change Name` lets another family member sign in anytime).
2. **Solo Quick Play or Local Multiplayer (2–4 Players)**:
   - Click **Play `<Festival>`** on any 3D board for instant solo play, OR click **👥 Multiplayer (2–4)** in the lobby header to pick 2–4 players and race turn-by-turn on the exact same seeded track up to the **Multiplayer Winner Podium**.
3. **4-Step Guided Warm-up Practice**: Every match opens with a bright gold-bordered Practice Trial banner showing the exact control on both laptop and phone before starting the live **30-second high-intensity countdown** (`Skip Practice` is always available).
4. **Addictive 2× Fever Rush & Live Record Chasing**: Reach a `4×` combo streak—or hit the **final 8 seconds** of any round—to ignite **🔥 2× FEVER**, doubling all points alongside ascending musical chimes, 3D chain splashes/jackpots, subtle impact shake, floating `+pts` popups, and a live **Best Score** tracker.

| Festival Game | Guided Warm-up & Gameplay | Controls |
|---|---|---|
| **Holi — Colour Blast** | Practice popping `4` bright balloons, then score combos (`1×`–`5×`) across moving targets & golden slow-motion orbs while avoiding mud decoys. | Click or Tap balloons |
| **Diwali — Light the Night** | Practice lighting `4` calm diyas, then tap dark unlit diyas across three palace steps before wind gusts extinguish flames; Golden Diyas ignite neighbors in chain waves, and lighting all `12/12` triggers a Maha Jackpot (`+300`)! | Click or Tap dark diyas |
| **Sankranti — Kite Clash** | Simple single-plane steering (**no Up/Down**): glide Left/Right to catch spinning 3D Golden Stars & cyan Turbo Rings, weave past flapping crows, and hit **`SPACE`** to slice rival kites cleanly (`Kai Po Che!` resets Slash cooldown!). | `← / →`, `A / D`, Drag + **`SPACE` Slash** |
| **Onam — Boat Rush** | **Subway-Surfers-style 3 Lanes (`Left` · `Middle` · `Right`)**: Each click/key shifts strictly one lane at a time (`Middle → Right → Middle → Left`). Collect lotus blossoms, ride blue currents, dodge logs, and overtake 3 AI snake boats. | `← / →`, `A / D`, Left/Right Buttons, or Swipe |

4. **Share Your Score or Winner Card**: After a round or Multiplayer Podium finishes, click **Share Score Card** / **Share Winner Card** to download a styled PNG card or copy celebration text.

---

## How the 3D Backgrounds & City Worlds Change

- **Login, Lobby & Winner Podium**: `Backdrop3D` displays all four curved brass-framed 3D festival artworks floating behind the cards, spotlighting whichever festival board you hover.
- **Festival Play Transitions**:
  - **Holi Plaza**: Bright Gulal courtyard artwork behind market stalls and cheering city crowds.
  - **Diwali Palace Steps**: Illuminated twilight palace artwork behind 3 stepped diya tiers and lantern townsfolk.
  - **Sankranti Skyline**: Open sky vista sweeping above scrolling colorful rooftop houses and cheering kiters.
  - **Onam Backwaters**: Lush Kerala backwater floral art framing three gold-marked river lanes, palm trees, cheering villagers, and racing snake boats.

---

## Screenshots

| Four 3D Game Boards | Laptop Practice Warm-up (`1366×768`) | Onam 3-Lane Race | Mobile (`360×800`) |
|---|---|---|---|
| ![Lobby](docs/opening.png) | ![Laptop Trial](docs/trial-laptop.png) | ![Onam](docs/onam.png) | ![Mobile](docs/mobile.png) |

| Holi — Colour Blast | Diwali — Light the Night | Sankranti — Kite Clash | Login Screen |
|---|---|---|---|
| ![Holi](docs/holi.png) | ![Diwali](docs/diwali.png) | ![Sankranti](docs/sankranti.png) | ![Login](docs/login.png) |

---

## Local Setup & Verification

```bash
npm ci        # Install dependencies cleanly
npm run dev   # Start Vite development server
npm test      # Run Vitest unit & engine tests
npm run build # Type-check with tsc --noEmit and build production bundle
npm run e2e   # Run Playwright desktop, mobile & Canvas 2D E2E tests
npm run preview
```

---

## Author & Credits
- **Developed by Bhargav Tanguturi**. See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) (MIT).
