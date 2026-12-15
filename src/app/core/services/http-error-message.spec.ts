import { HttpErrorResponse } from '@angular/common/http';

import { httpErrorMessage } from './http-error-message';

describe('[unit] httpErrorMessage', () => {
  const forStatus = (status: number) => httpErrorMessage(new HttpErrorResponse({ status }));

  it('explains each status the back-end uses in plain words', () => {
    expect(forStatus(400)).toContain('Some answers are missing or not valid');
    expect(forStatus(401)).toContain('Your session has ended');
    expect(forStatus(403)).toContain('does not have access');
    expect(forStatus(404)).toContain('could not be found');
  });

  // Extra feature nr 4: with the database stopped on purpose, users got "error 503", or a message meant for developers.
  it('says CareBridge is temporarily unavailable when it cannot be reached or is not ready', () => {
    for (const status of [0, 502, 503, 504]) {
      expect(forStatus(status)).toBe('CareBridge is temporarily unavailable. Please try again in a few minutes.');
    }
  });

  it('never tells a patient to check the back-end', () => {
    expect(forStatus(0)).not.toContain('back-end');
  });

  it('mentions the status for other server errors', () => {
    expect(forStatus(500)).toContain('error 500');
  });

  it('has a general message for errors that are not HTTP errors', () => {
    expect(httpErrorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});
