<script lang="ts">
	import type { TimedPrescription } from '#lib/domain/interval-timer.ts';
	import { movementLine, schemeHeader } from '#lib/ui/workout-text.ts';

	// why: the workout stays on screen while the clock runs, like the box's whiteboard; the movement being worked now is marked
	let { prescription, notes, current }: { prescription: TimedPrescription; notes?: string; current?: number } = $props();

	const scheme = $derived(schemeHeader(prescription));
	const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
</script>

<section class="board" aria-label="Whiteboard">
	{#if scheme}<p class="scheme">{scheme}</p>{/if}
	<ol>
		{#each prescription.movements as work, i (i)}
			<li class:now={current === i} aria-current={current === i ? 'step' : undefined}>{capitalize(movementLine(work))}</li>
		{/each}
	</ol>
	{#if notes}<p class="notes">{notes}</p>{/if}
</section>

<style>
	.board {
		align-self: stretch;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-lg);
		background: var(--bg-glass);
	}

	.scheme {
		margin: 0 0 var(--space-1);
		font-size: var(--type-secondary);
		font-weight: 600;
		color: var(--text-muted);
	}

	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding: var(--space-1) 0 var(--space-1) var(--space-3);
		border-left: 3px solid transparent;
		font-size: var(--type-body);
		color: var(--text-primary);
	}

	li.now {
		border-left-color: var(--accent);
		font-weight: 600;
	}

	.notes {
		margin: var(--space-2) 0 0;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}
</style>
