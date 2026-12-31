import type { Cue } from './cue-player.ts';

type Player = typeof import('./cue-player.ts');

const staleMs = 1000;

let audio: AudioContext | undefined;
let player: Player | undefined;
let loading: Promise<void> | undefined;

// why: the tones and voices are only needed once a timer runs, so they stay out of the first load (scripts/budgets.ts); the tap that starts it leaves seconds to fetch them
async function load(context: AudioContext): Promise<void> {
	const loaded = await import('./cue-player.ts');
	// why: a word that cannot be read still leaves the tones
	await loaded.loadVoices(context).catch(() => undefined);
	player = loaded;
}

export function unlockAudio(): void {
	try {
		audio ??= new AudioContext();
		void audio.resume().catch(() => undefined);
		loading ??= load(audio).catch(() => {
			loading = undefined;
		});
	} catch {
		audio = undefined;
	}
}

// why: iOS interrupts the context for a call or another app's sound, and a cue is then lost unless it asks for the sound back; one that comes late would mislead
function whenRunning(play: (context: AudioContext, player: Player) => void): void {
	const context = audio;
	if (!context) return;
	if (context.state === 'running' && player) return play(context, player);
	const asked = Date.now();
	void Promise.all([context.resume(), loading])
		.then(() => {
			if (context.state === 'running' && player && Date.now() - asked < staleMs) play(context, player);
		})
		.catch(() => undefined);
}

const vibrate = (pattern: number[]) => {
	if ('vibrate' in navigator) navigator.vibrate(pattern);
};

export function beep(long = false): void {
	vibrate(long ? [400] : [80]);
	whenRunning((context, { sound }) => sound(context, long ? { hz: 1320, at: 0, seconds: 0.6 } : { hz: 880, at: 0, seconds: 0.15 }));
}

export function cue(kind: Cue): void {
	vibrate(kind === 'work' ? [150, 80, 400] : kind === 'rest' ? [400] : [200, 100, 200, 100, 200]);
	whenRunning((context, { play }) => play(context, kind));
}
