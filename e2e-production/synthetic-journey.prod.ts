import { mkdirSync, writeFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

/**
 * User story nr 16: once a day, a real user journey on the live site, read-only. The smoke-test patient signs in and
 * opens every page a patient uses; nothing is sent, booked, changed or emailed. The time of the first sign-in is
 * written to the run's summary, because it includes waking the apps (user story 10).
 */
const EMAIL = process.env['SMOKE_TEST_EMAIL'] ?? '';
const PASSWORD = process.env['SMOKE_TEST_PASSWORD'] ?? '';

function summary(lines: string[]): void {
  mkdirSync('e2e-production/test-output', { recursive: true });
  writeFileSync('e2e-production/test-output/summary.md', ['## Daily synthetic journey', '', ...lines, ''].join('\n'));
}

test.describe('[production] User story nr 16: the daily synthetic journey', () => {
  test('User story nr 16 AC3: a patient signs in and opens every page, without changing anything', async ({ page, request }) => {
    expect(EMAIL && PASSWORD, 'SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD must be set').toBeTruthy();
    const site = await request.get('/', { timeout: 120_000 });
    const stopped = site.status() === 502 && (await site.text()).includes('Failed to resolve route');
    if (stopped) {
      summary(['⏸️ The apps are stopped by hand, so there was nothing to check today.']);
    }
    test.skip(stopped, 'The apps are stopped by hand, so there is nothing to check today.');

    await page.goto('/sign-in');
    await page.locator('#signin-email').fill(EMAIL);
    await page.locator('#signin-password').fill(PASSWORD);
    const started = Date.now();
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible();
    const signInSeconds = (Date.now() - started) / 1000;

    await page.getByRole('link', { name: 'My questions' }).click();
    await expect(page.getByRole('heading', { name: 'My questions' })).toBeVisible();

    await page.getByRole('link', { name: 'My data' }).click();
    await expect(page.getByRole('heading', { name: 'My data' })).toBeVisible();
    await expect(page.locator('dl')).toContainText(EMAIL);

    await page.goto('/appointment');
    await expect(page.getByText('You can make an appointment once your GP has invited you.')).toBeVisible();

    const token = (await (await request.post('/api/account/login', { data: { email: EMAIL, password: PASSWORD } })).json()).token as string;
    const free = await request.get('/api/messaging/appointments/free', { headers: { Authorization: `Bearer ${token}` } });
    expect(free.status()).toBe(200);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in/);

    summary([
      `✅ Signed in, opened Ask a question, My questions, My data and the booking page, read the free times, signed out.`,
      '',
      `First sign-in took **${signInSeconds.toFixed(1)} s** (including waking the apps if they were asleep).`,
    ]);
  });
});
