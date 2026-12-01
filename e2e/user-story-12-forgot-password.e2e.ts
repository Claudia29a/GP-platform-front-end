import { APIRequestContext, Page, expect, test } from '@playwright/test';

import {
  PASSWORD,
  cleanTestData,
  codeFor,
  createAccount,
  mailCount,
  mailTo,
  uniqueEmail,
} from './support/app';

test.beforeAll(() => cleanTestData());

const NEW_PASSWORD = 'NewSecret2';

async function login(request: APIRequestContext, email: string, password: string): Promise<number> {
  return (await request.post('/api/account/login', { data: { email, password } })).status();
}

async function askForCode(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('status')).toContainText(
    'If this address has a CareBridge account, we sent a code to it.',
  );
}

async function setPassword(page: Page, code: string, password = NEW_PASSWORD): Promise<void> {
  await page.getByLabel('Code from the email').fill(code);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Repeat new password').fill(password);
  await page.getByRole('button', { name: 'Set new password' }).click();
}

test.describe('[e2e] User story nr 12: forgot password', () => {
  test('User story nr 12 AC1 AC3 AC5 AC6: the emailed code sets a new password and signs the patient in', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail();
    await createAccount(request, email);
    const before = Date.now();

    await askForCode(page, email);
    await setPassword(page, await codeFor(request, email, before));

    await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible();
    const notice = await mailTo(request, email, 'Your CareBridge password was changed');
    expect(notice.Text).toContain('If you did not do this');
    expect(notice.Text).not.toContain(NEW_PASSWORD);
    expect(await login(request, email, PASSWORD)).toBe(401);
    expect(await login(request, email, NEW_PASSWORD)).toBe(200);
  });

  test('User story nr 12 AC2 AC7: an address without an account gets the same message and no email', async ({
    page,
    request,
  }) => {
    const nobody = uniqueEmail();

    await askForCode(page, nobody);

    await page.waitForTimeout(1500);
    expect(await mailCount(request, nobody, 'Your CareBridge code')).toBe(0);
  });

  test('User story nr 12 AC4: a wrong code or a weak password changes nothing', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail();
    await createAccount(request, email);
    const before = Date.now();
    await askForCode(page, email);
    const code = await codeFor(request, email, before);

    await setPassword(page, code, 'weakpass');
    await expect(
      page.getByText('Your new password does not meet all the rules yet.'),
    ).toBeVisible();

    await setPassword(page, code === '000000' ? '111111' : '000000');
    await expect(page.getByRole('alert')).toContainText('This code is not correct or has expired.');
    expect(await login(request, email, PASSWORD)).toBe(200);
  });

  test('User story nr 12 AC5: a locked account can sign in again after setting a new password', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail();
    await createAccount(request, email);
    for (let i = 0; i < 5; i++) {
      await login(request, email, 'Wrong123');
    }
    expect(await login(request, email, PASSWORD)).toBe(429);
    const before = Date.now();

    await askForCode(page, email);
    await setPassword(page, await codeFor(request, email, before));

    await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible();
    expect(await login(request, email, NEW_PASSWORD)).toBe(200);
  });
});
