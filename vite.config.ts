import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		})
	],
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['{src,lint,scripts,e2e}/**/*.spec.ts'],
		// why: the coach tick logs why its checks failed from this output, so a saved failure that a passing test prints must not be in it
		silent: 'passed-only',
		// why: specs that start processes pass Vitest's 5 s and 10 s defaults on a busy machine, and one timeout in the unattended coach tick throws away a paid week
		testTimeout: 30_000,
		// why: one hook runs several processes in a row to prepare a whole spec, so it needs longer than a test; 60 s is what the slowest specs already set by hand
		hookTimeout: 60_000
	}
});
