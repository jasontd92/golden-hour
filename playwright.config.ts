import { defineConfig, devices } from '@playwright/test';
import { e2eServerEnv } from './e2e/sync-env.ts';

const desktopSpecs = '**/*.desktop.e2e.ts';
const liveSpec = '**/live.e2e.ts';
const livePort = 4174;
// why: a host run (no Docker) would play the timer beeps through the speakers; CI's container has no speakers and stays as it was. WebKit has no mute flag, so e2e/test.ts silences it
const muted = process.env.CI ? {} : { launchOptions: { args: ['--mute-audio'] } };

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	outputDir: 'test-results',
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['list'], ['github']] : 'list',
	// why: two builds. 4173 is the app on the frozen plan in e2e/fixtures (e2e/frozen-plan.ts), for every spec about the app's behaviour; 4174 is the app exactly as it ships, on the live plan/ and head-coach/, for live.e2e.ts alone. Playwright starts them one after the other, so the builds never overlap
	webServer: [
		{ command: 'vite build --config e2e/frozen-plan.vite.ts && vite preview --config e2e/frozen-plan.vite.ts --port 4173 --strictPort', port: 4173, env: e2eServerEnv },
		{ command: `vite build && vite preview --port ${livePort} --strictPort`, port: livePort, env: e2eServerEnv }
	],
	use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block', trace: 'retain-on-failure' },
	projects: [
		{ name: 'mobile-webkit', testIgnore: [desktopSpecs, liveSpec], use: { ...devices['iPhone 15'] } },
		{ name: 'mobile-chromium', testIgnore: [desktopSpecs, liveSpec], use: { ...devices['Pixel 7'], ...muted } },
		{
			name: 'desktop-chromium',
			testMatch: desktopSpecs,
			use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...muted }
		},
		// why: one engine keeps it short; at the iPhone's width, the narrower of the two phones
		{ name: 'live', testMatch: liveSpec, use: { ...devices['Pixel 7'], viewport: devices['iPhone 15'].viewport, baseURL: `http://localhost:${livePort}`, ...muted } }
	]
});
