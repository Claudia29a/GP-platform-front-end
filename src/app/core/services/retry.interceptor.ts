import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { retry, throwError, timer } from 'rxjs';

/** How long to wait before the first retry; the second waits twice as long. */
export const RETRY_DELAY_MS = new InjectionToken<number>('RETRY_DELAY_MS', { factory: () => 1000 });

/** No connection, or the platform answering for a moment that the app is not there yet. */
const TRANSIENT = [0, 502, 503, 504];

/**
 * User story nr 17: during a release there can be a moment in which a service is switching to its new version. A
 * read (GET) that hits that moment is tried again, up to twice, so the user notices nothing. Requests that send or
 * change something are never repeated, and real answers (not signed in, not found, invalid) are passed on at once.
 */
export const retryInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method !== 'GET') {
    return next(request);
  }
  const delay = inject(RETRY_DELAY_MS);
  return next(request).pipe(
    retry({
      count: 2,
      delay: (error, attempt) =>
        error instanceof HttpErrorResponse && TRANSIENT.includes(error.status) ? timer(delay * attempt) : throwError(() => error),
    }),
  );
};
