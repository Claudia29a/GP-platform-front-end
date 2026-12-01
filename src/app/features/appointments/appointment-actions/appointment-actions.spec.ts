import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { Appointment, FreeSlot } from '../../../core/models/appointment.model';
import { AppointmentService } from '../../../core/services/appointment.service';
import { AppointmentActions } from './appointment-actions';

describe('[component] AppointmentActions', () => {
  let fixture: ComponentFixture<AppointmentActions>;
  let page: HTMLElement;
  let appointments: {
    free: ReturnType<typeof vi.fn>;
    move: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  };
  let messages: string[];

  const booked: Appointment = {
    id: 'appointment-1',
    questionId: 'question-1',
    start: '2026-12-01T09:00:00Z',
    day: 'Tuesday 1 December 2026',
    time: '10:00',
    patientName: 'Anna de Vries',
  };
  const free: FreeSlot[] = [
    { start: '2026-12-02T08:00:00Z', day: 'Wednesday 2 December 2026', time: '09:00' },
    { start: '2026-12-02T13:00:00Z', day: 'Wednesday 2 December 2026', time: '14:00' },
    { start: '2026-12-03T08:00:00Z', day: 'Thursday 3 December 2026', time: '09:00' },
  ];

  beforeEach(async () => {
    appointments = {
      free: vi.fn().mockReturnValue(of(free)),
      move: vi
        .fn()
        .mockReturnValue(of({ ...booked, start: free[1].start, day: free[1].day, time: '14:00' })),
      cancel: vi.fn().mockReturnValue(of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [AppointmentActions],
      providers: [{ provide: AppointmentService, useValue: appointments }],
    }).compileComponents();
    fixture = TestBed.createComponent(AppointmentActions);
    fixture.componentRef.setInput('appointment', booked);
    messages = [];
    fixture.componentInstance.changed.subscribe((message: string) => messages.push(message));
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function click(name: string): Promise<void> {
    Array.from(page.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === name)!
      .click();
    await fixture.whenStable();
  }

  async function choose(start: string): Promise<void> {
    const select = page.querySelector<HTMLSelectElement>('#move-time-appointment-1')!;
    select.value = start;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('User story nr 13 AC1: staff choose another free time, grouped by day, and the move is confirmed', async () => {
    await click('Move');

    expect(Array.from(page.querySelectorAll('optgroup'), (group) => group.label)).toEqual([
      'Wednesday 2 December 2026',
      'Thursday 3 December 2026',
    ]);
    await choose(free[1].start);
    await click('Confirm move');

    expect(appointments.move).toHaveBeenCalledWith('appointment-1', '2026-12-02T13:00:00Z');
    expect(messages).toEqual([
      'The appointment has been moved to Wednesday 2 December 2026 at 14:00. The patient gets an email.',
    ]);
  });

  it('User story nr 13: asks to choose a time before moving', async () => {
    await click('Move');
    await click('Confirm move');

    expect(page.textContent).toContain('Please choose a new time.');
    expect(appointments.move).not.toHaveBeenCalled();
  });

  it('User story nr 13 AC5: a time just taken shows the reason and fresh free times', async () => {
    appointments.move.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'This time was just taken. Please choose another.' },
          }),
      ),
    );
    await click('Move');
    await choose(free[0].start);
    await click('Confirm move');

    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'This time was just taken. Please choose another.',
    );
    expect(appointments.free).toHaveBeenCalledTimes(2);
    expect(messages).toEqual([]);
  });

  it('User story nr 13 AC2: cancelling asks for confirmation first', async () => {
    await click('Cancel appointment');
    expect(page.textContent).toContain('The patient gets an email and can choose a new time.');
    expect(appointments.cancel).not.toHaveBeenCalled();

    await click('Yes, cancel it');

    expect(appointments.cancel).toHaveBeenCalledWith('appointment-1');
    expect(messages).toEqual(['The appointment has been cancelled. The patient gets an email.']);
  });

  it('User story nr 13: "Keep it" leaves the appointment as it is', async () => {
    await click('Cancel appointment');
    await click('Keep it');

    expect(appointments.cancel).not.toHaveBeenCalled();
    expect(page.textContent).toContain('Move');
  });
});
