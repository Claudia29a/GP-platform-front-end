import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { finalize } from 'rxjs';

import { Appointment, FreeSlot } from '../../../core/models/appointment.model';
import { AppointmentService } from '../../../core/services/appointment.service';
import { httpErrorMessage } from '../../../core/services/http-error-message';

/**
 * User story nr 13: staff move an appointment to another free time, or cancel it after confirming. The patient gets
 * an email either way. Used on the question page and in the Appointments list.
 */
@Component({
  selector: 'app-appointment-actions',
  templateUrl: './appointment-actions.html',
  styleUrl: './appointment-actions.scss',
})
export class AppointmentActions {
  private readonly appointments = inject(AppointmentService);

  readonly appointment = input.required<Appointment>();
  /** What happened, in words for staff; the page then reloads. */
  readonly changed = output<string>();

  protected readonly mode = signal<'idle' | 'move' | 'cancel'>('idle');
  protected readonly free = signal<FreeSlot[] | null>(null);
  protected readonly chosen = signal('');
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);

  /** The free times per day, in the order the server gives them. */
  protected readonly days = computed(() => {
    const days: { day: string; slots: FreeSlot[] }[] = [];
    for (const slot of this.free() ?? []) {
      const last = days.at(-1);
      if (last?.day === slot.day) {
        last.slots.push(slot);
      } else {
        days.push({ day: slot.day, slots: [slot] });
      }
    }
    return days;
  });

  protected startMove(): void {
    this.mode.set('move');
    this.chosen.set('');
    this.failure.set(null);
    this.loadFree();
  }

  protected confirmMove(): void {
    const start = this.chosen();
    if (!start) {
      this.failure.set('Please choose a new time.');
      return;
    }
    this.failure.set(null);
    this.busy.set(true);
    this.appointments
      .move(this.appointment().id, start)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (moved) => {
          this.mode.set('idle');
          this.changed.emit(
            `The appointment has been moved to ${moved.day} at ${moved.time}. The patient gets an email.`,
          );
        },
        error: (error: unknown) => {
          this.failure.set(reason(error));
          this.chosen.set('');
          this.loadFree();
        },
      });
  }

  protected confirmCancel(): void {
    this.failure.set(null);
    this.busy.set(true);
    this.appointments
      .cancel(this.appointment().id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.mode.set('idle');
          this.changed.emit('The appointment has been cancelled. The patient gets an email.');
        },
        error: (error: unknown) => this.failure.set(reason(error)),
      });
  }

  protected keep(): void {
    this.mode.set('idle');
    this.failure.set(null);
  }

  private loadFree(): void {
    this.appointments.free().subscribe({
      next: (slots) => this.free.set(slots),
      error: (error) => this.failure.set(httpErrorMessage(error)),
    });
  }
}

/** The server explains why, for example a time just taken by someone else. */
function reason(error: unknown): string {
  const message =
    error instanceof HttpErrorResponse
      ? (error.error as { message?: string } | null)?.message
      : null;
  return message || httpErrorMessage(error);
}
