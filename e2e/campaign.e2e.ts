import { test, expect, type Page } from '@playwright/test';

async function waitForText(page: Page, text: string, timeout = 12000): Promise<void> {
  await expect(page.getByText(text, { exact: true })).toBeVisible({ timeout });
}

async function followCoachUntil(
  page: Page,
  stopCondition: () => Promise<boolean>,
  maxSteps = 100,
): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    if (await stopCondition()) return;
    const cmd = await page.evaluate(() => {
      const btn = document.querySelector<HTMLButtonElement>('button[data-recommended="true"]');
      if (!btn || btn.disabled) return null;
      return btn.dataset.direction ?? btn.dataset.action ?? null;
    });
    if (cmd === 'L') await page.keyboard.press('ArrowLeft');
    else if (cmd === 'R') await page.keyboard.press('ArrowRight');
    else if (cmd === 'U') await page.keyboard.press('ArrowUp');
    else if (cmd === 'D') await page.keyboard.press('ArrowDown');
    else if (cmd === 'wait') await page.keyboard.press('Period');
    else if (cmd === 'interact') await page.keyboard.press('KeyE');
    else if (cmd === 'seal') await page.keyboard.press('Space');
    await page.waitForTimeout(170);
  }
  throw new Error('followCoachUntil exceeded maxSteps without reaching goal');
}

test.describe('KAALACHAKRA full campaign and resilience', () => {
  test('completes Chapters I, II, and III following live BFS coach and reaches finale', async ({ page }) => {
    test.setTimeout(120000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');

    // Verify all 3 chapters are unlocked and background images load cleanly
    await expect(page.getByRole('button', { name: /II • Turn the Light/ })).toBeEnabled();
    await expect(page.getByRole('button', { name: /III • Four Seasons at Once/ })).toBeEnabled();

    await page.waitForTimeout(300);
    await page.screenshot({ path: 'docs/opening.png' });
    await page.getByRole('button', { name: 'Reduced Motion' }).click();

    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await waitForText(page, 'You • Holi');

    // Chapter I: Holi gathers 2 offerings + station -> Seal; Diwali gathers 2 offerings + station -> Next
    await followCoachUntil(page, () =>
      page.getByText('Leave your colour here. Press Space.').isVisible(),
    );
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Diwali');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'docs/echoes.png' });
    await followCoachUntil(page, () =>
      page.getByRole('button', { name: 'Next Chapter' }).isVisible(),
    );
    await page.getByRole('button', { name: 'Next Chapter' }).click();

    // Chapter II: Holi -> Diwali (+E) -> Sankranti -> Next
    await waitForText(page, 'You • Holi');
    await followCoachUntil(page, () =>
      page.getByText('Leave your colour here. Press Space.').isVisible(),
    );
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Diwali');
    await followCoachUntil(page, () =>
      page.getByText('Rotate the brass mirror north (E) before sealing.').isVisible(),
    );
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(200);
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Sankranti');
    await followCoachUntil(page, () =>
      page.getByRole('button', { name: 'Next Chapter' }).isVisible(),
    );
    await page.getByRole('button', { name: 'Next Chapter' }).click();

    // Chapter III: Holi -> Diwali (+E) -> Sankranti (+E) -> Onam -> Finale
    await waitForText(page, 'You • Holi');
    await followCoachUntil(page, () =>
      page.getByText('Leave your colour here. Press Space.').isVisible(),
    );
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Diwali');
    await followCoachUntil(page, () =>
      page.getByText('Rotate the brass mirror north (E) before sealing.').isVisible(),
    );
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(200);
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Sankranti');
    await followCoachUntil(page, () =>
      page.getByText('Extend the kite line (E) to reach the south reflection.').isVisible(),
    );
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(200);
    await page.keyboard.press('Space');

    await waitForText(page, 'You • Onam');
    await followCoachUntil(page, () =>
      page.getByText('Hold harmony... let every season settle.').isVisible(),
    );
    await page.screenshot({ path: 'docs/chapter-three.png' });

    await expect(page.getByRole('heading', { name: 'Every season, together' })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: 'docs/finale.png' });
    await expect(page.getByRole('button', { name: 'Chapter Select' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play Again' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('layout stays clear of board on mobile 360x800 and handles corrupted storage', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.addInitScript(() => {
      try {
        window.localStorage.setItem('kaalachakra:v1', '{broken-json');
      } catch {
        // Ignore storage errors
      }
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await waitForText(page, 'You • Holi');

    const metrics = await page.evaluate(() => {
      const stage = document.querySelector('.canvas-stage')?.getBoundingClientRect();
      const topBar = document.querySelector('.top-bar')?.getBoundingClientRect();
      const dock = document.querySelector('.control-dock')?.getBoundingClientRect();
      const buttons = [...document.querySelectorAll('.control-dock button')].map((b) =>
        b.getBoundingClientRect(),
      );
      return {
        stage,
        topBar,
        dock,
        minButtonHeight: Math.min(...buttons.map((b) => b.height)),
      };
    });

    expect(metrics.minButtonHeight).toBeGreaterThanOrEqual(44);
    if (metrics.stage && metrics.topBar && metrics.dock) {
      expect(metrics.topBar.bottom).toBeLessThanOrEqual(metrics.stage.top + 4);
      expect(metrics.dock.top).toBeGreaterThanOrEqual(metrics.stage.bottom - 4);
    }

    await page.screenshot({ path: 'docs/mobile.png' });
    expect(errors).toEqual([]);
  });

  test('handles forced WebGL2 failure, blocked storage, and 5 restarts cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        if (type === 'webgl2' || type === 'webgl') {
          return null;
        }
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
    await page.getByRole('button', { name: 'Reduced Motion' }).click();
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await waitForText(page, 'You • Holi');

    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(190);
      await page.keyboard.press('KeyR');
      await page.waitForTimeout(100);
    }

    await followCoachUntil(page, () =>
      page.getByText('Leave your colour here. Press Space.').isVisible(),
    );
    await page.keyboard.press('Space');
    await waitForText(page, 'You • Diwali');

    await page.keyboard.press('Backspace');
    await waitForText(page, 'You • Holi');

    expect(errors).toEqual([]);
  });
});
