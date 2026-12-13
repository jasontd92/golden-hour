<script lang="ts">
	import { untrack } from 'svelte';
	import { clock, timerAt, timerPhases, type TimedPrescription, type TimerRun } from '#lib/domain/interval-timer.ts';
	import { unlockAudio } from '#lib/ui/beep.ts';
	import { movementLabels } from '#lib/ui/movement-labels.ts';
	import { timerTicker } from './effects.svelte.ts';
	import { saveRun, savedRun } from './timer-run.ts';

	let { prescription, runKey, onfinish }: { prescription: TimedPrescription; runKey: string; onfinish?: (seconds: number) => void } = $props();

	const phases = $derived(timerPhases(prescription));
	let run = $state<TimerRun | undefined>(untrack(() => savedRun(runKey)));
	const ticker = timerTicker(() => run, () => phases, (seconds) => onfinish?.(seconds));
	const at = $derived(run ? timerAt(phases, run, ticker.now) : undefined);
	const next = $derived(at ? phases[at.index + 1] : undefined);

	function start(): void {
		unlockAudio();
		ticker.sync();
		run = { startedAt: ticker.now, marks: [] };
		saveRun(runKey, run);
	}

	function mark(): void {
		if (!run) return;
		run = { ...run, marks: [...run.marks, Date.now()] };
		saveRun(runKey, run);
	}

	function reset(): void {
		run = undefined;
		saveRun(runKey, undefined);
	}

	const phaseName = (phase: NonNullable<typeof next>) =>
		phase.kind === 'rest' ? 'Rest' : phase.movement ? movementLabels[phase.movement][0] : undefined;
	const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
</script>

<section class="timer" aria-label="Timer">
	{#if !run || !at}
		<button type="button" class="go" onclick={start}>Start timer</button>
	{:else if at.index === -1}
		<div class="big num" role="timer">{at.left}</div>
		<div class="what">Get ready</div>
	{:else if at.finished}
		<div class="big num done" role="timer">{clock(at.total)}</div>
		<button type="button" class="quiet" onclick={reset}>Reset</button>
	{:else if at.phase}
		{@const phase = at.phase}
		<div class="big num" class:rest={phase.kind === 'rest'} role="timer">
			{phase.open || phase.seconds === undefined ? clock(at.elapsed) : clock(at.left ?? 0)}
		</div>
		<div class="what">
			{#if phaseName(phase)}{capitalize(phaseName(phase) ?? '')}{/if}
			{#if phase.round && phase.rounds}<span class="num">{phase.round}/{phase.rounds}</span>{/if}
		</div>
		{#if next && phaseName(next)}<div class="next">{capitalize(phaseName(next) ?? '')}</div>{/if}
		<div class="actions">
			{#if phase.open}<button type="button" class="go" onclick={mark}>{next ? 'Next' : 'Stop'}</button>{/if}
			<button type="button" class="quiet" onclick={reset}>Reset</button>
		</div>
	{/if}
</section>

<style>
	.timer {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}

	.big {
		font-size: var(--type-hero);
		line-height: 1;
		font-weight: 650;
		letter-spacing: -0.03em;
		color: var(--accent);
	}

	.big.rest,
	.big.done {
		color: var(--text-primary);
	}

	.what {
		display: flex;
		gap: var(--space-2);
		font-size: var(--type-body);
	}

	.next {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.actions {
		margin-top: var(--space-3);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
	}

	.go {
		min-height: 48px;
		padding: 0 28px;
		border: 0;
		border-radius: var(--radius-lg);
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: var(--type-body);
		font-weight: 600;
		touch-action: manipulation;
	}

	.quiet {
		min-height: 44px;
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}
</style>
