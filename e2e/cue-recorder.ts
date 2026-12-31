import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect } from './test.ts';

export type Heard = 'work' | 'rest' | 'end' | 'long' | 'beep';

export const clips = {
	work: readFileSync('src/lib/ui/cues/work.mp3'),
	rest: readFileSync('src/lib/ui/cues/rest.mp3')
};

interface Played {
	at: number;
	tone?: number;
	word?: number;
}
interface Recorder {
	played: Played[];
	decoded: number;
}

// why: stands in for the speakers, not for the app: the app's own timer, cue choice and player run, and what they send to Web Audio is written down
function record(): void {
	const heard: Recorder = { played: [], decoded: 0 };
	(window as unknown as { heard: Recorder }).heard = heard;
	const param = () => {
		const p = { value: 0, setValueAtTime: () => p, linearRampToValueAtTime: () => p, exponentialRampToValueAtTime: () => p };
		return p;
	};
	class RecordingContext {
		state = 'running';
		currentTime = 0;
		destination = {};
		resume = () => Promise.resolve();
		createPeriodicWave = () => ({});
		createGain = () =>({ gain: param(), connect: (to: unknown) => to });
		decodeAudioData = (bytes: ArrayBuffer) => {
			heard.decoded += 1;
			return Promise.resolve({ bytes: bytes.byteLength });
		};
		createOscillator = () => {
			let start = 0;
			return {
				type: 'sine',
				setPeriodicWave: () => undefined,
				frequency: param(),
				connect: (to: unknown) => to,
				start: (at = 0) => void (start = at),
				stop: (at: number) => void heard.played.push({ at: Date.now(), tone: at - start })
			};
		};
		createBufferSource = () => {
			const source = { buffer: undefined as { bytes: number } | undefined, connect: (to: unknown) => to, start: () => void heard.played.push({ at: Date.now(), word: source.buffer?.bytes ?? 0 }) };
			return source;
		};
	}
	Object.defineProperty(window, 'AudioContext', { configurable: true, value: RecordingContext });
}

export const recordCues = (page: Page) => page.addInitScript(record);

// why: the words load after the tap that starts a timer, over the real network, while the page's clock is paused
export const wordsLoaded = (page: Page) => expect.poll(() => page.evaluate(() => (window as unknown as { heard: Recorder }).heard.decoded)).toBe(2);

function named(sounds: Played[]): Heard {
	const words = sounds.flatMap((s) => s.word ?? []);
	const tones = sounds.flatMap((s) => s.tone ?? []);
	if (words.length > 1) throw new Error(`two words at once: ${words.join(', ')}`);
	if (words[0] === clips.work.byteLength) return 'work';
	if (words[0] === clips.rest.byteLength) return 'rest';
	if (words.length > 0) throw new Error('a word that is neither clip');
	if (tones.length > 1) return 'end';
	return tones[0]! > 0.3 ? 'long' : 'beep';
}

// why: takes what has sounded since the last call, one name per moment, so a cue played twice shows twice
export async function heardSince(page: Page): Promise<Heard[]> {
	const played = await page.evaluate(() => (window as unknown as { heard: Recorder }).heard.played.splice(0));
	return [...Map.groupBy(played, (p) => p.at).values()].map(named);
}

export const cuesSince = async (page: Page): Promise<Heard[]> => (await heardSince(page)).filter((sound) => sound !== 'beep');
