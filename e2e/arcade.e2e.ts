import { expect, test } from '@playwright/test';

test.describe('KAALACHAKRA — Festival City Arcade', () => {
  test('Login flow, 4 festival 3D boards, clear Laptop Trial Banner, Onam 3-lane switching, and Multiplayer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');

    // 1. Login with name + verify uploaded KAALACHAKRA app icon renders
    await expect(page.locator('.login-app-icon')).toBeVisible();
    await page.screenshot({ path: 'docs/login.png' });
    await page.fill('[data-input="login-name"]', 'Aarav');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.boards-grid');

    await expect(page.locator('[data-game-card]')).toHaveCount(4);
    await expect(page.locator('[data-action="open-mp"]')).toBeVisible();
    await expect(page.locator('body')).toContainText('Developed by Bhargav Tanguturi');
    await page.screenshot({ path: 'docs/opening.png' });

    // 2. Verify Laptop Trial Banner is clearly visible inside 1366x768 viewport
    await page.click('[data-action="play-holi"]');
    const banner = page.locator('.trial-banner');
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.y).toBeGreaterThanOrEqual(72);
    expect(box!.y + box!.height).toBeLessThanOrEqual(768);
    expect(box!.width).toBeGreaterThan(280);
    await page.screenshot({ path: 'docs/trial-laptop.png' });

    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('[data-stat="timer"]')).not.toHaveText('Practice');
    const timerVal = parseFloat((await page.locator('[data-stat="timer"]').textContent()) ?? '99');
    expect(timerVal).toBeLessThanOrEqual(30);

    const canvasBox = await page.locator('.canvas-stage').boundingBox();
    expect(canvasBox).toBeTruthy();
    await page.mouse.click(canvasBox!.x + canvasBox!.width * 0.5, canvasBox!.y + canvasBox!.height * 0.5);

    // 3. Onam 3-Lane Subway Surfers single-step steering
    await page.click('[data-action="lobby"]');
    await page.click('[data-action="play-onam"]');
    await expect(page.locator('.trial-banner')).toBeVisible();
    await page.click('[data-action="skip-trial"]');

    await expect(page.locator('[data-stat="extra"]')).toHaveText('Middle');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-stat="extra"]')).toHaveText('Right');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-stat="extra"]')).toHaveText('Middle');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-stat="extra"]')).toHaveText('Left');
    await page.screenshot({ path: 'docs/onam.png' });

    // 4. Local Multiplayer (2-4 Players) setup and start
    await page.click('[data-action="lobby"]');
    await page.click('[data-action="open-mp"]');
    await expect(page.locator('[data-input="mp-count"]')).toBeVisible();
    await page.click('[data-action="launch-mp"]');
    await expect(page.locator('.trial-banner')).toBeVisible();
    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('.mode-sub')).toContainText('Turn 1/2');

    expect(errors).toEqual([]);
  });

  test('Diwali Sky Shots and Sankranti Left/Right + SPACE Slash Dash work smoothly without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await page.fill('[data-input="login-name"]', 'Diya');
    await page.click('button[type="submit"]');

    await page.click('[data-action="play-diwali"]');
    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('.live-callout')).toContainText('Chain');
    const diwaliStage = await page.locator('.canvas-stage').boundingBox();
    await page.mouse.click(diwaliStage!.x + diwaliStage!.width * 0.5, diwaliStage!.y + diwaliStage!.height * 0.5);
    await page.screenshot({ path: 'docs/diwali.png' });

    await page.click('[data-action="lobby"]');
    await page.click('[data-action="play-sankranti"]');
    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('[data-steer="SLASH"]')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.locator('.live-callout')).toContainText('SLASH');
    await page.screenshot({ path: 'docs/sankranti.png' });

    expect(errors).toEqual([]);
  });

  test('Mobile 360x800 layout keeps Practice Banner visible and Onam lane buttons responsive', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.fill('[data-input="login-name"]', 'Diya');
    await page.click('button[type="submit"]');
    await page.click('[data-action="play-onam"]');

    const banner = page.locator('.trial-banner');
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.y + box!.height).toBeLessThanOrEqual(800);

    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('[data-stat="extra"]')).toHaveText('Middle');
    await page.click('.steer-btn[data-steer="R"]');
    await expect(page.locator('[data-stat="extra"]')).toHaveText('Right');
    await page.screenshot({ path: 'docs/mobile.png' });
  });

  test('Graceful Canvas2D fallback when WebGL is disabled', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        opts?: unknown,
      ): RenderingContext | null {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
        return origGetContext.call(this, type, opts as CanvasRenderingContext2DSettings);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto('/');
    await page.fill('[data-input="login-name"]', 'Kiran');
    await page.click('button[type="submit"]');
    await page.click('[data-action="play-diwali"]');
    await page.click('[data-action="skip-trial"]');
    await expect(page.locator('[data-stat="score"]')).toBeVisible();
    await context.close();
  });
});
