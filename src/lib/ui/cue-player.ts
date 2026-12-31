import restVoice from './cues/rest.mp3?url';
import workVoice from './cues/work.mp3?url';

type Voice = 'work' | 'rest';
export type Cue = Voice | 'end';

interface Note {
	hz: number;
	at: number;
	seconds: number;
}

const voiceUrls: Record<Voice, string> = { work: workVoice, rest: restVoice };

// why: work rises and rest falls, so the two are told apart even when music covers the word
const tunes: Record<Cue, Note[]> = {
	work: [
		{ hz: 784, at: 0, seconds: 0.2 },
		{ hz: 1047, at: 0.18, seconds: 0.4 }
	],
	rest: [
		{ hz: 784, at: 0, seconds: 0.2 },
		{ hz: 587, at: 0.18, seconds: 0.4 }
	],
	end: [0, 0.3, 0.6].map((at) => ({ hz: 1047, at, seconds: 0.25 }))
};
const wordAt = 0.6;
const attack = 0.012;
const release = 0.1;

const waves = new WeakMap<AudioContext, PeriodicWave>();

// why: a full-scale square wave is only about 3 LU louder, and its overtones above 3 kHz are what made it shrill
function roundTone(context: AudioContext): PeriodicWave {
	const wave = waves.get(context) ?? context.createPeriodicWave(new Float32Array(4), new Float32Array([0, 1, 0, 0.25]));
	waves.set(context, wave);
	return wave;
}

const words = new Map<Voice, AudioBuffer>();

export async function loadVoices(context: AudioContext): Promise<void> {
	for (const voice of ['work', 'rest'] as const) {
		const file = await (await fetch(voiceUrls[voice])).arrayBuffer();
		words.set(voice, await context.decodeAudioData(file));
	}
}

export function sound(context: AudioContext, { hz, at, seconds }: Note): void {
	const start = context.currentTime + at;
	const tone = context.createOscillator();
	const gain = context.createGain();
	tone.setPeriodicWave(roundTone(context));
	tone.frequency.value = hz;
	gain.gain.setValueAtTime(0, start);
	gain.gain.linearRampToValueAtTime(1, start + attack);
	gain.gain.setValueAtTime(1, start + seconds - release);
	gain.gain.linearRampToValueAtTime(0, start + seconds);
	tone.connect(gain).connect(context.destination);
	tone.start(start);
	tone.stop(start + seconds);
}

function say(context: AudioContext, voice: Voice): void {
	const word = words.get(voice);
	if (!word) return;
	const source = context.createBufferSource();
	source.buffer = word;
	source.connect(context.destination);
	source.start(context.currentTime + wordAt);
}

export function play(context: AudioContext, kind: Cue): void {
	for (const note of tunes[kind]) sound(context, note);
	if (kind !== 'end') say(context, kind);
}
