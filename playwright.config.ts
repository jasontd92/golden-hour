import { defineConfig, devices } from '@playwright/test';
import { e2eServerEnv } from './e2e/sync-env.ts';

const desktopSpecs = '**/*.desktop.e2e.ts';
// why: a host run (no Docker) would play the timer beeps through the speakers; CI's container has no speakers and stays as it was. WebKit has no mute flag, so e2e/test.ts silences it
const muted = process.env.CI ? {} : { launchOptions: { args: ['--mute-audio'] } };

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	outputDir: 'test-results',
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['list'], ['github']] : 'list',
	// why: e2e/coach-history.vite.ts is the app's own config with the coach history frozen to e2e/fixtures/coach; `pnpm build` (CI's checks job, Vercel) still builds the live head-coach/ history
	webServer: { command: 'vite build --config e2e/coach-history.vite.ts && vite preview --config e2e/coach-history.vite.ts --port 4173 --strictPort', port: 4173, env: e2eServerEnv },
	use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block', trace: 'retain-on-failure' },
	projects: [
		{ name: 'mobile-webkit', testIgnore: desktopSpecs, use: { ...devices['iPhone 15'] } },
		{ name: 'mobile-chromium', testIgnore: desktopSpecs, use: { ...devices['Pixel 7'], ...muted } },
		{
			name: 'desktop-chromium',
			testMatch: desktopSpecs,
			use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...muted }
		}
	]
});
