import { mkdirSync, writeFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

/**
 * User story nr 17: proves that a release goes unnoticed. A patient has CareBridge open in one tab and keeps using
 * it, without ever reloading, while a new version is deployed. Phase 1 (before and during the release) moves between
 * two pages; phase 2 (after it) opens pages this tab has not loaded yet, which is where an old tab breaks if the
 * release removed the old page files. Every failed request, missing file or page error counts as noticed.
 *
 * Start the release during phase 1. Settings: WATCH_PHASE1_SECONDS (default 120), WATCH_PHASE2_SECONDS (default 60),
 * SITE_URL, SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD. Read-only: nothing is sent, booked or changed.
 */
const EMAIL = process.env['SMOKE_TEST_EMAIL'] ?? '';
const PASSWORD = process.env['SMOKE_TEST_PASSWORD'] ?? '';
const PHASE1 = Number(process.env['WATCH_PHASE1_SECONDS'] ?? 120) * 1000;
const PHASE2 = Number(process.env['WATCH_PHASE2_SECONDS'] ?? 60) * 1000;

test.describe('[production] User story nr 17: a release goes unnoticed', () => {
  test.skip(!process.env['WATCH_RELEASE'], 'Only when watching a release: set WATCH_RELEASE=1.');
  test.setTimeout(PHASE1 + PHASE2 + 240_000);

  test('User story nr 17 AC1: a patient who keeps CareBridge open notices nothing during a release', async ({ page }) => {
    const noticed: string[] = [];
    const own = (url: string) => !url.includes('google');
    page.on('response', (response) => {
      const missingFile = response.status() === 404 && /\.(js|css)(\?|$)/.test(response.url());
      if (own(response.url()) && (response.status() >= 500 || missingFile)) {
        noticed.push(`${new Date().toISOString()} ${response.status()} ${response.url()}`);
      }
    });
    // A read that failed for a moment and then succeeded on its retry (retryInterceptor) is not something a user sees.
    const failedReads = new Map<string, string>();
    page.on('requestfailed', (request) => {
      const reason = request.failure()?.errorText ?? '';
      if (!own(request.url()) || reason.includes('ERR_ABORTED')) {
        return;
      }
      const line = `${new Date().toISOString()} failed ${request.method()} ${request.url()} ${reason}`;
      if (request.method() === 'GET') {
        failedReads.set(request.url(), line);
      } else {
        noticed.push(line);
      }
    });
    page.on('requestfinished', (request) => failedReads.delete(request.url()));
    page.on('pageerror', (error) => noticed.push(`${new Date().toISOString()} page error: ${error.message}`));

    await page.goto('/sign-in');
    await page.locator('#signin-email').fill(EMAIL);
    await page.locator('#signin-password').fill(PASSWORD);
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible({ timeout: 120_000 });

    const visit = async (link: string, heading: string | RegExp) => {
      await page.getByRole('link', { name: link, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible({ timeout: 30_000 });
    };

    let rounds = 0;
    const phase1End = Date.now() + PHASE1;
    console.log(`Phase 1 for ${PHASE1 / 1000} s: start the release now.`);
    while (Date.now() < phase1End) {
      await visit('My questions', 'My questions');
      await visit('Ask a question', 'Ask the practice a question');
      rounds++;
      await page.waitForTimeout(2000);
    }

    console.log('Phase 2: opening pages this tab has not loaded yet.');
    const phase2End = Date.now() + PHASE2;
    while (Date.now() < phase2End) {
      await visit('My data', 'My data');
      await visit('Privacy', /Privacy at CareBridge/);
      await page.evaluate(() => history.pushState({}, '', '/appointment'));
      await page.evaluate(() => dispatchEvent(new PopStateEvent('popstate')));
      await expect(page.getByRole('heading', { name: 'Make an appointment' })).toBeVisible({ timeout: 30_000 });
      await visit('My questions', 'My questions');
      rounds++;
      await page.waitForTimeout(2000);
    }

    await page.waitForTimeout(5000);
    noticed.push(...failedReads.values());
    mkdirSync('e2e-production/test-output', { recursive: true });
    writeFileSync(
      'e2e-production/test-output/release-watch.md',
      ['## Release watch', '', `${rounds} rounds through CareBridge in one tab, never reloaded.`, '',
        noticed.length ? `❌ ${noticed.length} things a user would notice:` : '✅ Nothing a user would notice.', '',
        ...noticed.map((line) => `- ${line}`), ''].join('\n'),
    );
    expect(noticed, 'what a user would have noticed').toEqual([]);
  });
});
