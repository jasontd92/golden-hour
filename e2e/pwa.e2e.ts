import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

// why: offline specs need the service worker; elsewhere its precache contends with the navigation under test
test.use({ serviceWorkers: 'allow' });

test('the manifest is linked and installable as a standalone dark app', async ({ page, request }) => {
	await page.goto('/');
	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	expect(href).toBeTruthy();
	const manifest = await (await request.get(new URL(href ?? '', page.url()).href)).json();
	expect(manifest).toMatchObject({
		name: 'Golden Hour',
		display: 'standalone',
		start_url: '/',
		theme_color: '#06090b',
		background_color: '#06090b'
	});
	for (const icon of manifest.icons as { src: string }[]) {
		expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
	}
});

test('after the first load, Today, Week and a Rules page never opened before render offline',async ({ page, context }) => {
	await openOn(page, '2026-11-17');
	await expect(page.getByRole('heading', { level: 1, name: 'Press + Pull-ups' })).toBeVisible();
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
	});

	await context.setOffline(true);
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Press + Pull-ups' })).toBeVisible();
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plan' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await page.getByRole('link', { name: /Long run/ }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Long run' })).toBeVisible();

	await page.goto('/rules');
	const sections = page.locator('main details > summary');
	await expect(sections.first()).toHaveText('Start here');
	await expect(sections.last()).toHaveText('After every session');
});
