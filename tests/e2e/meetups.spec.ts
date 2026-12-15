import { expect, test } from '@playwright/test';
import { apiCall, apiMember, inDays, uniqueName, useToken } from './helpers';

test('a full activity offers its waitlist, and a freed spot goes to the first person waiting', async ({ page, request }) => {
  const host = await apiMember(request, uniqueName('host'));
  const first = await apiMember(request, uniqueName('first'));
  const waiter = await apiMember(request, uniqueName('waiter'));
  const created = await apiCall(request, host, 'POST', '/v1/activities', {
    title: 'Badminton doubles',
    description: 'Friendly games, all levels.',
    category: 'sports',
    interests: ['badminton'],
    startsAt: inDays(2),
    venueName: 'Bond Park community center',
    location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
    maxParticipants: 2,
  });
  expect(created.status).toBe(201);
  const id = (created.body!.activity as { id: string }).id;
  expect((await apiCall(request, first, 'POST', `/v1/activities/${id}/join`)).status).toBe(200);

  await useToken(page, waiter);
  await page.goto(`/a/${id}`);
  await expect(page.getByText(/2 of 2 going · full/)).toBeVisible();
  await page.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(page.getByRole('button', { name: /On the waitlist/ })).toBeVisible();

  // The first participant drops out: the waiting member is moved in and notified.
  expect((await apiCall(request, first, 'DELETE', `/v1/activities/${id}/join`)).status).toBe(200);
  await page.reload();
  await expect(page.getByRole('button', { name: /You’re going/ })).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByText(/A spot opened up/)).toBeVisible();
});

test('members save an activity, add it to their calendar and get messaging-app invite links', async ({ page, request }) => {
  const host = await apiMember(request, uniqueName('organizer'));
  const guest = await apiMember(request, uniqueName('guest'));
  const created = await apiCall(request, host, 'POST', '/v1/activities', {
    title: 'Morning hike at Umstead',
    description: 'Easy 5 miles.',
    category: 'outdoors',
    interests: ['hiking'],
    startsAt: inDays(3, 9),
    venueName: 'Reedy Creek trailhead parking',
    location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
    maxParticipants: 10,
    repeat: { every: 'week', count: 3 },
  });
  expect(created.status).toBe(201);
  const id = (created.body!.activity as { id: string }).id;

  await useToken(page, guest);
  await page.goto(`/a/${id}`);
  await expect(page.getByText(/Repeats weekly/)).toBeVisible();

  await page.getByRole('button', { name: 'Save for later' }).click();
  await expect(page.getByRole('button', { name: 'Remove from saved' })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('morning-hike-at-umstead.ics');
  const ics = await (await file.createReadStream()).toArray();
  const text = Buffer.concat(ics).toString('utf8');
  expect(text).toContain('BEGIN:VEVENT');
  expect(text).toContain('TRIGGER:-PT120M');
  expect(text).not.toMatch(/ORGANIZER|GEO:/);

  await page.getByRole('button', { name: 'Invite people' }).click();
  const whatsapp = page.getByRole('link', { name: 'WhatsApp' });
  await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Morning%20hike%20at%20Umstead/);
  await expect(page.getByRole('link', { name: 'Text message' })).toHaveAttribute('href', /^sms:/);
  await page.keyboard.press('Escape');

  await page.goto('/me');
  await page.getByRole('tab', { name: 'Saved' }).click();
  await expect(page.getByRole('link', { name: 'Morning hike at Umstead' })).toBeVisible();
});
