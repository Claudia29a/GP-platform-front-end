import { expect, test } from '@playwright/test';

// Extra feature nr 4, experiment 4: a release without X-Frame-Options passed every check and reached users, because
// only the smoke test on the live site looked at the headers. The real web server (nginx) runs in these tests, so a
// missing security header now stops the release before it is deployed.
test.describe('[e2e] Security headers', () => {
  for (const path of ['/', '/a/page/that/the/app/routes']) {
    test(`the page ${path} is sent with its security headers`, async ({ request }) => {
      const headers = (await request.get(path)).headers();

      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['content-security-policy']).toMatch(/^default-src 'self';/);
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    });
  }
});
