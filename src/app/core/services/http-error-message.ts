import { HttpErrorResponse } from '@angular/common/http';

/** Turns an HTTP error into a message that can be shown to the user. */
export function httpErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Something went wrong. Please try again.';
  }
  switch (error.status) {
    // Extra feature nr 4: no connection, or the platform saying the app is not ready (502, 503, 504), as when the
    // database was stopped on purpose. A patient cannot fix this, so: what is going on and what to do.
    case 0:
    case 502:
    case 503:
    case 504:
      return 'CareBridge is temporarily unavailable. Please try again in a few minutes.';
    case 400:
      return 'Some answers are missing or not valid. Please check the form.';
    case 401:
      return 'Your session has ended. Please sign in again.';
    case 403:
      return 'Your account does not have access to this.';
    case 404:
      return 'This question could not be found.';
    default:
      return `Something went wrong on the server (error ${error.status}). Please try again.`;
  }
}
