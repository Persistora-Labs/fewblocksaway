import { expect, test } from '@playwright/test';
import { apiCall, apiMember, inDays, uniqueName, useToken } from './helpers';

test('an organizer announces a change, adds a co-organizer and duplicates the activity', async ({ page, request, browser }) => {
  const host = await apiMember(request, uniqueName('host'));
  const guest = await apiMember(request, uniqueName('guest'));
  const created = await apiCall(request, host, 'POST', '/v1/activities', {
    title: 'Thursday pickleball',
    description: 'Paddles to share.',
    category: 'sports',
    interests: ['pickleball'],
    startsAt: inDays(2, 18),
    venueName: 'Bond Park courts',
    location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
    maxParticipants: 8,
  });
  expect(created.status).toBe(201);
  const id = (created.body!.activity as { id: string }).id;
  expect((await apiCall(request, guest, 'POST', `/v1/activities/${id}/join`)).status).toBe(200);

  await useToken(page, host);
  await page.goto(`/a/${id}`);
  await page.getByLabel('Message to everyone going').fill('Courts 3 and 4 tonight');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Sent to 1 person going')).toBeVisible();
  await page.getByRole('button', { name: 'Co-organizer' }).click();
  await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();

  await page.getByRole('link', { name: 'Duplicate' }).click();
  await expect(page.getByText(/Copied from “Thursday pickleball”/)).toBeVisible();
  await expect(page.getByLabel('What’s happening?')).toHaveValue('Thursday pickleball');

  // The participant (own session) gets the announcement, and now sees it as a co-organizer.
  const guestContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const guestPage = await guestContext.newPage();
  await useToken(guestPage, guest);
  await guestPage.goto('/notifications');
  await expect(guestPage.getByText(/Courts 3 and 4 tonight/)).toBeVisible();
  await guestPage.goto(`/a/${id}`);
  await expect(guestPage.getByRole('heading', { name: 'Organizer tools' })).toBeVisible();
  await expect(guestPage.getByRole('button', { name: /Cancel/ })).toHaveCount(0);
  await guestContext.close();
});

test('a circle invite link joins a private circle without approval', async ({ page, request }) => {
  const owner = await apiMember(request, uniqueName('owner'));
  const guest = await apiMember(request, uniqueName('guest'));
  const circle = await apiCall(request, owner, 'POST', '/v1/circles', {
    name: `Morning walkers ${Date.now() % 100000}`,
    description: 'Early walks around Lake Johnson.',
    visibility: 'private',
    interests: ['hiking'],
    location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
  });
  expect(circle.status).toBe(201);
  const circleId = (circle.body!.circle as { id: string }).id;
  const invite = await apiCall(request, owner, 'POST', `/v1/circles/${circleId}/invites`, { maxUses: 5, expiresInDays: 7 });
  expect(invite.status).toBe(201);
  const code = (invite.body!.invite as { code: string }).code;

  await useToken(page, guest);
  await page.goto(`/join/${code}`);
  await expect(page.getByText('You’re invited to join')).toBeVisible();
  await page.getByRole('button', { name: 'Join circle' }).click();
  await expect(page).toHaveURL(/\/c\//);
  await expect(page.getByRole('tab', { name: 'Members' })).toBeVisible();
});
