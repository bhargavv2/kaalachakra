import { expect, test } from '@playwright/test';

test.describe('KAALACHAKRA Festival City Arcade', () => {
  test('lobby shows all 4 3D boards, launches every festival game, and captures screenshots', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');

    // 1. Desktop Lobby + 4 3D Festival Boards + Author Byline
    await expect(page.getByText('Developed by Bhargav Tanguturi')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Holi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Diwali' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Sankranti' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Onam' })).toBeVisible();

    await page.waitForTimeout(350);
    await page.screenshot({ path: 'docs/opening.png' });

    // 2. Holi — Colour Blast
    await page.getByRole('button', { name: 'Play Holi' }).click();
    await expect(page.getByText('Holi · Colour Blast')).toBeVisible();
    await page.mouse.click(683, 384);
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'docs/holi.png' });
    await page.getByRole('button', { name: 'Games' }).click();

    // 3. Diwali — Light the Night
    await page.getByRole('button', { name: 'Play Diwali' }).click();
    await expect(page.getByText('Diwali · Light the Night')).toBeVisible();
    await page.mouse.click(590, 390);
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'docs/diwali.png' });
    await page.getByRole('button', { name: 'Games' }).click();

    // 4. Sankranti — Kite Clash
    await page.getByRole('button', { name: 'Play Sankranti' }).click();
    await expect(page.getByText('Sankranti · Kite Clash')).toBeVisible();
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(350);
    await page.keyboard.up('ArrowRight');
    await page.screenshot({ path: 'docs/sankranti.png' });
    await page.getByRole('button', { name: 'Games' }).click();

    // 5. Onam — Boat Rush
    await page.getByRole('button', { name: 'Play Onam' }).click();
    await expect(page.getByText('Onam · Boat Rush')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'docs/onam.png' });
    await page.getByRole('button', { name: 'Games' }).click();

    // 6. Family Pass & Play & Trophies tabs open cleanly
    await page.getByRole('button', { name: /Family Pass & Play/ }).click();
    await expect(page.getByRole('button', { name: 'Start Family Match' })).toBeVisible();
    await page.getByRole('button', { name: /Trophies/ }).click();
    await expect(page.getByText('Festival Achievements & Styles')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('supports mobile 360x800 layout cleanly without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Play Onam' })).toBeVisible();
    await page.getByRole('button', { name: 'Play Onam' }).click();
    await expect(page.getByRole('button', { name: '← Steer Left' })).toBeVisible();
    await page.waitForTimeout(250);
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
    await page.getByRole('button', { name: 'Play Holi' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).click();
    expect(errors).toEqual([]);
  });
});
