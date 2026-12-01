import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AccountApiService } from '../../core/auth/account-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { MAX_PASSWORD_LENGTH, PASSWORD_RULES } from '../../core/auth/password-rules';
import { httpErrorMessage } from '../../core/services/http-error-message';

const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * User story nr 12: "Forgot your password?". A code goes to the address if it has an account; the screen says the
 * same either way. With the code and a new password that meets the rules, the user is signed in.
 */
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.scss',
})
export class ForgotPassword {
  private readonly api = inject(AccountApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly form = inject(NonNullableFormBuilder);

  protected readonly rules = PASSWORD_RULES;
  protected readonly maxPasswordLength = MAX_PASSWORD_LENGTH;
  protected readonly email = this.form.control('');
  protected readonly code = this.form.control('');
  protected readonly password = this.form.control('');
  protected readonly repeat = this.form.control('');
  protected readonly newPassword = toSignal(this.password.valueChanges, { initialValue: '' });

  protected readonly step = signal<'email' | 'reset'>('email');
  protected readonly sentTo = signal('');
  protected readonly emailError = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);
  protected readonly passwordError = signal<string | null>(null);
  protected readonly repeatError = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected async sendCode(): Promise<void> {
    const email = this.step() === 'email' ? this.email.value.trim().toLowerCase() : this.sentTo();
    this.emailError.set(
      !email
        ? 'Please enter your email address.'
        : ADDRESS.test(email)
          ? null
          : 'Please enter a valid email address.',
    );
    if (this.emailError()) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.api.forgotPassword(email), { defaultValue: undefined });
      this.sentTo.set(email);
      this.step.set('reset');
    });
  }

  protected async setPassword(): Promise<void> {
    const code = this.code.value.trim();
    const password = this.password.value;
    this.codeError.set(
      /^\d{6}$/.test(code) ? null : 'Please type the 6-digit code from the email.',
    );
    this.passwordError.set(
      this.rules.every((rule) => rule.test(password))
        ? null
        : 'Your new password does not meet all the rules yet.',
    );
    this.repeatError.set(
      this.repeat.value === password ? null : 'The two passwords are not the same.',
    );
    if (this.codeError() || this.passwordError() || this.repeatError()) {
      return;
    }
    await this.run(async () => {
      const response = await firstValueFrom(this.api.resetPassword(this.sentTo(), code, password));
      await this.auth.signIn(response.token);
      await this.router.navigate(['/']);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.failure.set(null);
    this.busy.set(true);
    try {
      await action();
    } catch (error) {
      this.failure.set(
        error instanceof HttpErrorResponse && error.status === 400
          ? 'This code is not correct or has expired. Please check the email or ask for a new code.'
          : httpErrorMessage(error),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
