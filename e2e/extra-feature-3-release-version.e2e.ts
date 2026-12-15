import { expect, test } from '@playwright/test';

// Extra feature nr 3: the live site says which release it runs, so the smoke test after a deploy can check that the
// commit that was just deployed is really the one answering (and the release can be followed up to production).
test.describe('[e2e] Release version', () => {
  test('the site says which release it runs, and that answer is never cached', async ({ request }) => {
    const response = await request.get('/version.json');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(response.headers()['cache-control']).toBe('no-store');
    // A full commit hash in the pipeline; "dev" when the image is built without one (locally and in this test).
    expect((await response.json()).version).toMatch(/^([0-9a-f]{40}|dev)$/);
  });
});
