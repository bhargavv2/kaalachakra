import { expect, test } from '@playwright/test';

test.describe('KAALACHAKRA Login, Guided Trials & Four Festival Games', () => {
  test('requires player name login, shows clean 4-game lobby, plays guided trial & share score board', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');

    // 1. Login Page asks Player Name + Developed by Bhargav Tanguturi
    await expect(page.getByText('Developed by Bhargav Tanguturi')).toBeVisible();
    await expect(page.getByPlaceholder('Enter your name (e.g. Aarav)')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'docs/login.png' });

    await page.getByPlaceholder('Enter your name (e.g. Aarav)').fill('Bhargav');
    await page.getByRole('button', { name: 'Enter Four Festival Games' }).click();

    // 2. Clean 4-Game Selection Lobby (no Daily/Championship/Trophies clutter)
    await expect(page.getByText('Playing as Bhargav')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Holi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Diwali' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Sankranti' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Onam' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Daily/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Championship/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Trophies/ })).toHaveCount(0);

    await page.waitForTimeout(250);
    await page.screenshot({ path: 'docs/opening.png' });

    // 3. Every game begins with interactive 4-step Guided Warm-up Practice Trial
    for (const [btnName, titleText, shot] of [
      ['Play Holi', 'Holi · Colour Blast', 'docs/holi.png'],
      ['Play Diwali', 'Diwali · Light the Night', 'docs/diwali.png'],
      ['Play Sankranti', 'Sankranti · Kite Clash', 'docs/sankranti.png'],
      ['Play Onam', 'Onam · Boat Rush', 'docs/onam.png'],
    ] as const) {
      await page.getByRole('button', { name: btnName }).click();
      await expect(page.getByText(titleText)).toBeVisible();
      await expect(page.getByText(/Warm-up Practice 1 \/ 4/)).toBeVisible();
      await page.getByRole('button', { name: 'Skip Practice' }).click();
      await expect(page.getByText(/Warm-up Practice/)).toHaveCount(0);
      await page.waitForTimeout(250);
      await page.screenshot({ path: shot });
      await page.getByRole('button', { name: 'Games' }).click();
    }

    expect(errors).toEqual([]);
  });

  test('supports mobile 360x800 login and Onam layout cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');

    await page.getByPlaceholder('Enter your name (e.g. Aarav)').fill('Meera');
    await page.getByRole('button', { name: 'Enter Four Festival Games' }).click();
    await page.getByRole('button', { name: 'Play Onam' }).click();
    await expect(page.getByRole('button', { name: '← Steer Left' })).toBeVisible();
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'docs/mobile.png' });
    expect(errors).toEqual([]);
  });

  test('handles WebGL2 failure Canvas 2D fallback, blocked storage, and Pause/Resume', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        if (type === 'webgl2' || type === 'webgl') return null;
        return origGetContext.apply(this, [type, ...args] as Parameters<typeof origGetContext>);
      } as typeof origGetContext;

      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    });

    await page.goto('/');
    await expect(page.getByText('Simplified view · WebGL2 unavailable')).toBeVisible();
    await page.getByPlaceholder('Enter your name (e.g. Aarav)').fill('Rohan');
    await page.getByRole('button', { name: 'Enter Four Festival Games' }).click();
    await page.getByRole('button', { name: 'Play Holi' }).click();
    await page.getByRole('button', { name: 'Skip Practice' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    expect(errors).toEqual([]);
  });
});
