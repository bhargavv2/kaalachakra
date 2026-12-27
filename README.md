# KAALACHAKRA

> **Playable Release**: [https://kaalachakra-chi.vercel.app](https://kaalachakra-chi.vercel.app)

![KAALACHAKRA Opening Courtyard](docs/opening.png)

**KAALACHAKRA** is a deterministic 3D temporal-echo puzzle game set in a quiet courtyard of memory. Record a Holi dancer painting a courtyard stencil, replay that movement while lighting a Diwali brass lamp, fly a Sankranti kite into the refracted beam, and row an Onam blossom boat across its reflection—uniting all four echoes for two continuous seconds to illuminate the central mandala.

---

## Festival Inspiration & Original Mechanic

Rather than treating seasonal festivals as decorative backdrops, KAALACHAKRA turns **interconnected elemental handoffs** into its core puzzle language:

| Festival Echo | Courtyard Station | Action | Elemental Handoff |
|---|---|---|---|
| **Holi** | West `(-3, 0)` | Walk west and hold the powder circle | Gulal stencil reveals the east crossing at `(2, 0)` |
| **Diwali** | East `(3, 0)` | Walk east and rotate the brass mirror (`E`) | Lamp beam refracts north to open `(0, -2)` |
| **Sankranti** | North `(0, -3)` | Walk north and extend the kite line (`E`) | Wind ribbon casts a shadow opening the south crossing at `(0, 2)` |
| **Onam** | South `(0, 3)` | Row south along the blossom water strip | Pookalam ripples unite all four stations for 2.0 seconds |

The four traditions—inspired by regional celebrations across India—remain culturally distinct while meeting in a fictional courtyard outside time.

---

## Gameplay Features & Controls

- **Interactive 3D Perspective Festival Gallery**: Four curved, brass-framed festival paintings (`public/backgrounds/`) respond with pointer-driven 3D parallax (`Backdrop3D`), clickable Title spotlight previews, and atmospheric drifting embers.
- **7×7 Sculpted Courtyard & Progressive Mandala**: Navigate a 39-cell sandstone courtyard with carved sanctum walls, garden pillars guarding gated crossings, and a central 4-quadrant mandala that illuminates live as each festival joins harmony.
- **Festival Offerings, Stars & Pure Puzzle Mastery**: Gather each festival’s two courtyard offerings before activating your station to earn 1–3 stars and persisted high scores, with an optional **Pure Puzzle (+20% Score)** mode that hides directional hints.
- **Live BFS Move Coach & 3D Waypoint Beacon**: Real-time shortest-path guidance (`← / → / ↑ / ↓`) highlights both the next courtyard tile in 3D and the recommended control button on screen in Guided mode.
- **Three-Chapter Open Campaign**: All three chapters are unlocked from the start so players can start with any season or progress sequentially:
  - **I • Powder and Flame** — Two roles (Holi, Diwali). Gather Gulal bowls and Golden Diyas across the courtyard and harmonize both stations.
  - **II • Turn the Light** — Three roles (Holi, Diwali, Sankranti). Introduces the rotatable brass mirror at the east station with dotted beam previews.
  - **III • Four Seasons at Once** — Four roles (Holi, Diwali, Sankranti, Onam). Combines offerings, mirror orientation, short vs. long kite-line shadow alignment, and full mandala illumination.

### Controls & Accessibility

| Action | Keyboard | Screen / Touch |
|---|---|---|
| Move | `WASD` or Arrow Keys | Directional pad (supports press-and-hold) |
| Wait (let echoes advance) | `.` (Period) | **Wait** button |
| Rotate Mirror / Extend Kite | `E` | **Rotate Mirror (E)** / **Extend Kite (E)** |
| Seal Echo & Rewind | `Space` | **Seal Echo** button (enabled at station) |
| Undo Last Echo | `Backspace` | **Undo** button |
| Restart Take | `R` | **Restart** button |
| Mute / Unmute Audio | `M` | **Mute** button |
| Pause / Resume | `Esc` | **Pause** / **Resume** button |

- **Recovery & Resilience**: Timeouts preserve all sealed echoes with instant Retry Take, Undo Last Echo, or Full Chapter Restart. Progress saves safely to `localStorage` (`kaalachakra:v1`) with corruption guards and private-browsing fallbacks.
- **Accessibility**: `>= 44px` touch targets clear of the central courtyard at both `360x800` and `1366x768`, `aria-live` instruction cues, keyboard focus trapping in dialogs, Reduced Motion mode (disables rewind sweeps and particle motion), Low Quality mode, and an automatic **Canvas 2D** fallback if WebGL2 is unavailable.

---

## System Architecture

```mermaid
flowchart LR
  Input["Keyboard / Pointer / Touch"] --> Controller["GameController (Fixed 60 Hz Loop)"]
  Controller -->|"Command every 10 ticks"| Step["Pure Simulation Engine (src/game/step.ts)"]
  Step -->|"Before-state snapshot"| Gates["Gate & Station Evaluation"]
  Step --> Tapes["Tape Recorder & Persistence (src/game/tapes.ts)"]
  Controller -->|"SimulationSnapshot + VisualEvents"| Scene["Three.js Courtyard / Canvas 2D Fallback"]
  Controller -->|"Audio triggers & role voices"| Audio["Web Audio SoundEngine"]
  Controller -->|"Reactive HUD state"| UI["Accessible HUD & Overlays"]
```

### Simulation Invariants
- **Fixed 60 Hz Determinism**: `requestAnimationFrame` accumulates elapsed frame deltas clamped to `100 ms` and steps `1/60 s` ticks (`1800` ticks / `180` command slots per 30-second take). Render frame rate (`30 fps`, `60 fps`, or `120 fps`) never alters simulation timing.
- **Snapshot Gate Resolution**: At every command boundary (`tick % 10 === 9`), all actors resolve simultaneously against the same `before` snapshot of station occupancy, mirror direction, and kite line state. Gates restrict entry only; echoes pass through one another freely.
- **Two-Second Harmony**: Completing a chapter requires all active roles to occupy their stations simultaneously for `120` consecutive ticks (`2.0 s`), resetting on any gap.

### Module Structure

```text
kaalachakra/
├── index.html                  # Application shell and metadata
├── public/favicon.svg          # Four-season mandala icon
├── src/
│   ├── main.ts                 # Lifecycle, resize, shortcut scoping, and RAF render driver
│   ├── game/
│   │   ├── state.ts            # Strongly typed domain state, coordinates, and constants
│   │   ├── levels.ts           # Chapter I–III definitions and festival metadata
│   │   ├── step.ts             # Pure deterministic step & gate logic (zero DOM/Three.js deps)
│   │   ├── tapes.ts            # Tape padding, sealing, arrival slots, and versioned storage
│   │   └── controller.ts       # Fixed-timestep loop, rewind playback, and input buffering
│   ├── audio/
│   │   └── soundEngine.ts      # Procedural Web Audio synthesizer and tactile SFX
│   ├── view/
│   │   ├── types.ts            # Renderer interface contract
│   │   ├── index.ts            # WebGL2 / Canvas 2D factory with graceful fallback
│   │   ├── backdrop3d.ts       # Perspective Three.js 3D festival mural gallery & parallax
│   │   ├── scene.ts            # Orthographic Three.js courtyard, architecture, and actors
│   │   ├── effects.ts          # Gulal particle pool, beam, kite ribbon, ripples, harmony ring
│   │   └── fallback2d.ts       # Canvas 2D courtyard renderer
│   └── ui/
│       ├── hud.ts              # Title, HUD, 30s timeline strip, touch dock, and modals
│       ├── icons.ts            # Layered 3D-styled inline SVG festival emblems
│       └── styles.css          # Minimal luminous theme and responsive layout
├── public/
│   ├── favicon.svg             # Four-season mandala icon
│   └── backgrounds/            # Festival mural paintings (Holi, Diwali, Sankranti, Onam)
├── tests/
│   └── simulation.test.ts      # Vitest deterministic engine, boundary, and resilience tests
├── e2e/
│   ├── start.e2e.ts            # Smoke start/pause contract test
│   └── campaign.e2e.ts         # Full 3-chapter keyboard playthrough and mobile layout tests
└── docs/                       # Verified gameplay screenshots
```

---

## Screenshots

| Landing & Chapter Select | Two-Echo Courtyard (Chapter I) |
|---|---|
| ![Opening screen](docs/opening.png) | ![Two echoes](docs/echoes.png) |

| Four-Season Harmony (Chapter III) | Finale Celebration | Mobile Portrait (`360x800`) |
|---|---|---|
| ![Chapter III](docs/chapter-three.png) | ![Finale](docs/finale.png) | ![Mobile view](docs/mobile.png) |

---

## Local Setup, Build & Verification

### Prerequisites
- Node.js `>= 22.12.0` (verified on Node `v26.5.0`)
- npm `>= 10`

### Commands

```bash
npm ci                 # Install dependencies from lockfile
npm run dev            # Start local Vite development server
npm test               # Run Vitest simulation & resilience suite (19 tests)
npm run build          # Type-check with tsc --noEmit and build production bundle
npm run e2e            # Run Playwright end-to-end tests against production preview
npm run preview        # Preview the production build locally
```

---

## Browser Compatibility & Credits
- **Tested Browsers**: Chromium (Desktop `1366x768` & Mobile `360x800` via Playwright) with WebGL2 enabled and forced Canvas 2D fallback verified.
- **Audio Behavior**: Starts cleanly on first user gesture and falls back silently if `AudioContext` is blocked or unsupported.
- **Attribution**: See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) (MIT).
