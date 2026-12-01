import { execFileSync } from 'node:child_process';
import { createDecipheriv } from 'node:crypto';

import { APIRequestContext, Page, expect } from '@playwright/test';

/** Test accounts always use this prefix, so they can be cleaned up and never touch real data. */
export const GP_EMAIL = 'e2e-gp@example.com';
export const ASSISTANT_EMAIL = 'e2e-assistant@example.com';
export const PASSWORD = 'Secret12';

const BACKEND_DIR = process.env['E2E_BACKEND_DIR'] ?? '../GP-platform-back-end';
/** Mailpit, the test mail server from docker-compose.yml: every email the platform sends lands here. */
const MAILPIT_URL = process.env['E2E_MAILPIT_URL'] ?? 'http://localhost:8025';

function sql(service: 'account-db' | 'intake-db' | 'messaging-db', database: string, statement: string): void {
  execFileSync('docker', ['compose', 'exec', '-T', service, 'psql', '-U', database, '-d', database, '-qc', statement], {
    cwd: BACKEND_DIR,
    stdio: 'pipe',
  });
}

/** The rows exactly as they are in the database, which is what someone with a copy of it would see. */
export function storedRows(service: 'account-db' | 'intake-db' | 'messaging-db', database: string, statement: string): string[][] {
  const output = execFileSync(
    'docker',
    ['compose', 'exec', '-T', service, 'psql', '-U', database, '-d', database, '-AtF', '\t', '-c', statement],
    { cwd: BACKEND_DIR, encoding: 'utf8' },
  );
  return output.split('\n').filter(Boolean).map((line) => line.split('\t'));
}

function dataKey(service: 'account-service' | 'intake-service', name: string): Buffer {
  const key = execFileSync('docker', ['compose', 'exec', '-T', service, 'printenv', name], { cwd: BACKEND_DIR, encoding: 'utf8' });
  return Buffer.from(key.trim(), 'base64');
}

/** Personal data is encrypted, so a test needs the key to recognise its own rows: 12 bytes IV, the text, 16 bytes tag. */
function decrypt(stored: string, key: Buffer): string {
  const data = Buffer.from(stored, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([decipher.update(data.subarray(12, data.length - 16)), decipher.final()]).toString('utf8');
}

function accountIdsWith(matches: (email: string) => boolean): string[] {
  const key = dataKey('account-service', 'ACCOUNT_DATA_KEY');
  return storedRows('account-db', 'account', 'select id, email from account')
    .filter(([, email]) => matches(decrypt(email, key)))
    .map(([id]) => id);
}

function quoted(ids: string[]): string {
  return ids.map((id) => `'${id}'`).join(',');
}

/** The day of a time in the practice's time zone, as YYYY-MM-DD (User story nr 10). */
export function practiceDay(start: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date(start));
}

/** Removes everything earlier test runs created; real accounts and questions are left alone. */
export function cleanTestData(): void {
  const accounts = accountIdsWith((email) => email.startsWith('e2e-'));
  if (accounts.length) {
    sql('account-db', 'account', `delete from account where id in (${quoted(accounts)})`);
  }
  const key = dataKey('intake-service', 'INTAKE_DATA_KEY');
  const questions = storedRows('intake-db', 'intake', 'select id, patient_email from intake')
    .filter(([, email]) => decrypt(email, key).startsWith('e2e-'))
    .map(([id]) => id);
  if (questions.length) {
    sql('intake-db', 'intake', `delete from intake where id in (${quoted(questions)})`);
    // Their replies, and with them any booked appointments (User story nr 10), so free times are not used up.
    sql('messaging-db', 'messaging', `delete from reply where intake_id in (${quoted(questions)})`);
  }
  // Earlier runs' sign-ups would count against the sign-up limit.
  sql('account-db', 'account', 'delete from sign_up');
}

/** Makes an account look older in the database, so the clean-up of unconfirmed accounts treats it as overdue. */
export function makeAccountOlder(email: string, hours: number): void {
  const accounts = accountIdsWith((stored) => stored === email);
  sql('account-db', 'account', `update account set created_at = now() - interval '${hours} hours' where id in (${quoted(accounts)})`);
}

/** Reads the newest code emailed to this address, like a user opening their inbox. Waits for it to arrive. */
export async function codeFor(request: APIRequestContext, email: string, after = 0): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${email}"` } });
    const newest = (await search.json()).messages?.[0];
    if (newest && Date.parse(newest.Created) > after) {
      const message = await (await request.get(`${MAILPIT_URL}/api/v1/message/${newest.ID}`)).json();
      return /\b(\d{6})\b/.exec(message.Text)![1];
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No code arrived for ${email}`);
}

/** The newest email to this address with this subject, from Mailpit; waits for it to arrive. */
export async function mailTo(request: APIRequestContext, email: string, subject: string): Promise<{ Subject: string; Text: string }> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${email}" subject:"${subject}"` } });
    const newest = (await search.json()).messages?.[0];
    if (newest) {
      return (await request.get(`${MAILPIT_URL}/api/v1/message/${newest.ID}`)).json();
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email "${subject}" arrived for ${email}`);
}

/** How many emails with this subject reached this address (User story nr 12: proving that none was sent). */
export async function mailCount(request: APIRequestContext, email: string, subject: string): Promise<number> {
  const search = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${email}" subject:"${subject}"` } });
  return (await search.json()).messages?.length ?? 0;
}

/** Confirms the address with the emailed code, as the code screen does. */
export async function verifyEmail(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post('/api/account/accounts/verify', { data: { email, code: await codeFor(request, email) } });
  expect(response.status()).toBe(200);
}

let counter = 0;
export function uniqueEmail(): string {
  return `e2e-patient-${Date.now()}-${++counter}@example.com`;
}

/**
 * Most stories are not about verification or privacy, so a new patient has confirmed their address with the
 * emailed code and allowed the use of their data, unless a test says not.
 */
export async function createAccount(
  request: APIRequestContext,
  email: string,
  options: { verify?: boolean; allowPrivacy?: boolean } = {},
): Promise<void> {
  const response = await request.post('/api/account/accounts', { data: { name: 'E2E Patient', email, password: PASSWORD } });
  expect(response.status()).toBe(201);
  if (options.verify === false) {
    return;
  }
  await verifyEmail(request, email);
  if (options.allowPrivacy !== false) {
    const allowed = await request.post('/api/privacy-consent', {
      headers: { Authorization: `Bearer ${await tokenFor(request, email)}` },
    });
    expect(allowed.status()).toBe(204);
  }
}

export async function tokenFor(request: APIRequestContext, email: string): Promise<string> {
  const response = await request.post('/api/account/login', { data: { email, password: PASSWORD } });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/sign-in');
  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.locator('form button[type=submit]').click();
}

/** Creates a verified staff account (once per run) and signs in. */
export async function signInAsStaff(page: Page, request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post('/api/account/accounts', { data: { name: 'E2E Staff', email, password: PASSWORD } });
  expect([201, 409]).toContain(response.status());
  if (response.status() === 201) {
    await verifyEmail(request, email);
  }
  await signIn(page, email);
  await expect(page.getByRole('link', { name: 'Queue' })).toBeVisible();
}

export async function signInAsNewPatient(page: Page, request: APIRequestContext): Promise<string> {
  const email = uniqueEmail();
  await createAccount(request, email);
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Ask the practice a question' })).toBeVisible();
  return email;
}

export interface Answers {
  description: string;
  severity?: number;
  duration?: string;
  symptoms?: string[];
}

/** Fills in the question form the way a patient does and sends it. */
export async function askQuestion(page: Page, answers: Answers): Promise<void> {
  await page.goto('/ask');
  await page.locator('#area-SKIN').check();
  await page.locator(`#duration-${answers.duration ?? 'ONE_TO_THREE_DAYS'}`).check();
  await page.locator(`#severity-${answers.severity ?? 3}`).check();
  for (const symptom of answers.symptoms ?? []) {
    await page.locator(`#symptom-${symptom}`).check();
  }
  await page.locator('#medication-no').check();
  await page.locator('#tried-no').check();
  await page.locator('#description').fill(answers.description);
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByRole('heading', { name: 'Your question has been sent' })).toBeVisible();
}
