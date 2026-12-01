import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { MyDataService } from '../../../core/services/my-data.service';
import { ChangeEmail, emailChangeErrorMessage } from './change-email';

describe('[component] ChangeEmail', () => {
  let fixture: ComponentFixture<ChangeEmail>;
  let page: HTMLElement;
  let myData: {
    requestEmailChange: ReturnType<typeof vi.fn>;
    confirmEmailChange: ReturnType<typeof vi.fn>;
  };
  let changed: string[];

  async function render(passwordAccount = true): Promise<void> {
    myData = {
      requestEmailChange: vi.fn().mockReturnValue(of(undefined)),
      confirmEmailChange: vi.fn().mockResolvedValue(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [ChangeEmail],
      providers: [{ provide: MyDataService, useValue: myData }],
    }).compileComponents();
    fixture = TestBed.createComponent(ChangeEmail);
    fixture.componentRef.setInput('currentEmail', 'anna@example.com');
    fixture.componentRef.setInput('passwordAccount', passwordAccount);
    changed = [];
    fixture.componentInstance.changed.subscribe((email: string) => changed.push(email));
    page = fixture.nativeElement;
    await fixture.whenStable();
  }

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

  async function askForCode(email = 'anna.new@example.org', password = 'Secret12'): Promise<void> {
    await type('#new-email', email);
    await type('#current-password', password);
    await click('Send code');
  }

  it('User story nr 11 AC1: sends a code to the new address after the password', async () => {
    await render();

    await askForCode();

    expect(myData.requestEmailChange).toHaveBeenCalledWith('anna.new@example.org', 'Secret12');
    expect(page.querySelector('[role=status]')?.textContent).toContain(
      'We sent a code to anna.new@example.org',
    );
    expect(page.querySelector('#email-code')).not.toBeNull();
  });

  it('User story nr 11 AC4: checks the fields before anything is sent', async () => {
    await render();

    await click('Send code');
    expect(page.textContent).toContain('Please enter your new email address.');
    expect(page.textContent).toContain('Please enter your current password.');

    await askForCode('not-an-address');
    expect(page.textContent).toContain('Please enter a valid email address.');

    await askForCode('ANNA@example.com');
    expect(page.textContent).toContain('This is already your email address.');
    expect(myData.requestEmailChange).not.toHaveBeenCalled();
  });

  it('User story nr 11 AC2: the right code changes the address and tells the page', async () => {
    await render();
    await askForCode();

    await type('#email-code', '123456');
    await click('Confirm new address');

    expect(myData.confirmEmailChange).toHaveBeenCalledWith('123456');
    expect(page.querySelector('[role=status]')?.textContent).toContain(
      'Your email address has been changed to anna.new@example.org.',
    );
    expect(changed).toEqual(['anna.new@example.org']);
  });

  it('User story nr 11 AC3: a wrong code gets a clear message, and a new code can be sent', async () => {
    await render();
    await askForCode();
    myData.confirmEmailChange.mockRejectedValue(
      new HttpErrorResponse({ status: 400, url: '/api/account/accounts/me/email/confirm' }),
    );

    await type('#email-code', '000000');
    await click('Confirm new address');
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'This code is not correct or has expired.',
    );

    await click('Send a new code');
    expect(myData.requestEmailChange).toHaveBeenCalledTimes(2);
    expect(changed).toEqual([]);
  });

  it('User story nr 11 AC3: the code must be six digits', async () => {
    await render();
    await askForCode();

    await type('#email-code', '12ab');
    await click('Confirm new address');

    expect(page.textContent).toContain('Please type the 6-digit code from the email.');
    expect(myData.confirmEmailChange).not.toHaveBeenCalled();
  });

  it('User story nr 11 AC4: explains why the server refused', async () => {
    await render();
    myData.requestEmailChange.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 403, url: '/api/account/accounts/me/email' }),
      ),
    );

    await askForCode();

    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'Your password is not correct.',
    );
    expect(page.querySelector('#email-code')).toBeNull();
  });

  it('User story nr 11 AC7: a Google account changes its address at Google', async () => {
    await render(false);

    expect(page.textContent).toContain('Your email address is managed by Google.');
    expect(page.querySelector('#new-email')).toBeNull();
  });
});

describe('[unit] emailChangeErrorMessage', () => {
  const error = (status: number, retryAfter?: string) =>
    new HttpErrorResponse({
      status,
      headers: retryAfter ? new HttpHeaders({ 'Retry-After': retryAfter }) : undefined,
    });

  it('User story nr 11 AC4: names the reason for each refusal', () => {
    expect(emailChangeErrorMessage(error(403))).toBe('Your password is not correct.');
    expect(emailChangeErrorMessage(error(409))).toBe('This email address already has an account.');
    expect(emailChangeErrorMessage(error(422))).toContain(
      'No email can be delivered to this address.',
    );
    expect(emailChangeErrorMessage(error(400))).toBe('Please enter a new, valid email address.');
    expect(emailChangeErrorMessage(error(429, '60'))).toBe(
      'Please wait a minute before asking for a new code.',
    );
    expect(emailChangeErrorMessage(error(429, '1800'))).toBe(
      'Please wait 30 minutes before trying again.',
    );
    expect(emailChangeErrorMessage(error(429))).toBe(
      'Too many wrong passwords. Please try again in 15 minutes.',
    );
  });
});
