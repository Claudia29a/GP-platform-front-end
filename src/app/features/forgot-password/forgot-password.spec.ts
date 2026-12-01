import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AccountApiService } from '../../core/auth/account-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ForgotPassword } from './forgot-password';

describe('[component] ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let page: HTMLElement;
  let api: { forgotPassword: ReturnType<typeof vi.fn>; resetPassword: ReturnType<typeof vi.fn> };
  let signIn: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    api = {
      forgotPassword: vi.fn().mockReturnValue(of(undefined)),
      resetPassword: vi
        .fn()
        .mockReturnValue(of({ token: 'reset-token', tokenType: 'Bearer', expiresIn: 3600 })),
    };
    signIn = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideRouter([]),
        { provide: AccountApiService, useValue: api },
        { provide: AuthService, useValue: { signIn } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ForgotPassword);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function type(selector: string, value: string): Promise<void> {
    const input = page.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function click(name: string): Promise<void> {
    Array.from(page.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === name)!
      .click();
    await fixture.whenStable();
  }

  async function askForCode(email = 'anna@example.com'): Promise<void> {
    await type('#forgot-email', email);
    await click('Send code');
  }

  async function setPassword(code: string, password: string, repeat = password): Promise<void> {
    await type('#reset-code', code);
    await type('#reset-password', password);
    await type('#reset-repeat', repeat);
    await click('Set new password');
  }

  it('User story nr 12 AC1 AC2: sends a code and gives the same answer for every address', async () => {
    await askForCode('  Anna@Example.com ');

    expect(api.forgotPassword).toHaveBeenCalledWith('anna@example.com');
    expect(page.querySelector('[role=status]')?.textContent).toContain(
      'If this address has a CareBridge account, we sent a code to it.',
    );
    expect(page.querySelector('#reset-code')).not.toBeNull();
  });

  it('User story nr 12 AC1: asks for a valid address first', async () => {
    await click('Send code');
    expect(page.textContent).toContain('Please enter your email address.');

    await askForCode('not-an-address');
    expect(page.textContent).toContain('Please enter a valid email address.');
    expect(api.forgotPassword).not.toHaveBeenCalled();
  });

  it('User story nr 12 AC3: the right code and a good password sign the user in', async () => {
    await askForCode();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await setPassword('123456', 'NewSecret2');

    expect(api.resetPassword).toHaveBeenCalledWith('anna@example.com', '123456', 'NewSecret2');
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledWith('reset-token'));
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('User story nr 12 AC4: shows the password rules and checks the fields before sending', async () => {
    await askForCode();

    await type('#reset-password', 'weakpass');
    expect(Array.from(page.querySelectorAll('.rules li.met'), (li) => li.textContent)).toHaveLength(
      1,
    );

    await setPassword('12ab', 'weakpass', 'other');
    expect(page.textContent).toContain('Please type the 6-digit code from the email.');
    expect(page.textContent).toContain('Your new password does not meet all the rules yet.');
    expect(page.textContent).toContain('The two passwords are not the same.');
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it('User story nr 12 AC4: a wrong code gets a clear message, and a new code can be sent', async () => {
    await askForCode();
    api.resetPassword.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, url: '/api/account/accounts/password/reset' }),
      ),
    );

    await setPassword('000000', 'NewSecret2');
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'This code is not correct or has expired.',
    );
    expect(signIn).not.toHaveBeenCalled();

    await click('Send a new code');
    expect(api.forgotPassword).toHaveBeenCalledTimes(2);
  });

  it('User story nr 12: links back to signing in', () => {
    expect(page.querySelector('a.back')?.getAttribute('href')).toBe('/sign-in');
  });
});
