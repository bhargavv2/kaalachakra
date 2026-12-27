import type { RoleId } from "../game/state.ts";

const motifs: Record<RoleId | "crest", string> = {
  holi: '<path d="M12 3C9 7 5 9 5 14a7 7 0 0 0 14 0c0-5-4-7-7-11Z"/><path d="m8 15 3 3 5-6"/>',
  diwali:
    '<path d="M3 14h18c-1 5-4 7-9 7s-8-2-9-7Z"/><path d="M12 3c-5 5-3 8 0 8s5-3 0-8Z"/>',
  sankranti:
    '<path d="m12 2 8 8-8 8-8-8 8-8Zm0 0v16M4 10h16M12 18c-5 2 5 3 0 5"/>',
  onam: '<path d="M12 4c-5 4-5 8 0 13 5-5 5-9 0-13Z"/><path d="M12 18C5 18 2 13 3 8c5 0 8 4 9 10Zm0 0c7 0 10-5 9-10-5 0-8 4-9 10ZM4 21h16"/>',
  crest:
    '<circle cx="12" cy="12" r="9"/><path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z"/><circle cx="12" cy="12" r="2"/>',
};

export function icon(name: RoleId | "crest"): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${motifs[name]}</svg>`;
}
