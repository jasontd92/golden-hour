import { untrack } from 'svelte';
import { leadSeconds, phaseCue, restLeftSeconds, timerAt, type Phase, type TimerRun, type TimerState } from '#lib/domain/interval-timer.ts';
import { beep, cue, unlockAudio } from './beep.ts';

// why: a page reloaded mid-workout has no sound until a tap, and any tap will do
function soundOnTap(): () => void {
	document.addEventListener('click', unlockAudio);
	return () => document.removeEventListener('click', unlockAudio);
}

// why: a phone that locks itself stops the page's clock, and the cues with it
function keepAwake(): { check: () => void; release: () => void } {
	let lock: WakeLockSentinel | undefined;
	let released = false;
	let asking = false;
	const check = async () => {
		if (released || asking || (lock && !lock.released) || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
		asking = true;
		const asked = await navigator.wakeLock.request('screen').catch(() => undefined);
		asking = false;
		if (released) void asked?.release();
		else lock = asked;
	};
	void check();
	return {
		check: () => void check(),
		release: () => {
			released = true;
			void lock?.release();
		}
	};
}

const forgottenAfter = 20 * 60_000;

// why: a set has no clock of its own, so the whole mode holds the screen, not only its timers; a phone left open and untouched, with nothing moving on, may lock again
export function stayAwake(during: () => boolean, moved: () => unknown): void {
	let stir: () => void = () => undefined;
	$effect(() => {
		if (!during()) return;
		let awake: ReturnType<typeof keepAwake> | undefined;
		let forgotten: ReturnType<typeof setTimeout> | undefined;
		stir = () => {
			if (awake) awake.check();
			else awake = keepAwake();
			clearTimeout(forgotten);
			forgotten = setTimeout(() => {
				awake?.release();
				awake = undefined;
			}, forgottenAfter);
		};
		const onVisible = () => {
			if (document.visibilityState === 'visible') stir();
		};
		stir();
		document.addEventListener('visibilitychange', onVisible);
		document.addEventListener('click', stir);
		document.addEventListener('input', stir);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			document.removeEventListener('click', stir);
			document.removeEventListener('input', stir);
			clearTimeout(forgotten);
			awake?.release();
			stir = () => undefined;
		};
	});
	$effect(() => {
		moved();
		untrack(() => stir());
	});
}

export function restCountdown(endsAt: () => number | undefined, onEnd: () => void, onReady: () => void = () => undefined): { readonly left: number | undefined; readonly over: number | undefined } {
	let now = $state(Date.now());
	$effect(() => {
		const end = endsAt();
		if (end === undefined) return;
		let announced = Math.ceil((end - Date.now()) / 1000);
		const awake = announced > 0 ? keepAwake() : undefined;
		const tick = () => {
			now = Date.now();
			const left = Math.ceil((end - now) / 1000);
			const heard = announced - left === 1;
			announced = Math.min(announced, left);
			if (left <= 0) awake?.release();
			if (!heard || left < 0) return;
			if (left === 0) onEnd();
			else if (left <= 3) beep();
			else if (left === leadSeconds) onReady();
		};
		untrack(tick);
		const timer = setInterval(tick, 250);
		const onVisible = () => {
			tick();
			awake?.check();
		};
		document.addEventListener('visibilitychange', onVisible);
		const silence = soundOnTap();
		return () => {
			silence();
			awake?.release();
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
	return {
		get left() {
			const end = endsAt();
			return end === undefined ? undefined : restLeftSeconds(end, now);
		},
		get over() {
			const end = endsAt();
			return end === undefined || now < end ? undefined : Math.floor((now - end) / 1000);
		}
	};
}

export function timerTicker(
	getRun: () => TimerRun | undefined,
	getPhases: () => readonly Phase[],
	onfinish: (seconds: number) => void,
	// why: a hold that ends into a rest is followed by that rest's own cue
	soundsEnd: () => boolean = () => true
): { readonly now: number; sync: () => void } {
	let now = $state(Date.now());
	let finishedRun: number | undefined;
	// why: a tap changes the run and starts this effect again, and the phase that tap ended must still be heard
	let heard: { run: number; at: TimerState; when: number } | undefined;
	$effect(() => {
		const current = getRun();
		const phases = getPhases();
		if (!current) return;
		const awake = keepAwake();
		if (heard?.run !== current.startedAt) heard = { run: current.startedAt, at: timerAt(phases, current, Date.now()), when: Date.now() };
		const tick = () => {
			now = Date.now();
			const seen = timerAt(phases, current, now);
			const last = heard?.at ?? seen;
			const recent = heard !== undefined && now - heard.when < 1500;
			const change = phaseCue(last, seen);
			const countdown = !change && seen.left !== undefined && last.left !== undefined && last.left - seen.left === 1 && seen.left <= 3;
			if (recent) {
				if (change === 'mark') beep(true);
				else if (change && (change !== 'end' || soundsEnd())) cue(change);
				else if (countdown) beep();
			}
			heard = { run: current.startedAt, at: seen, when: now };
			if (seen.finished && finishedRun !== current.startedAt) {
				finishedRun = current.startedAt;
				onfinish(seen.total);
			}
		};
		const timer = setInterval(tick, 200);
		const silence = soundOnTap();
		const onVisible = () => {
			tick();
			awake.check();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			silence();
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
			awake.release();
		};
	});
	return {
		get now() {
			return now;
		},
		sync() {
			now = Date.now();
		}
	};
}

export function briefly(ms: number): { readonly active: boolean; start: () => void } {
	let since = $state<number | undefined>();
	$effect(() => {
		if (since === undefined) return;
		const timer = setTimeout(() => (since = undefined), ms);
		return () => clearTimeout(timer);
	});
	return {
		get active() {
			return since !== undefined;
		},
		start() {
			since = Date.now();
		}
	};
}
