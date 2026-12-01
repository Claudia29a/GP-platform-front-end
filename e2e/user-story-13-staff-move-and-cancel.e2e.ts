import { APIRequestContext, expect, test } from '@playwright/test';

import {
  ASSISTANT_EMAIL,
  GP_EMAIL,
  PASSWORD,
  cleanTestData,
  createAccount,
  mailTo,
  practiceDay,
  signInAsStaff,
  tokenFor,
  uniqueEmail,
  verifyEmail,
} from './support/app';

test.beforeAll(() => cleanTestData());

const form = {
  complaintArea: 'SKIN',
  duration: 'ONE_TO_THREE_DAYS',
  severity: 3,
  symptoms: [],
  takesMedication: false,
  triedTreatment: false,
};
const bearer = async (request: APIRequestContext, email: string) => ({
  Authorization: `Bearer ${await tokenFor(request, email)}`,
});

type Slot = { start: string; day: string; time: string };

/** A patient asks, the GP invites, and the patient books the n-th free time; returns everything a test needs. */
async function booked(request: APIRequestContext, description: string, slotIndex = 0) {
  const email = uniqueEmail();
  await createAccount(request, email);
  const asked = await request.post('/api/intakes', {
    headers: await bearer(request, email),
    data: { ...form, description },
  });
  const questionId = (await asked.json()).id as string;
  const staff = await request.post('/api/account/accounts', {
    data: { name: 'E2E Staff', email: GP_EMAIL, password: PASSWORD },
  });
  if (staff.status() === 201) {
    await verifyEmail(request, GP_EMAIL);
  }
  const reply = await request.post(`/api/messaging/questions/${questionId}/replies`, {
    headers: await bearer(request, GP_EMAIL),
    data: { text: `${description}: please come in`, appointment: true },
  });
  const replyId = (await reply.json()).id as string;
  const free: Slot[] = await (
    await request.get('/api/messaging/appointments/free', { headers: await bearer(request, email) })
  ).json();
  const slot = free[slotIndex];
  const made = await request.post(`/api/messaging/replies/${replyId}/appointment`, {
    headers: await bearer(request, email),
    data: { start: slot.start },
  });
  expect(made.status()).toBe(201);
  return { email, questionId, slot, appointmentId: (await made.json()).id as string, free };
}

test.describe('[e2e] User story nr 13: the practice moves or cancels appointments', () => {
  test('User story nr 13 AC1 AC3: the GP assistant moves an appointment and the patient gets the old and new time', async ({
    page,
    request,
  }) => {
    const { email, questionId, slot, free } = await booked(
      request,
      'E2E appointment that is moved',
    );
    const target = free.find((candidate) => candidate.day !== slot.day)!;

    await signInAsStaff(page, request, ASSISTANT_EMAIL);
    await page.goto(`/questions/${questionId}`);
    await page.locator('.appointment').getByRole('button', { name: 'Move' }).click();
    await page.getByLabel('New time').selectOption(target.start);
    await page.getByRole('button', { name: 'Confirm move' }).click();

    await expect(page.getByRole('status')).toContainText(
      `The appointment has been moved to ${target.day} at ${target.time}.`,
    );
    await expect(page.locator('.appointment')).toContainText(
      `Appointment: ${target.day} at ${target.time}`,
    );
    const mail = await mailTo(request, email, 'Your appointment has been moved');
    expect(mail.Text).toContain(`${slot.day} at ${slot.time}`);
    expect(mail.Text).toContain(`${target.day} at ${target.time}`);
    expect(mail.Text).not.toContain('E2E appointment that is moved');
  });

  test('User story nr 13 AC2 AC3: the GP assistant cancels from the day list; the patient is told and can book again', async ({
    page,
    request,
  }) => {
    const { email, questionId, slot } = await booked(
      request,
      'E2E appointment that the practice cancels',
      1,
    );

    await signInAsStaff(page, request, ASSISTANT_EMAIL);
    await page.getByRole('link', { name: 'Appointments' }).click();
    await page.getByLabel('Day').fill(practiceDay(slot.start));
    await page.getByLabel('Day').dispatchEvent('change');
    const row = page.locator('.appointment', { hasText: slot.time }).filter({ hasText: 'E2E' });
    await row.getByRole('button', { name: 'Cancel appointment' }).click();
    await row.getByRole('button', { name: 'Yes, cancel it' }).click();

    await expect(page.getByRole('status')).toContainText('The appointment has been cancelled.');
    const mail = await mailTo(request, email, 'The practice has cancelled your appointment');
    expect(mail.Text).toContain(`${slot.day} at ${slot.time}`);
    const replies = await (
      await request.get(`/api/messaging/questions/${questionId}/replies`, {
        headers: await bearer(request, email),
      })
    ).json();
    expect(replies[0].booked).toBeNull();
    expect(replies[0].appointmentUrl).toContain('/appointment?reply=');
  });

  test('User story nr 13 AC5 AC6: a taken time cannot be chosen, and a patient cannot move an appointment', async ({
    request,
  }) => {
    const anna = await booked(request, 'E2E Anna keeps her time', 2);
    const bram = await booked(request, 'E2E Bram wants Anna time', 3);

    const staff = await bearer(request, ASSISTANT_EMAIL);
    const taken = await request.put(`/api/messaging/appointments/${bram.appointmentId}`, {
      headers: staff,
      data: { start: anna.slot.start },
    });
    expect(taken.status()).toBe(409);
    expect((await taken.json()).message).toBe('This time was just taken. Please choose another.');

    const byPatient = await request.put(`/api/messaging/appointments/${bram.appointmentId}`, {
      headers: await bearer(request, bram.email),
      data: { start: bram.free[5].start },
    });
    expect(byPatient.status()).toBe(403);
  });
});
