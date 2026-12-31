<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { clock, countsRounds, intervalSplits, roundSplits, timerAt, timerPhases, timesRounds, type TimedPrescription, type TimerRun } from '#lib/domain/interval-timer.ts';
	import { unlockAudio } from '#lib/ui/beep.ts';
	import Button from '#lib/ui/Button.svelte';
	import { movementLabels } from '#lib/ui/movement-labels.ts';
	import { timerTicker } from '#lib/ui/timers.svelte.ts';
	import { saveRun, savedRun } from './timer-run.ts';
	import Whiteboard from './Whiteboard.svelte';

	let {
		prescription,
		runKey,
		notes,
		onfinish,
		onreset,
		resting
	}: { prescription: TimedPrescription; runKey: string; notes?: string; onfinish?: (seconds: number) => void; onreset?: () => void; resting?: Snippet<[number]> } = $props();

	const phases = $derived(timerPhases(prescription));
	let run = $state<TimerRun | undefined>(untrack(() => savedRun(runKey)));
	const ticker = timerTicker(() => run, () => phases, (seconds) => onfinish?.(seconds));
	const at = $derived(run ? timerAt(phases, run, ticker.now) : undefined);
	const next = $derived(at ? phases[at.index + 1] : undefined);

	// why: AMRAP and multi-round for-time workouts count rounds as they go; the count feeds the score
	const counting = $derived(countsRounds(prescription));
	const totalRounds = $derived(prescription.kind === 'forTime' ? prescription.rounds : undefined);
	const rounds = $derived(run?.rounds?.length ?? 0);
	const splits = $derived(run ? roundSplits(run) : []);
	const lastRep = $derived(run && timesRounds(prescription) ? intervalSplits(phases, run, ticker.now).at(-1) : undefined);
	const lastRound = $derived(totalRounds !== undefined && rounds === totalRounds - 1);

	function keep(next: TimerRun | undefined): void {
		run = next;
		saveRun(runKey, next);
	}

	function start(): void {
		unlockAudio();
		ticker.sync();
		keep({ startedAt: ticker.now, marks: [] });
	}

	function mark(): void {
		const now = Date.now();
		// why: a double tap with sweaty hands would end the next phase as it starts
		if (!run || now - (run.marks.at(-1) ?? 0) < 1000) return;
		ticker.sync();
		keep({ ...run, marks: [...run.marks, now] });
	}

	// why: the last round of a for-time workout is its finish, so that tap also stops the clock
	function roundDone(): void {
		if (!run) return;
		const now = Date.now();
		keep({ ...run, rounds: [...(run.rounds ?? []), now], ...(lastRound ? { marks: [...run.marks, now] } : {}) });
	}

	function undoRound(): void {
		if (run?.rounds?.length) keep({ ...run, rounds: run.rounds.slice(0, -1) });
	}

	function reset(): void {
		keep(undefined);
		onreset?.();
	}

	// why: a steady effort has a planned end, so its clock counts down to it; other open work is timed by how long it takes
	const countsUp = (phase: NonNullable<typeof next>) => phase.seconds === undefined || (phase.open === true && prescription.kind !== 'steady');
	const phaseName = (phase: NonNullable<typeof next>) =>
		phase.kind === 'rest' ? 'Rest' : phase.movement ? movementLabels[phase.movement][0] : prescription.kind === 'emom' ? 'Minute' : undefined;
	const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
	const roundsWord = (n: number) => (n === 1 ? 'round' : 'rounds');
</script>

{#snippet roundCount(final: boolean)}
	{#if totalRounds !== undefined}
		<div class="dots" role="img" aria-label="{rounds} of {totalRounds} rounds done">
			{#each { length: totalRounds }, i (i)}<span class="dot" class:filled={i < rounds}></span>{/each}
		</div>
	{:else}
		<div class="rounds" data-testid="round-count"><span class="num">{rounds}</span> {roundsWord(rounds)}</div>
	{/if}
	{#if final && splits.length > 1}
		<div class="split" data-testid="round-splits">{#each splits as split, i (i)}{#if i > 0}&nbsp;·&nbsp;{/if}<span class="num">{clock(split)}</span>{/each}</div>
	{:else if !final && splits.length > 0}
		<div class="split" data-testid="round-splits">Last round <span class="num">{clock(splits.at(-1) ?? 0)}</span></div>
	{/if}
{/snippet}

<Whiteboard {prescription} {notes} current={at?.phase?.kind === 'work' ? at.phase.step : undefined} />
<section class="timer" aria-label="Timer">
	{#if !run || !at}
		<div class="actions">
			<Button variant="primary" onclick={start}>Start timer</Button>
		</div>
	{:else}
		<div class="clock">
			{#if at.index === -1}
				<div class="big num" role="timer">{at.left}</div>
				<div class="what">Get ready</div>
			{:else if at.finished}
				<div class="big num done" role="timer">{clock(at.total)}</div>
				{#if counting}{@render roundCount(true)}{/if}
			{:else if at.phase}
				{@const phase = at.phase}
				<div class="big num" role="timer">
					{countsUp(phase) ? clock(at.elapsed) : clock(at.left ?? 0)}
				</div>
				{#if counting}
					{@render roundCount(false)}
				{:else}
					<div class="what">
						{#if phaseName(phase)}{capitalize(phaseName(phase) ?? '')}{/if}
						{#if phase.round && phase.rounds}<span class="num">{phase.round}/{phase.rounds}</span>{/if}
					</div>
					{#if next && (next.kind === 'rest' || next.movement)}<div class="next">Next {next.kind === 'rest' ? 'rest' : phaseName(next)}</div>{/if}
					{#if phase.kind === 'rest' && lastRep !== undefined}<div class="split" data-testid="last-interval">Last round <span class="num">{clock(lastRep)}</span></div>{/if}
					{#if phase.kind === 'rest' && phase.round && resting}{@render resting(phase.round)}{/if}
				{/if}
			{/if}
			<Button variant="quiet" onclick={reset}>Reset</Button>
		</div>
		<div class="actions">
			{#if !at.finished && counting}
				<span class="round-tap"><Button variant="primary" disabled={at.index === -1} onclick={roundDone}>{lastRound ? 'Stop' : 'Round done'}</Button></span>
				<span class="undo">{#if rounds > 0}<Button variant="quiet" onclick={undoRound}>Undo round</Button>{/if}</span>
			{:else if !at.finished && at.phase?.open}
				<Button variant="primary" onclick={mark}>{next ? 'Next' : 'Stop'}</Button>
			{/if}
		</div>
	{/if}
</section>

<style>
	.timer {
		flex: 1;
		align-self: stretch;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-6);
	}

	.clock {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-1);
	}

	.big {
		font-size: var(--type-hero);
		line-height: 1;
		font-weight: 650;
		letter-spacing: -0.03em;
		color: var(--accent);
	}

	.big.done {
		color: var(--text-primary);
	}

	.what,
	.rounds {
		display: flex;
		gap: var(--space-2);
		align-items: baseline;
		font-size: var(--type-body);
	}

	.rounds .num {
		font-size: var(--type-metric);
		font-weight: 650;
	}

	.next,
	.split {
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.dots {
		display: flex;
		gap: var(--space-2);
		padding: var(--space-2) 0;
	}

	.dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		border: 1.5px solid var(--text-muted);
	}

	.dot.filled {
		background: var(--accent);
		border-color: var(--accent);
	}

	.actions {
		margin-top: auto;
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	/* why: the round tap is hit mid-workout with sweaty hands and no look, so it is the tallest target on the step */
	.round-tap {
		display: flex;
		flex-direction: column;
	}

	.round-tap :global(.button) {
		min-height: 88px;
		font-size: var(--type-title-3);
	}

	.undo {
		display: flex;
		justify-content: center;
		min-height: 44px;
	}
</style>
