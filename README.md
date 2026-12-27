# KAALACHAKRA

> **Playable Release**: [https://kaalachakra-chi.vercel.app](https://kaalachakra-chi.vercel.app)

![KAALACHAKRA Opening Courtyard](docs/opening.png)

**KAALACHAKRA** is a deterministic 3D temporal-echo puzzle game set in a quiet courtyard of memory. Record a Holi dancer painting a courtyard stencil, replay that movement while lighting a Diwali brass lamp, fly a Sankranti kite into the refracted beam, and row an Onam blossom boat across its reflection—uniting all four echoes for two continuous seconds to illuminate the central mandala.

---

## System Architecture

```mermaid
flowchart LR
  Input["Keyboard / Pointer / Touch"] --> Controller["GameController (Fixed 60 Hz Loop)"]
  Controller -->|"Command every 10 ticks"| Step["Pure Simulation Engine (src/game/step.ts)"]
  Step -->|"Before-state snapshot"| Gates["Gate & Station Evaluation"]
  Step --> Tapes["Tape Recorder & Persistence (src/game/tapes.ts)"]
  Step --> BFS["BFS Path Coach (src/game/levels.ts)"]
  Controller -->|"SimulationSnapshot + VisualEvents"| Scene["Three.js Courtyard + Backdrop3D / Canvas 2D Fallback"]
  Controller -->|"Audio triggers & role voices"| Audio["Web Audio SoundEngine"]
  Controller -->|"Reactive HUD state"| UI["Accessible HUD, Briefing & Controls"]
```

### Simulation & Rendering Invariants
- **Fixed 60 Hz Determinism**: `requestAnimationFrame` accumulates frame deltas clamped to `100 ms` and steps `1/60 s` ticks (`3600` ticks / `360` command slots per **60-second** take). Frame rate (`30 fps`, `60 fps`, or `120 fps`) never alters puzzle timing.
- **Snapshot Gate Resolution**: At every command boundary (`tick % 10 === 9`), all roles resolve simultaneously against the same `before` snapshot of station occupancy, mirror orientation, and kite-line state. Locked gates block entry only; echoes pass through one another freely.
- **Dual-Stage WebGL2 Pipeline + Graceful Fallback**: A perspective Three.js gallery (`Backdrop3D`) renders behind a transparent orthographic Three.js courtyard (`CourtyardScene`) on desktop and mobile. If WebGL2 is unavailable, the view drops cleanly to **Canvas 2D** + **CSS 3D** perspective layers without reloading.
- **Two-Second Harmony**: Completing any chapter requires every active role in that chapter to occupy its illuminated festival station simultaneously for `120` consecutive ticks (`2.0 s`), resetting immediately if an actor steps off.

### Repository & Module Organization

```text
kaalachakra/
├── index.html                  # Application shell and document metadata
├── package.json                # Dependencies and npm scripts (dev, test, build, e2e)
├── tsconfig.json               # Strict TypeScript compiler configuration
├── vite.config.ts              # Vite bundler and static asset pipeline
├── playwright.config.ts        # End-to-end Playwright runner configuration
├── LICENSE                     # MIT License
├── CREDITS.md                  # Cultural inspirations and technical attributions
├── README.md                   # Project architecture, guide, and documentation
├── public/
│   ├── favicon.svg             # Four-season mandala icon
│   └── backgrounds/            # 16:9 festival backdrop artwork (holi, diwali, sankranti, onam)
├── src/
│   ├── main.ts                 # App lifecycle, resize handling, scoped shortcuts, RAF loop
│   ├── game/
│   │   ├── state.ts            # Typed simulation state, grid constants, events, and save schema
│   │   ├── levels.ts           # Chapters I–III, festival metadata, and BFS shortest-path planner
│   │   ├── step.ts             # Pure deterministic step, relic collection, and gate logic
│   │   ├── tapes.ts            # Echo tape padding, sealing, arrival slots, kaalachakra:v1 save
│   │   └── controller.ts       # Fixed-timestep loop, rewind playback, and input buffering
│   ├── audio/
│   │   └── soundEngine.ts      # Procedural Web Audio synthesizer and tactile festival SFX
│   ├── view/
│   │   ├── types.ts            # Renderer interface contract
│   │   ├── index.ts            # WebGL2 / Canvas 2D factory with automatic fallback
│   │   ├── backdrop3d.ts       # Perspective Three.js 3D curved mural gallery & parallax
│   │   ├── scene.ts            # Orthographic Three.js 7x7 courtyard, pillars, and dancers
│   │   ├── effects.ts          # 3D path arrows, relic pools, mirror beam, kites, ripples, embers
│   │   └── fallback2d.ts       # Canvas 2D courtyard renderer
│   └── ui/
│       ├── hud.ts              # Title selector, Continue briefing, 60s timeline, dock, modals
│       ├── icons.ts            # Layered 3D-styled SVG festival emblems and UI icons
│       └── styles.css          # Responsive luminous glass UI and accessible focus states
├── tests/
│   └── simulation.test.ts      # 19 Vitest engine, BFS coach, timer, and storage resilience tests
├── e2e/
│   ├── start.e2e.ts            # Start briefing, Continue gate, and pause smoke verification
│   └── campaign.e2e.ts         # Full 3-chapter campaign, Sankranti, mobile & WebGL2 fallback E2E
└── docs/                       # Verified desktop and mobile gameplay screenshots
```

---

## How to Play

1. **Choose a Season & Chapter on the Title Screen**:
   - All three chapters (`I`, `II`, and `III`) are unlocked from launch.
   - Clicking a festival's 3D emblem (`Holi`, `Diwali`, `Sankranti`, or `Onam`) spotlights its 3D gallery card and reveals its role lore—selecting **Sankranti** jumps straight to Chapter II, and selecting **Onam** jumps to Chapter III.
   - Choose **Guided** (default shortest-path arrows) or toggle it off for **Pure Puzzle (+20% Score bonus)**.
2. **Preview Courtyard Arrows & Click `Continue`**:
   - Pressing **Begin** opens the 3D courtyard with the **60.0s countdown paused** so you can inspect the golden floor arrows pointing toward your first target column and the pulsing directional key in the dock.
   - Click **`Continue`** to start the 60-second timer and take control.
3. **Gather Festival Offerings & Seal Your Echo**:
   - Move around the carved 7×7 pillars (`WASD`, Arrow Keys, or tap/hold the D-Pad; press `.` to Wait a beat).
   - Collect both offerings for the active festival before stepping onto its station plinth.
   - On **Diwali** (`E`: Rotate Mirror North in Chapters II–III) and **Sankranti** (`E`: Extend Kite Line in Chapter III), activate the mechanism before **Seal Echo (`Space`)** unlocks so later roles can cross locked gates.
4. **Rewind, Layer Echoes & Hold 2-Second Harmony**:
   - Pressing `Space` records your path (`SealedTape`), rewinds time to `0s`, and lets your next festival play alongside your replayed echoes.
   - Once the chapter's final role reaches its plinth while all earlier echoes occupy theirs simultaneously for **2.0 seconds**, the central mandala illuminates and awards **1–3 stars** plus your **Resonance Score**.

### Controls & Shortcuts

| Action | Keyboard | Screen / Touch |
|---|---|---|
| Move | `WASD` or Arrow Keys | Directional pad (supports press-and-hold) |
| Start After Preview | `Enter` or Click | **Continue** button |
| Wait (let echoes advance) | `.` (Period) | **Wait** button |
| Rotate Mirror / Extend Kite | `E` | **Rotate Mirror (E)** / **Extend Kite (E)** |
| Seal Echo & Rewind | `Space` | **Seal Echo** button (unlocks when ready at station) |
| Undo Last Echo | `Backspace` | **Undo** button |
| Restart Take | `R` | **Restart** button |
| Mute / Unmute Audio | `M` | **Mute** button |
| Pause / Resume | `Esc` | **Pause** / **Resume** button |

---

## How the 3D Backgrounds & Courtyard Change Level After Level

Rather than static wallpapers, `Backdrop3D` (`src/view/backdrop3d.ts`) and `CourtyardScene` (`src/view/scene.ts`) dynamically transform lighting, 3D backdrop geometry, props, and soundtrack voices across every screen, chapter, and active festival:

| Screen / Progression State | 3D Backdrop Gallery (`Backdrop3D`) | Courtyard Lighting, Mandala & Props |
|---|---|---|
| **Title & Finale Screens** | All **4** curved, brass-trimmed 3D paintings (`holi`, `diwali`, `sankranti`, `onam`) float in an angled panoramic gallery with pointer-driven 3D camera orbit and drifting colored embers. Clicking a festival tile brings that mural forward with an emissive halo. | Central 4-quadrant mandala reflects completed chapters (`Finale` lights and rotates all 4 quadrants continuously with a celebratory particle burst). |
| **Chapter I • Powder and Flame** | Transitions smoothly into a full-viewport curved 3D backdrop matching the active role: warm magenta/gold gulal courtyard during **Holi**, transitioning to lantern-lit stone archways during **Diwali**. | Introduces the west gulal brazier + pichkari cannons and east lamp prism; collecting offerings lights each dancer's matching mandala quadrant as they lock onto stations. |
| **Chapter II • Turn the Light** | Cycles **Holi → Diwali → Sankranti**, sweeping in the **Sankranti** winter kite skyline (`sankranti.jpg`) when the third echo begins. | Adds spinning firki spools and northern kites; Diwali rotates the brass mirror north (`E`) to project a dual-layer light beam opening North Gate `(0, -2)`. |
| **Chapter III • Four Seasons at Once** | Cycles all four full-bleed 3D paintings (**Holi → Diwali → Sankranti → Onam**), culminating in the emerald-and-gold **Onam** Pookalam lagoon mural (`onam.jpg`). | Unlocks the shimmering south lotus water strip, rising wave crests, instanced Pookalam petals, and all three synchronized elemental gates before the 2-second four-quadrant mandala bloom. |

---

## Festival Inspiration & Elemental Mechanics

| Festival Echo | Courtyard Station | Signature Offerings | Elemental Handoff |
|---|---|---|---|
| **Holi** | West Brazier `(-3, 0)` | 2× Gulal Bowls | Ignites powder stencil rings that unlock the **East Gate `(2, 0)`** |
| **Diwali** | East Prism `(3, 0)` | 2× Golden Diyas | Rotates the brass prism North (`E`) to refract light opening **North Gate `(0, -2)`** |
| **Sankranti** | North Pavilion `(0, -3)` | 2× Firki Spools | Extends the kite line (`E`) to cast a wind shadow opening **South Gate `(0, 2)`** |
| **Onam** | South Landing `(0, 3)` | 2× Lotus Blossoms | Rows across the lotus canal to trigger concentric ripples and **2.0s Harmony** |

---

## Gameplay Highlights & Accessibility

- **Live BFS Column Arrows & Move Coach**: Computes real-time shortest walkable paths (`computeNextMovePlan`) around pillars and gates, projecting animated 3D arrow chevrons along courtyard tiles plus glowing UI button cues—or turn **Guided** off for a **Pure Puzzle (+20% score)** challenge.
- **Forgiving 60-Second Takes & Recovery**: Running out of time preserves all sealed echoes with one-click **Retry Take**, **Undo Last Echo**, or **Restart Chapter**. Best stars and high scores persist safely under `localStorage` (`kaalachakra:v1`) with strict schema validation and private-browsing guards.
- **Responsive & Accessible UX**: Touch targets `>= 44 px` keep the central courtyard clear on both portrait mobile (`360×800`) and desktop (`1366×768`), paired with `aria-live` status announcements, keyboard focus trapping in modals, **Reduced Motion** mode, **Low Quality** mode, and silent **AudioContext** fallback.

---

## Screenshots

| Landing & 3D Festival Gallery | Two-Echo Courtyard (Chapter I) |
|---|---|
| ![Opening screen](docs/opening.png) | ![Two echoes](docs/echoes.png) |

| Four-Season Harmony (Chapter III) | Finale Celebration | Mobile Portrait (`360×800`) |
|---|---|---|
| ![Chapter III](docs/chapter-three.png) | ![Finale](docs/finale.png) | ![Mobile view](docs/mobile.png) |

---

## Local Setup, Build & Verification

### Prerequisites
- Node.js `>= 22.12.0` (verified on Node `v26.5.0`)
- npm `>= 10`

### Commands

```bash
npm ci                 # Install dependencies from package-lock.json
npm run dev            # Start local Vite development server
npm test               # Run Vitest deterministic engine & resilience suite (19 tests)
npm run build          # Type-check with tsc --noEmit and build production bundle
npm run e2e            # Run Playwright end-to-end suite against production preview (4 specs)
npm run preview        # Preview the production bundle locally
```

---

## Browser Compatibility & Credits
- **Verified Targets**: Desktop Chromium (`1366×768`) and Mobile Chromium (`360×800`) with WebGL2 enabled as well as forced Canvas 2D fallback (`getContext('webgl2') -> null`) and blocked storage modes.
- **Attribution & License**: See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) (MIT).
