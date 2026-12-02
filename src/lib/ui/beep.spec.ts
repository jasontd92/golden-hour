import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe('beeps are best effort', () => {
	it('unlock and beep do not throw where there is no Web Audio and no vibrate, as in Node (rules out an unguarded AudioContext or navigator.vibrate)', async () => {
		expect('AudioContext' in globalThis).toBe(false);
		const { beep, unlockAudio } = await import('./beep.ts');
		expect(() => {
			unlockAudio();
			beep();
			beep(true);
		}).not.toThrow();
	});

	it('unlock and beep do not throw when creating the AudioContext throws (rules out a crash when audio is blocked)', async () => {
		vi.stubGlobal(
			'AudioContext',
			class {
				constructor() {
					throw new Error('NotAllowedError');
				}
			}
		);
		const { beep, unlockAudio } = await import('./beep.ts');
		expect(() => {
			unlockAudio();
			beep();
			beep(true);
		}).not.toThrow();
	});
});
