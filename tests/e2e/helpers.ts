import { randomInt } from 'node:crypto';
import { type APIRequestContext, type Page, expect } from '@playwright/test';

/** Unique per run and per project, so desktop and phone runs never collide. */
export function uniqueName(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${randomInt(1296).toString(36)}`.slice(0, 24);
}

/** Creates and onboards an account through the API (dev sign-in, local only). Returns its token. */
export async function apiMember(request: APIRequestContext, username: string, interests = ['pickleball']): Promise<string> {
  const login = await request.post('/v1/auth/dev/login', { data: { email: `${username}@example.test` } });
  expect(login.ok()).toBeTruthy();
  const { token } = (await login.json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}` };
  expect((await request.post('/v1/session', { headers, data: {} })).ok()).toBeTruthy();
  const onboard = await request.post('/v1/me/onboarding', {
    headers,
    data: {
      username,
      displayName: `Test ${username.slice(0, 10)}`,
      birthDate: '1991-04-12',
      interests,
      location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
      acceptTerms: true,
    },
  });
  expect(onboard.ok(), await onboard.text()).toBeTruthy();
  return token;
}

export async function apiCall(request: APIRequestContext, token: string, method: 'GET' | 'POST' | 'DELETE' | 'PATCH' | 'PUT', path: string, data?: unknown) {
  const res = await request.fetch(path, { method, headers: { Authorization: `Bearer ${token}` }, ...(data !== undefined ? { data } : {}) });
  return { status: res.status(), body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

/** Signs the browser in with a dev token (what the local sign-in form stores). */
export async function useToken(page: Page, token: string) {
  // Init scripts run on every navigation: seed the session once, so signing out sticks.
  await page.addInitScript((t) => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('nc.session', JSON.stringify({ accessToken: t, expiresAt: Date.now() + 6 * 86400_000 }));
  }, token);
}

export function inDays(days: number, hour = 18): string {
  const d = new Date(Date.now() + days * 86400_000);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}
