import { expect, test } from '@playwright/test';
import { apiCall, apiMember, uniqueName, useToken } from './helpers';

test('an expired or invalid session returns to the signed-out page without breaking', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('nc.session', JSON.stringify({ accessToken: 'x'.repeat(40), expiresAt: Date.now() + 3600_000 }));
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find your people');
  expect(await page.evaluate(() => localStorage.getItem('nc.session'))).toBeNull();
  expect(errors).toEqual([]);
});

test('a member exports their data and deletes their account', async ({ page, request }) => {
  const username = uniqueName('leaver');
  const token = await apiMember(request, username);
  await useToken(page, token);
  await page.goto('/settings');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = await download;
  const body = Buffer.concat(await (await file.createReadStream()).toArray()).toString('utf8');
  const exported = JSON.parse(body) as { profile: { username: string; cell: string } };
  expect(exported.profile.username).toBe(username);
  expect(body).not.toMatch(/"lat"|"lng"/);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByLabel(`Type ${username} to confirm`).fill(username);
  await page.getByRole('button', { name: 'Permanently delete my account' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find your people');
  // The old token no longer works.
  expect((await apiCall(request, token, 'GET', '/v1/me')).status).toBe(401);
});
