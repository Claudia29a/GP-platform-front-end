import { APIRequestContext, Page, expect, test } from '@playwright/test';

import {
  GP_EMAIL,
  PASSWORD,
  cleanTestData,
  codeFor,
  createAccount,
  mailTo,
  signIn,
  tokenFor,
  uniqueEmail,
  verifyEmail,
} from './support/app';

test.beforeAll(() => cleanTestData());

async function signedInPatient(page: Page, request: APIRequestContext): Promise<string> {
  const email = uniqueEmail();
  await createAccount(request, email);
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible();
  await page.goto('/my-data');
  await expect(page.getByRole('heading', { name: 'Change your email address' })).toBeVisible();
  return email;
}

async function askForCode(page: Page, newEmail: string, password = PASSWORD): Promise<void> {
  await page.getByLabel('New email address').fill(newEmail);
  await page.getByLabel('Your current password').fill(password);
  await page.getByRole('button', { name: 'Send code' }).click();
}

async function login(request: APIRequestContext, email: string): Promise<number> {
  return (
    await request.post('/api/account/login', { data: { email, password: PASSWORD } })
  ).status();
}

test.describe('[e2e] User story nr 11: change the email address', () => {
  test('User story nr 11 AC1 AC2 AC3 AC5: the code from the new address changes it, and the old address is told', async ({
    page,
    request,
  }) => {
    const oldEmail = await signedInPatient(page, request);
    const newEmail = uniqueEmail();
    const before = Date.now();

    await askForCode(page, newEmail);
    await expect(page.getByRole('status')).toContainText(`We sent a code to ${newEmail}`);
    expect(await login(request, oldEmail)).toBe(200);

    await page.getByLabel('Code from the email').fill('000000');
    await page.getByRole('button', { name: 'Confirm new address' }).click();
    await expect(page.getByRole('alert')).toContainText('This code is not correct or has expired.');

    await page.getByLabel('Code from the email').fill(await codeFor(request, newEmail, before));
    await page.getByRole('button', { name: 'Confirm new address' }).click();
    await expect(page.getByRole('status')).toContainText(
      `Your email address has been changed to ${newEmail}.`,
    );
    await expect(page.locator('dl')).toContainText(newEmail);

    const notice = await mailTo(request, oldEmail, 'Your CareBridge email address was changed');
    expect(notice.Text).toContain('If you did not do this');
    expect(notice.Text).not.toContain(newEmail);
    expect(await login(request, oldEmail)).toBe(401);
    expect(await login(request, newEmail)).toBe(200);
  });

  test('User story nr 11 AC4: a wrong password or a taken address is refused and no code is sent', async ({
    page,
    request,
  }) => {
    await signedInPatient(page, request);
    const taken = uniqueEmail();
    await createAccount(request, taken);

    await askForCode(page, uniqueEmail(), 'Wrong123');
    await expect(page.getByRole('alert')).toContainText('Your password is not correct.');

    await askForCode(page, taken);
    await expect(page.getByRole('alert')).toContainText(
      'This email address already has an account.',
    );
    await expect(page.getByLabel('Code from the email')).toHaveCount(0);
  });

  test("User story nr 11 AC6: the practice's emails go to the new address, also for an older question", async ({
    page,
    request,
  }) => {
    const oldEmail = await signedInPatient(page, request);
    const asked = await request.post('/api/intakes', {
      headers: { Authorization: `Bearer ${await tokenFor(request, oldEmail)}` },
      data: {
        complaintArea: 'SKIN',
        duration: 'ONE_TO_THREE_DAYS',
        severity: 3,
        symptoms: [],
        takesMedication: false,
        triedTreatment: false,
        description: 'E2E question before the address changed',
      },
    });
    expect(asked.status()).toBe(201);
    const questionId = (await asked.json()).id as string;
    const newEmail = uniqueEmail();
    const before = Date.now();

    await askForCode(page, newEmail);
    await page.getByLabel('Code from the email').fill(await codeFor(request, newEmail, before));
    await page.getByRole('button', { name: 'Confirm new address' }).click();
    await expect(page.getByRole('status')).toContainText('Your email address has been changed');

    const staff = await request.post('/api/account/accounts', {
      data: { name: 'E2E Staff', email: GP_EMAIL, password: PASSWORD },
    });
    if (staff.status() === 201) {
      await verifyEmail(request, GP_EMAIL);
    }
    const replied = await request.post(`/api/messaging/questions/${questionId}/replies`, {
      headers: { Authorization: `Bearer ${await tokenFor(request, GP_EMAIL)}` },
      data: { text: 'E2E reply after the change' },
    });
    expect(replied.status()).toBe(201);
    const mail = await mailTo(request, newEmail, 'Your GP practice has replied');
    expect(mail.Text).toContain(`/questions/${questionId}`);
  });
});
