import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { MyDataService } from '../../../core/services/my-data.service';
import { httpErrorMessage } from '../../../core/services/http-error-message';

const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Plain-language messages for the answers of the Account Service when changing the address (User story nr 11). */
export function emailChangeErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 400:
        return error.url?.endsWith('/confirm')
          ? 'This code is not correct or has expired. Please check the email or ask for a new code.'
          : 'Please enter a new, valid email address.';
      case 403:
        return 'Your password is not correct.';
      case 409:
        return 'This email address already has an account.';
      case 422:
        return 'No email can be delivered to this address. Please check it for typos, for example gmial.com instead of gmail.com.';
      case 429: {
        const seconds = Number(error.headers.get('Retry-After'));
        if (!seconds) {
          return 'Too many wrong passwords. Please try again in 15 minutes.';
        }
        const minutes = Math.ceil(seconds / 60);
        return minutes <= 1
          ? 'Please wait a minute before asking for a new code.'
          : `Please wait ${minutes} minutes before trying again.`;
      }
    }
  }
  return httpErrorMessage(error);
}

/**
 * User story nr 11: change the email address of a password account. The current password is asked again, and the
 * new address must be proven with the code sent to it; nothing changes until then. Google accounts change it at Google.
 */
@Component({
  selector: 'app-change-email',
  imports: [ReactiveFormsModule],
  templateUrl: './change-email.html',
  styleUrl: './change-email.scss',
})
export class ChangeEmail {
  private readonly myData = inject(MyDataService);
  private readonly form = inject(NonNullableFormBuilder);

  readonly currentEmail = input.required<string>();
  readonly passwordAccount = input.required<boolean>();
  /** The new address, once it is in use. */
  readonly changed = output<string>();

  protected readonly newEmail = this.form.control('');
  protected readonly password = this.form.control('');
  protected readonly code = this.form.control('');
  protected readonly step = signal<'address' | 'code' | 'done'>('address');
  protected readonly sentTo = signal('');
  protected readonly emailError = signal<string | null>(null);
  protected readonly passwordError = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected async sendCode(): Promise<void> {
    const email = this.newEmail.value.trim().toLowerCase();
    const password = this.password.value;
    this.emailError.set(
      !email
        ? 'Please enter your new email address.'
        : !ADDRESS.test(email)
          ? 'Please enter a valid email address.'
          : email === this.currentEmail().toLowerCase()
            ? 'This is already your email address.'
            : null,
    );
    this.passwordError.set(password ? null : 'Please enter your current password.');
    if (this.emailError() || this.passwordError()) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.myData.requestEmailChange(email, password), {
        defaultValue: undefined,
      });
      this.sentTo.set(email);
      this.code.reset();
      this.step.set('code');
    });
  }

  protected async confirm(): Promise<void> {
    const code = this.code.value.trim();
    this.codeError.set(
      /^\d{6}$/.test(code) ? null : 'Please type the 6-digit code from the email.',
    );
    if (this.codeError()) {
      return;
    }
    await this.run(async () => {
      await this.myData.confirmEmailChange(code);
      this.password.reset();
      this.step.set('done');
      this.changed.emit(this.sentTo());
    });
  }

  protected cancel(): void {
    this.step.set('address');
    this.failure.set(null);
    this.code.reset();
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.failure.set(null);
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      this.failure.set(emailChangeErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
