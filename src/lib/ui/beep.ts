let audio: AudioContext | undefined;

export function unlockAudio(): void {
	try {
		audio ??= new AudioContext();
		void audio.resume();
	} catch {
		audio = undefined;
	}
}

export function beep(long = false): void {
	if ('vibrate' in navigator) navigator.vibrate(long ? [400] : [80]);
	if (!audio || audio.state !== 'running') return;
	const tone = audio.createOscillator();
	const gain = audio.createGain();
	tone.frequency.value = long ? 1320 : 880;
	gain.gain.setValueAtTime(0.25, audio.currentTime);
	gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (long ? 0.7 : 0.15));
	tone.connect(gain).connect(audio.destination);
	tone.start();
	tone.stop(audio.currentTime + (long ? 0.7 : 0.15));
}
