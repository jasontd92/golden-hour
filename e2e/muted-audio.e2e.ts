import { expect, test } from './test.ts';

// why: test infra, not app behaviour: a host run must not play the timer beeps; CI runs in a container with no speakers and no mute
test('on a host WebKit run, a tone sent to the audio destination renders as silence, while a running context still works (rules out a mute that leaves WebKit beeping, or one that breaks the AudioContext)', async ({ page, browserName }) => {
	test.skip(browserName !== 'webkit' || !!process.env.CI, 'Chromium is muted by --mute-audio; CI is not muted');
	await page.goto('/');
	const peak = await page.evaluate(async () => {
		const ctx = new OfflineAudioContext(1, 4410, 44100);
		const tone = ctx.createOscillator();
		tone.frequency.value = 880;
		tone.connect(ctx.destination);
		tone.start();
		const rendered = await ctx.startRendering();
		return rendered.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
	});
	expect(peak).toBe(0);
	const live = await page.evaluate(() => {
		const ctx = new AudioContext();
		const gain = ctx.createGain();
		gain.connect(ctx.destination);
		return { sampleRate: ctx.sampleRate, time: typeof ctx.currentTime };
	});
	expect(live).toEqual({ sampleRate: expect.any(Number), time: 'number' });
});
