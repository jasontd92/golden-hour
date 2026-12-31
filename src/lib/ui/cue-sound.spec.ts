import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Ramp {
	at: number;
	value: number;
	linear: boolean;
}
type Wave = (phase: number) => number;
interface Tone {
	hz: number;
	start: number;
	stop: number;
	shape: string;
	level: (at: number) => number;
	wave: Wave;
}

const openedAt = 5;

let tones: Tone[];
let words: string[];
let state: 'running' | 'interrupted';
let resume: () => Promise<void>;

class Param {
	value = 1;
	ramps: Ramp[] = [];
	setValueAtTime = (value: number, at: number) => this.#to({ at, value, linear: false });
	linearRampToValueAtTime = (value: number, at: number) => this.#to({ at, value, linear: true });
	exponentialRampToValueAtTime = (value: number, at: number) => this.#to({ at, value, linear: true });
	#to(ramp: Ramp) {
		this.ramps.push(ramp);
		return this;
	}
	at(time: number): number {
		const next = this.ramps.findIndex((r) => r.at > time);
		const before = this.ramps[(next === -1 ? this.ramps.length : next) - 1];
		const after = this.ramps[next];
		if (!before) return this.value;
		return after?.linear ? before.value + ((after.value - before.value) * (time - before.at)) / (after.at - before.at) : before.value;
	}
}

const plain: Record<string, Wave> = {
	sine: (x) => Math.sin(x),
	square: (x) => Math.sign(Math.sin(x)),
	sawtooth: (x) => 1 - (x % (2 * Math.PI)) / Math.PI,
	triangle: (x) => (2 / Math.PI) * Math.asin(Math.sin(x))
};

// why: Web Audio scales a periodic wave to a peak of 1 unless told not to
function periodic(real: Float32Array, imag: Float32Array, options?: { disableNormalization?: boolean }): Wave {
	const raw: Wave = (x) => real.reduce((sum, a, n) => (n === 0 ? sum : sum + a * Math.cos(n * x) + imag[n]! * Math.sin(n * x)), 0);
	const peak = options?.disableNormalization ? 1 : Math.max(...Array.from({ length: 2048 }, (_, i) => Math.abs(raw((i / 2048) * 2 * Math.PI))));
	return (x) => raw(x) / peak;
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
	createPeriodicWave = periodic;
	createOscillator = () => {
		const frequency = new Param();
		let through: { gain?: Param } = {};
		let start = 0;
		let custom: Wave | undefined;
		const node = {
			type: 'sine',
			frequency,
			setPeriodicWave: (wave: Wave) => void (custom = wave),
			connect: (to: { gain?: Param }) => (through = to),
			start: (at = openedAt) => void (start = at),
			stop: (at: number) =>
				void tones.push({
					hz: frequency.value,
					start: start - openedAt,
					stop: at - openedAt,
					shape: custom ? 'custom' : node.type,
					level: (time) => through.gain?.at(time + openedAt) ?? 1,
					wave: custom ?? plain[node.type]!
				})
		};
		return node;
	};
	createBufferSource = () => {
		const source = { buffer: undefined as { word: string } | undefined, connect: (to: unknown) => to, start: () => void words.push(source.buffer!.word) };
		return source;
	};
}

const rate = 48_000;

// why: what reaches the speakers, summed and clipped at full scale as the browser does, so two tones that overlap too loudly count as the buzz they make
function rendered(heard: Tone[]): Float64Array {
	const seconds = Math.max(...heard.map((t) => t.stop));
	return Float64Array.from({ length: Math.ceil(seconds * rate) }, (_, i) => {
		const time = i / rate;
		const sum = heard.reduce((total, t) => (time < t.start || time >= t.stop ? total : total + t.level(time) * t.wave(2 * Math.PI * t.hz * (time - t.start))), 0);
		return Math.max(-1, Math.min(1, sum));
	});
}

const rms = (samples: Float64Array) => Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);

function shareAbove(samples: Float64Array, hz: number): number {
	const size = 2 ** Math.ceil(Math.log2(samples.length));
	const re = new Float64Array(size);
	re.set(samples);
	const im = new Float64Array(size);
	for (let i = 1, j = 0; i < size; i++) {
		let bit = size >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
	}
	for (let span = 2; span <= size; span *= 2)
		for (let k = 0; k < span / 2; k++) {
			const [c, s] = [Math.cos((-2 * Math.PI * k) / span), Math.sin((-2 * Math.PI * k) / span)];
			for (let a = k; a < size; a += span) {
				const b = a + span / 2;
				const [x, y] = [re[b]! * c - im[b]! * s, re[b]! * s + im[b]! * c];
				[re[b], im[b]] = [re[a]! - x, im[a]! - y];
				[re[a], im[a]] = [re[a]! + x, im[a]! + y];
			}
		}
	let above = 0;
	let total = 0;
	for (let i = 0; i < size / 2; i++) {
		const power = re[i]! ** 2 + im[i]! ** 2;
		total += power;
		if ((i * rate) / size > hz) above += power;
	}
	return above / total;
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

const sounds = ['work', 'rest', 'end', 'long tone', 'countdown'] as const;
async function hear(name: (typeof sounds)[number]) {
	const { beep, cue } = await unlocked();
	if (name === 'long tone') beep(true);
	else if (name === 'countdown') beep();
	else cue(name);
	return played();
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

describe('claim 6: round, distinct cues, still louder than the first beep', () => {
	it.each(sounds)('%s: every tone is at least twice the level of the first beep, a sine at 0.25 (rules out trading the shrillness for a cue lost under music, or one cue left quiet)', async (name) => {
		const { tones: heard } = await hear(name);
		expect(heard.length).toBeGreaterThan(0);
		for (const tone of heard) {
			const alone = rendered([{ ...tone, start: 0, stop: tone.stop - tone.start, level: (time) => tone.level(time + tone.start) }]);
			expect(rms(alone)).toBeGreaterThan(2 * (0.25 / Math.SQRT2));
		}
	});

	// why: 8% is under what the shrill cues carried: a square wave at their 800 to 1600 Hz has 10% to 19% of its energy above 3 kHz
	it.each(sounds)('%s: no square or sawtooth, and under 8%% of the energy above 3 kHz as mixed and clipped at the speakers (rules out the shrill tone, one rebuilt from harmonics, or two tones that clip into a buzz)', async (name) => {
		const { tones: heard } = await hear(name);
		for (const tone of heard) expect(['square', 'sawtooth']).not.toContain(tone.shape);
		expect(shareAbove(rendered(heard), 3000)).toBeLessThan(0.08);
	});

	it('the measure itself calls the old square cues shrill and a sine not (rules out a limit nothing can fail)', () => {
		const tone = (hz: number, shape: string): Tone => ({ hz, start: 0, stop: 0.3, shape, level: () => 1, wave: plain[shape]! });
		for (const hz of [800, 880, 1000, 1320, 1600]) expect(shareAbove(rendered([tone(hz, 'square')]), 3000), `${hz} Hz`).toBeGreaterThan(0.08);
		expect(shareAbove(rendered([tone(1000, 'sine')]), 3000)).toBeLessThan(0.001);
	});

	it('work rises and rest falls, each with its word, and the finish, the long tone and the countdown beep each differ from both, wordless (rules out one tune with two words, or swapped words)', async () => {
		const [work, rest, end, long, short] = [await hear('work'), await hear('rest'), await hear('end'), await hear('long tone'), await hear('countdown')];
		expect([work, rest, end, long, short].map((s) => s.words)).toEqual([['Work'], ['Rest'], [], [], []]);
		expect(new Set([work, rest, end, long, short].map((s) => JSON.stringify(s.tones.map((t) => [t.hz, t.start, t.stop])))).size).toBe(5);
		expect(work.tones.at(-1)!.hz).toBeGreaterThan(work.tones[0]!.hz);
		expect(rest.tones.at(-1)!.hz).toBeLessThan(rest.tones[0]!.hz);
		expect([long.tones.length, short.tones.length]).toEqual([1, 1]);
		expect(long.tones[0]!.stop).toBeGreaterThan(2 * short.tones[0]!.stop);
	});

	it('when the spoken words cannot be fetched the tones still play (rules out a cue lost with its word when offline)', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		const heard = await hear('work');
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
