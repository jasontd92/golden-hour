import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import config from '../vite.config.ts';
import { failureReason } from './coach-tick.ts';

const repo = process.cwd();

describe('claim: the cause the tick logs for a failed test run is the test that failed', () => {
	it("under the repo's own test settings, a saved failure printed by a passing test is not named, and the failing test is, with what it printed, from coloured output as in CI (rules out printing every test's output, as on 2026-12-25, or none, and reading the lines with their colour codes left in)", () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'tick-test-output-'));
		try {
			mkdirSync(path.join(dir, 'scripts'));
			symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'));
			// why: only the repo's test settings are taken, since its Svelte plugin needs the whole app
			writeFileSync(path.join(dir, 'vitest.config.mjs'), `export default { test: ${JSON.stringify(config.test)} };\n`);
			writeFileSync(path.join(dir, 'scripts/passes.spec.ts'), "import { expect, it } from 'vitest';\nit('passes', () => { console.error(' FAIL  saved.spec.ts > saved failure\\nError: saved cause'); expect(1).toBe(1); });\n");
			// why: joined when it runs, because the failure report quotes this source line whether or not its output is shown
			writeFileSync(path.join(dir, 'scripts/fails.spec.ts'), "import { expect, it } from 'vitest';\nit('really fails', () => { console.error(['printed by', 'the failing test'].join(' '));expect(1, 'real cause').toBe(2); });\n");
			const { CI: _, GITHUB_ACTIONS: __, VITEST: ___, NO_COLOR: ____, ...env } = process.env;
			const run = spawnSync(process.execPath, [path.join(repo, 'node_modules/vitest/vitest.mjs'), '--run'], { cwd: dir, env: { ...env, FORCE_COLOR: '1' }, encoding: 'utf8', timeout: 60_000 });
			const output = `${run.stdout}${run.stderr}`;
			expect(run.status, output).toBe(1);
			expect(output, 'the run is coloured, as in CI').toContain('\u001b[');
			expect(stripVTControlCharacters(output)).toMatch(/1 failed \| 1 passed/);
			expect(output).toContain('printed by the failing test');
			const reason = failureReason(output);
			expect(reason).toContain('really fails');
			expect(reason).toContain('real cause');
			expect(reason).not.toContain('saved');
			expect(reason).not.toContain('\u001b');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}, 60_000);
});
