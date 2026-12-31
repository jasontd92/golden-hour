import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Tone {
	hz: number;
	start: number;
	stop: number;
	peak: number;
}

// why: what beep() played before this change, in the units Web Audio multiplies a tone by
const oldPeak = 0.25;
const openedAt = 5;

let tones: Tone[];
let words: string[];
let state: 'running' | 'interrupted';
let resume: () => Promise<void>;

class Param {
	peak = 0;
	#value = 1;
	get value() {
		return this.#value;
	}
	set value(v: number) {
		this.#value = v;
		this.peak = Math.max(this.peak, v);
	}
	setValueAtTime = (v: number) => this.#to(v);
	linearRampToValueAtTime = (v: number) => this.#to(v);
	exponentialRampToValueAtTime = (v: number) => this.#to(v);
	#to(v: number) {
		this.peak = Math.max(this.peak, v);
		return this;
	}
}

class FakeAudioContext {
	currentTime = openedAt;
	destination = {};
	get state() {
		return state;
	}
	resume = () => resume();
	decodeAudioData = async (bytes: ArrayBuffer) => ({ word: new TextDecoder().decode(bytes) });
	createGain = () => ({ gain: new Param(), connect: (to: unknown) => to });
	createOscillator = () => {
		const frequency = new Param();
		let through: { gain?: Param } = {};
		let start = 0;
		return {
			type: 'sine',
			frequency,
			connect: (to: { gain?: Param }) => (through = to),
			start: (at = openedAt) => void (start = at),
			stop: (at: number) => void tones.push({ hz: frequency.value, start: start - openedAt, stop: at - openedAt, peak: through.gain?.peak ?? 1 })
		};
	};
	createBufferSource = () => {
		const source = { buffer: undefined as { word: string } | undefined, connect: (to: unknown) => to, start: () => void words.push(source.buffer!.word) };
		return source;
	};
}

class BlockedAudioContext {
	constructor() {
		throw new Error('NotAllowedError');
	}
}

async function settle(): Promise<void> {
	await vi.dynamicImportSettled();
	for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(0);
}

async function unlocked() {
	const audio = await import('./beep.ts');
	audio.unlockAudio();
	await settle();
	return audio;
}

function played(): { tones: Tone[]; words: string[] } {
	const heard = { tones: tones.toSorted((a, b) => a.start - b.start), words };
	tones = [];
	words = [];
	return heard;
}

beforeEach(() => {
	tones = [];
	words = [];
	state = 'running';
	resume = () => Promise.resolve();
	vi.useFakeTimers();
	vi.stubGlobal('AudioContext', FakeAudioContext);
	vi.stubGlobal('fetch', async (url: string) => new Response(url.includes('work') ? 'Work' : url.includes('rest') ? 'Rest' : 'neither'));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe('claim 5: loud, distinct cues', () => {
	it('every tone of every cue and beep peaks at 4 times the old 0.25 (rules out raising only one cue, or a countdown left quiet)', async () => {
		const { beep, cue } = await unlocked();
		for (const sound of [() => beep(), () => beep(true), () => cue('work'), () => cue('rest'), () => cue('end')]) {
			sound();
			const heard = played();
			expect(heard.tones.length).toBeGreaterThan(0);
			for (const tone of heard.tones) expect(tone.peak).toBeGreaterThanOrEqual(4 * oldPeak);
		}
	});

	it('work and rest differ in tones and in word, and the finish, the long tone and the countdown beep each differ from both, wordless (rules out one tune with two words, or swapped words)', async () => {
		const { beep, cue } = await unlocked();
		const hear = (sound: () => void) => {
			sound();
			return played();
		};
		const [work, rest, end, long, short] = [hear(() => cue('work')), hear(() => cue('rest')), hear(() => cue('end')), hear(() => beep(true)), hear(() => beep())];
		expect([work, rest, end, long, short].map((s) => s.words)).toEqual([['Work'], ['Rest'], [], [], []]);
		expect(new Set([work, rest, end, long, short].map((s) => JSON.stringify(s.tones))).size).toBe(5);
		expect(work.tones.map((t) => t.hz)).not.toEqual(rest.tones.map((t) => t.hz));
		expect([long.tones.length, short.tones.length]).toEqual([1, 1]);
		expect(long.tones[0]!.stop).toBeGreaterThan(2 * short.tones[0]!.stop);
	});

	it('when the spoken words cannot be fetched the tones still play (rules out a cue lost with its word when offline)', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		const { cue } = await unlocked();
		cue('work');
		const heard = played();
		expect(heard.tones.length).toBeGreaterThan(0);
		expect(heard.words).toEqual([]);
	});
});

describe('claim 5: audio that is missing, blocked or interrupted never throws, and nothing sounds late', () => {
	const kinds = ['work', 'rest', 'end'] as const;

	it.each([
		['no Web Audio', undefined],
		['a context that cannot be made', BlockedAudioContext]
	])('%s: every cue is silent, before and after an unlock (rules out an unguarded context)', async (_what, context) => {
		vi.stubGlobal('AudioContext', context);
		const { cue, unlockAudio } = await import('./beep.ts');
		expect(() => {
			for (const kind of kinds) cue(kind);
			unlockAudio();
			for (const kind of kinds) cue(kind);
		}).not.toThrow();
		await settle();
		expect(played()).toEqual({ tones: [], words: [] });
	});

	it('an interruption that will not end drops the cue with no unhandled rejection (rules out a floating promise)', async () => {
		const unhandled = vi.fn();
		process.on('unhandledRejection', unhandled);
		const { cue, unlockAudio } = await unlocked();
		state = 'interrupted';
		resume = () => Promise.reject(new Error('InvalidStateError'));
		expect(() => {
			cue('work');
			unlockAudio();
		}).not.toThrow();
		await settle();
		vi.useRealTimers();
		await new Promise((done) => setTimeout(done, 20));
		process.off('unhandledRejection', unhandled);
		expect(unhandled).not.toHaveBeenCalled();
		expect(played().tones).toEqual([]);
	});

	it.each([
		[100, ['Work']],
		[5000, []]
	])('a work cue asked for while interrupted, with the sound back after %i ms, says %j (rules out giving up on any interruption, or Work spoken in the middle of the rest)', async (ms, expected) => {
		const { cue } = await unlocked();
		state = 'interrupted';
		resume = () =>
			new Promise((done) => {
				setTimeout(() => {
					state = 'running';
					done();
				}, ms);
			});
		cue('work');
		await vi.advanceTimersByTimeAsync(ms + 1);
		await settle();
		const heard = played();
		expect(heard.words).toEqual(expected);
		expect(heard.tones.length > 0).toBe(expected.length > 0);
	});
});
