import { GAME_CATALOG, type RoundResult } from '../game/types.ts';

/**
 * Generates an attractive high-DPI shareable festival score card PNG on an offscreen canvas.
 */
export function renderShareCardDataUrl(result: RoundResult): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const cat = GAME_CATALOG[result.gameId];

    // Deep luxury dark backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 960, 540);
    bgGrad.addColorStop(0, '#181429');
    bgGrad.addColorStop(0.5, '#251a3d');
    bgGrad.addColorStop(1, '#121320');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 960, 540);

    // Subtle festive glow orb behind score
    const glow = ctx.createRadialGradient(480, 260, 20, 480, 260, 320);
    glow.addColorStop(0, `${cat.accentHex}55`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 960, 540);

    // Outer & inner golden borders
    ctx.strokeStyle = '#ffd479';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 912, 492);
    ctx.strokeStyle = 'rgba(255, 212, 121, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(36, 36, 888, 468);

    // Header text
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd479';
    ctx.font = 'bold 18px Inter, sans-serif';
    ctx.fillText('KAALACHAKRA  ·  FESTIVAL CITY ARCADE', 480, 82);

    ctx.fillStyle = cat.accentHex;
    ctx.font = 'bold 34px Inter, sans-serif';
    ctx.fillText(`${cat.name.toUpperCase()} — ${cat.subtitle.toUpperCase()}`, 480, 134);

    // Player Name Badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(310, 160, 340, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#fff6df';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(`Player: ${result.playerName}`, 480, 189);

    // Giant Score
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 84px Inter, sans-serif';
    ctx.fillText(`${result.score}`, 480, 298);
    ctx.fillStyle = '#ffd479';
    ctx.font = 'bold 18px Inter, sans-serif';
    ctx.fillText('TOTAL POINTS', 480, 328);

    // Stars
    const starStr = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '44px Inter, sans-serif';
    ctx.fillText(starStr, 480, 386);

    // Summary details
    ctx.fillStyle = '#d9d2e3';
    ctx.font = '500 20px Inter, sans-serif';
    ctx.fillText(result.detailLabel, 480, 434);

    // Author footer
    ctx.fillStyle = 'rgba(255, 212, 121, 0.72)';
    ctx.font = '500 14px Inter, sans-serif';
    ctx.fillText('Developed by Bhargav Tanguturi', 480, 482);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
