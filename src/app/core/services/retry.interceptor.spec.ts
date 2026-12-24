import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RETRY_DELAY_MS, retryInterceptor } from './retry.interceptor';

describe('[unit] retryInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([retryInterceptor])),
        provideHttpClientTesting(),
        { provide: RETRY_DELAY_MS, useValue: 0 },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  const flushLater = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('User story nr 17: a read that hits a short gap during a release is quietly tried again', async () => {
    let result: unknown;
    http.get('/api/queue').subscribe((body) => (result = body));

    backend.expectOne('/api/queue').error(new ProgressEvent('error'), { status: 0 });
    await flushLater();
    backend.expectOne('/api/queue').flush(null, { status: 503, statusText: 'Service Unavailable' });
    await flushLater();
    backend.expectOne('/api/queue').flush(['question']);

    expect(result).toEqual(['question']);
  });

  it('User story nr 17: gives up after two retries and shows the error', async () => {
    let failed = false;
    http.get('/api/queue').subscribe({ error: () => (failed = true) });

    for (let i = 0; i < 3; i++) {
      backend.expectOne('/api/queue').flush(null, { status: 502, statusText: 'Bad Gateway' });
      await flushLater();
    }

    expect(failed).toBe(true);
  });

  it('User story nr 17: never repeats a request that sends or changes something', async () => {
    let failed = false;
    http.post('/api/intakes', {}).subscribe({ error: () => (failed = true) });

    backend.expectOne('/api/intakes').error(new ProgressEvent('error'), { status: 0 });
    await flushLater();

    expect(failed).toBe(true);
    backend.expectNone('/api/intakes');
  });

  it('User story nr 17: does not retry real answers such as "not signed in" or "not found"', async () => {
    let status = 0;
    http.get('/api/queue').subscribe({ error: (error) => (status = error.status) });

    backend.expectOne('/api/queue').flush(null, { status: 401, statusText: 'Unauthorized' });
    await flushLater();

    expect(status).toBe(401);
  });
});
