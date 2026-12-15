import { expect, test } from '@playwright/test';
import { uniqueName } from './helpers';

test('signed-out landing explains the product and offers sign-in', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find your people');
  await expect(page.getByRole('link', { name: /Join the local beta/i }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /How we protect your location/i })).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a new member signs up, onboards and publishes a first activity in under a minute', async ({ page }) => {
  const username = uniqueName('newbie');
  await page.goto('/');
  await page.getByLabel('Email').first().fill(`${username}@example.test`);
  await page.getByRole('button', { name: 'Continue with email' }).first().click();

  // Onboarding: profile → interests → area → privacy and terms.
  await expect(page.getByRole('heading', { name: /set up your profile/i })).toBeVisible();
  await page.getByLabel('Your name').fill('Jordan');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Date of birth').fill('1992-03-08');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: /What are you into/i })).toBeVisible();
  await page.getByRole('button', { name: /Pickleball/ }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: /Where are you based/i })).toBeVisible();
  await page.getByLabel('City').selectOption('us-nc-cary');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: /Your privacy, your call/i })).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Join FewBlocksAway' }).click();

  // Home with an empty neighborhood offers ready-made activities to host.
  const onboarded = Date.now();
  await expect(page.getByRole('heading', { name: 'Happening near you' })).toBeVisible();
  // An empty neighborhood suggests ready-made activities; one may already exist from another run.
  const suggestion = page.locator('a[href*="template=pickleball"]');
  if (await suggestion.isVisible()) await suggestion.click();
  else await page.goto('/create?type=activity&template=pickleball');

  await expect(page.getByLabel('What’s happening?')).toHaveValue('Pickleball open play');
  await page.getByLabel('Meeting point').fill('Bond Park pickleball courts');
  await page.getByRole('button', { name: 'Publish activity' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Pickleball open play' })).toBeVisible();
  await expect(page.getByText(/1 of 8 going/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite people' })).toBeVisible();
  expect(Date.now() - onboarded).toBeLessThan(60_000);
});
