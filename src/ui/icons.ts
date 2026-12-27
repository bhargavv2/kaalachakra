import type { GameId } from "../game/types.ts";

const ICONS: Record<GameId | "crest", string> = {
  holi: `<svg viewBox="0 0 28 28" aria-hidden="true"><defs><radialGradient id="h3" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#ff9cd2"/><stop offset="55%" stop-color="#f43f8e"/><stop offset="100%" stop-color="#9d174d"/></radialGradient></defs><path d="M14 3.2c5.4 5.9 8.2 10.6 8.2 14.2a8.2 8.2 0 1 1-16.4 0c0-3.6 2.8-8.3 8.2-14.2z" fill="url(#h3)" stroke="#ffd6ec" stroke-width="1.2"/><circle cx="11.2" cy="14.5" r="2.1" fill="#fff3c4" opacity=".85"/><circle cx="17.2" cy="18.2" r="1.4" fill="#38bdf8"/></svg>`,
  diwali: `<svg viewBox="0 0 28 28" aria-hidden="true"><defs><linearGradient id="d3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#92400e"/></linearGradient></defs><path d="M14 3.5c2.8 3.2 4 5.5 4 7.3a4 4 0 1 1-8 0c0-1.8 1.2-4.1 4-7.3z" fill="#fff3b0" stroke="#f59e0b" stroke-width="1"/><path d="M4.5 16.5h19c-.9 4.5-4.8 7.5-9.5 7.5s-8.6-3-9.5-7.5z" fill="url(#d3)" stroke="#fef08a" stroke-width="1.1"/></svg>`,
  sankranti: `<svg viewBox="0 0 28 28" aria-hidden="true"><defs><linearGradient id="s3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7dd3fc"/><stop offset="60%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#0369a1"/></linearGradient></defs><path d="M14 2.8 23.5 12 14 21.2 4.5 12Z" fill="url(#s3)" stroke="#fef08a" stroke-width="1.2"/><path d="M14 2.8v18.4M4.5 12h19" stroke="#ffe082" stroke-width="1"/><path d="M14 21.2c2.2 1.8 2.2 3.4 0 5.3" fill="none" stroke="#f472b6" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  onam: `<svg viewBox="0 0 28 28" aria-hidden="true"><defs><radialGradient id="o3" cx="50%" cy="40%" r="65%"><stop offset="0%" stop-color="#a7f3d0"/><stop offset="65%" stop-color="#10b981"/><stop offset="100%" stop-color="#065f46"/></radialGradient></defs><path d="M14 5c2.6 4.1 3.7 7.9 3.2 11.4A4.5 4.5 0 0 1 14 19a4.5 4.5 0 0 1-3.2-2.6C10.3 12.9 11.4 9.1 14 5z" fill="url(#o3)" stroke="#fef08a" stroke-width="1.1"/><path d="M4.2 16c3.8-.5 6.8 1.2 8.4 4.2-4 .8-7-.7-8.4-4.2zM23.8 16c-3.8-.5-6.8 1.2-8.4 4.2 4 .8 7-.7 8.4-4.2z" fill="#34d399" stroke="#d1fae5" stroke-width=".9"/><path d="M5.5 22.8c4.8-1.5 12.2-1.5 17 0" fill="none" stroke="#fbbf24" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  crest: `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-opacity=".5"/><path d="M20 4 23.8 16.2 36 20 23.8 23.8 20 36 16.2 23.8 4 20 16.2 16.2Z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="20" cy="20" r="3.4" fill="currentColor"/></svg>`,
};

const OBJECTS_3D: Record<GameId, string> = {
  holi: `<svg viewBox="0 0 72 64" class="obj3d obj-holi" aria-hidden="true">
    <defs>
      <linearGradient id="thali" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="55%" stop-color="#d97706"/><stop offset="100%" stop-color="#78350f"/></linearGradient>
      <radialGradient id="gPink" cx="38%" cy="30%" r="65%"><stop offset="0%" stop-color="#fbcfe8"/><stop offset="55%" stop-color="#ec4899"/><stop offset="100%" stop-color="#9d174d"/></radialGradient>
      <radialGradient id="gGold" cx="38%" cy="30%" r="65%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></radialGradient>
      <radialGradient id="gCyan" cx="38%" cy="30%" r="65%"><stop offset="0%" stop-color="#cffafe"/><stop offset="55%" stop-color="#06b6d4"/><stop offset="100%" stop-color="#155e75"/></radialGradient>
    </defs>
    <ellipse cx="36" cy="49" rx="28" ry="9" fill="#0f0c18" opacity=".28"/>
    <ellipse cx="36" cy="43" rx="27" ry="11" fill="url(#thali)" stroke="#fef3c7" stroke-width="1.4"/>
    <ellipse cx="36" cy="41.5" rx="22.5" ry="8" fill="#92400e" opacity=".45"/>
    <path d="M16 40c2-11 9-16 12-16s9 5 11 16z" fill="url(#gPink)"/>
    <path d="M31 41c2-13 9-19 12-19s9 6 11 19z" fill="url(#gGold)"/>
    <path d="M23 44c2-10 8-14 11-14s8 4 10 14z" fill="url(#gCyan)"/>
    <circle cx="15" cy="18" r="3.2" fill="#f43f8e"/><circle cx="53" cy="14" r="2.6" fill="#38bdf8"/><circle cx="38" cy="11" r="2.8" fill="#fbbf24"/><circle cx="26" cy="13" r="1.8" fill="#a855f7"/>
  </svg>`,
  diwali: `<svg viewBox="0 0 72 64" class="obj3d obj-diwali" aria-hidden="true">
    <defs>
      <linearGradient id="brass3d" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="48%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#78350f"/></linearGradient>
      <radialGradient id="flameGlow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fef08a" stop-opacity=".95"/><stop offset="60%" stop-color="#f59e0b" stop-opacity=".4"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="36" cy="22" r="20" fill="url(#flameGlow)" class="diya-glow"/>
    <ellipse cx="36" cy="53" rx="23" ry="7" fill="#0f0c18" opacity=".28"/>
    <path d="M26 48h20l-3 5H29z" fill="url(#brass3d)"/>
    <path d="M12 37c4 9 14 13 24 13s20-4 24-13c-9-2-15-5-24-5s-15 3-24 5z" fill="url(#brass3d)" stroke="#fef3c7" stroke-width="1.2"/>
    <ellipse cx="36" cy="37" rx="18" ry="4.5" fill="#92400e"/>
    <path d="M36 9c6 8 9 14 9 19a9 9 0 1 1-18 0c0-5 3-11 9-19z" fill="#fb923c" class="diya-flame"/>
    <path d="M36 15c3.5 5 5.2 8.8 5.2 12a5.2 5.2 0 1 1-10.4 0c0-3.2 1.7-7 5.2-12z" fill="#fef08a"/>
  </svg>`,
  sankranti: `<svg viewBox="0 0 72 64" class="obj3d obj-sankranti" aria-hidden="true">
    <defs>
      <linearGradient id="kiteA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#bae6fd"/><stop offset="55%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#0369a1"/></linearGradient>
      <linearGradient id="kiteB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="65%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient>
    </defs>
    <path d="M34 40c5 4 4 10-3 14s-6 6-1 8" fill="none" stroke="#f43f8e" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M35 8 54 24 35 42 16 24Z" fill="url(#kiteA)" stroke="#fef3c7" stroke-width="1.3"/>
    <path d="M35 8 54 24 35 24Z" fill="url(#kiteB)" opacity=".92"/>
    <path d="M35 8v34M16 24h38" stroke="#fef08a" stroke-width="1.1"/>
    <g transform="translate(50,40)">
      <rect x="0" y="3" width="14" height="14" rx="3" fill="#b45309" stroke="#fde68a" stroke-width="1"/>
      <rect x="-2" y="1" width="18" height="3.5" rx="1.5" fill="#fbbf24"/>
      <rect x="-2" y="15.5" width="18" height="3.5" rx="1.5" fill="#fbbf24"/>
    </g>
  </svg>`,
  onam: `<svg viewBox="0 0 72 64" class="obj3d obj-onam" aria-hidden="true">
    <defs>
      <radialGradient id="pookalam" cx="50%" cy="45%" r="55%"><stop offset="0%" stop-color="#fef08a"/><stop offset="45%" stop-color="#f59e0b"/><stop offset="80%" stop-color="#ec4899"/><stop offset="100%" stop-color="#059669"/></radialGradient>
      <linearGradient id="boatWood" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#78350f"/><stop offset="50%" stop-color="#d97706"/><stop offset="100%" stop-color="#fef08a"/></linearGradient>
    </defs>
    <ellipse cx="36" cy="30" rx="22" ry="15" fill="url(#pookalam)" stroke="#fde68a" stroke-width="1.4"/>
    <circle cx="36" cy="30" r="9" fill="#34d399" stroke="#fef08a" stroke-width="1.2"/>
    <circle cx="36" cy="30" r="4" fill="#fef08a"/>
    <path d="M12 45c10 7 38 7 48 0l4-6c-14 4-40 4-56 0z" fill="url(#boatWood)" stroke="#fef3c7" stroke-width="1.1"/>
    <path d="M10 54c10-2.5 17 2 26 0s16-2.5 26 0" fill="none" stroke="#5eead4" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
};

export const icon = (name: GameId | "crest"): string => ICONS[name];
export const festivalObject3D = (game: GameId): string => OBJECTS_3D[game];
