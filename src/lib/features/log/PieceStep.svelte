<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '#lib/ui/Button.svelte';
	import { beep } from '#lib/ui/beep.ts';
	import { restCountdown } from '#lib/ui/timers.svelte.ts';
	import type { LogFlow } from './flow.svelte.ts';
	import IntervalTimer from './IntervalTimer.svelte';
	import { pieceKey, type Piece } from './pieces.ts';
	import { formatRest } from './rest.ts';

	let { flow, piece, text, resting, result, why }: { flow: LogFlow; piece: Piece; text: string[]; resting?: Snippet<[number]>; result: Snippet; why?: string | undefined } = $props();

	const countdown = restCountdown(() => (piece.kind === 'setup' ? flow.setupEndsAt : undefined), () => beep(true));
	const key = $derived(piece.kind === 'timed' ? pieceKey(flow.sessionDate, piece) : '');
	let finished = $state(false);

	function finish(): void {
		// why: after the last piece only the score and the whole-day RPE are left, so its finish opens them; before other work the time stays up, with its field, until Next
		if (flow.lastPiece) flow.passPiece();
		else {
			finished = true;
			flow.enterResult();
		}
	}

	function reset(): void {
		finished = false;
		flow.backToTimer();
	}

	const leave = () => (flow.result ? flow.enterResult() : flow.passPiece());

	const scored = $derived(piece.kind === 'timed' && (piece.prescription.kind === 'amrap' || piece.prescription.kind === 'forTime'));
</script>

{#snippet nextUp()}
	{#if flow.next}<div class="next" id="next-up"><span class="label">Next</span> <span class="num">{flow.next}</span></div>{/if}
{/snippet}

<main data-testid="piece">
	{#if piece.kind === 'setup'}
		<div class="setup">
			{#each piece.lines as line, i (i)}<p>{line}</p>{/each}
		</div>
		<div class="clock">
			{#if countdown.over !== undefined}
				<div class="big num over" role="timer">+{formatRest(countdown.over)}</div>
			{:else if countdown.left !== undefined}
				<div class="big num" role="timer">{formatRest(countdown.left)}</div>
			{:else}
				<div class="label"><span class="num">{piece.minutes}</span> min</div>
			{/if}
		</div>
		{@render nextUp()}
	{:else}
		{#if text.length > 0}
			<div class="run-text" data-testid="run-text">
				{#each text as line, i (i)}<p>{line}</p>{/each}
			</div>
		{/if}
		<!-- why: times can be typed mid-workout, and the intervals still running must still be heard -->
		{#if finished || !flow.entering || piece.prescription.kind === 'intervals'}
			<div class="timer" class:folded={flow.entering && !finished}>
				<IntervalTimer prescription={piece.prescription} runKey={key} notes={piece.notes} onfinish={finish} onreset={reset} {resting} />
			</div>
		{/if}
		{#if flow.entering && !finished}
			<Button variant="quiet" onclick={() => flow.backToTimer()}>Timer</Button>
		{/if}
		{#if flow.entering}{@render result()}{/if}
		{#if finished || flow.entering}{@render nextUp()}{/if}
	{/if}
</main>
<footer>
	{#if piece.kind === 'setup' || finished || flow.entering}
		{#if flow.entering}<p class="why" id="save-why">{why ?? ''}</p>{/if}
		<Button variant="primary" disabled={flow.entering && why !== undefined} aria-describedby={flow.entering && why ? 'save-why' : 'next-up'} onclick={() => flow.passPiece()}>Next</Button>
	{:else}
		<Button variant="quiet" onclick={leave}>{scored ? 'Enter score' : flow.result?.kind === 'intervals' ? 'Enter times' : 'Skip timer'}</Button>
	{/if}
</footer>

<style>
	main {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-8);
		padding: 0 var(--space-6);
	}

	.timer {
		display: contents;
	}

	.timer.folded {
		display: none;
	}

	.setup {
		max-width: 400px;
		text-align: center;
		font-size: var(--type-title-3);
	}

	.setup p,
	.run-text p {
		margin: 0;
	}

	.clock {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.big {
		font-size: var(--type-hero);
		line-height: 1;
		font-weight: 650;
		letter-spacing: -0.03em;
		color: var(--accent);
	}

	.big.over {
		color: var(--text-primary);
	}

	.run-text {
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-primary);
	}

	footer {
		padding: 0 var(--space-4) 40px;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.next {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
		font-size: var(--type-body);
	}

	.why {
		margin: 0;
		min-height: 1lh;
		text-align: center;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.label {
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}
</style>
