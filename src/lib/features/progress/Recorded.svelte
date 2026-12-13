<script lang="ts">
	import { ago } from '#lib/domain/last-score.ts';
	import { dateLabel } from '#lib/domain/progress.ts';

	let {
		score,
		unit,
		on,
		today,
		size = 'row',
		align = 'end',
		recency = false
	}: {
		score: string;
		unit: string;
		on?: string | undefined;
		today: string;
		size?: 'row' | 'stat';
		align?: 'start' | 'end';
		recency?: boolean;
	} = $props();

	const exact = $derived(on ? dateLabel({ date: on, date_precision: on.length === 7 ? 'month' : 'day' }) : undefined);
</script>

<span class="recorded {size}" class:start={align === 'start'}>
	<span class="score num">{score}{#if unit}<span class="unit">&nbsp;{unit}</span>{/if}</span>
	{#if on}<span class="when" title={exact}>{ago(on, today)}</span>{:else if recency}<span class="when">Undated</span>{/if}
</span>

<style>
	.recorded {
		display: inline-flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--space-1);
		line-height: 1.15;
	}

	.row {
		min-width: 112px;
	}

	.start {
		align-items: flex-start;
	}

	.score {
		white-space: nowrap;
	}

	.stat .score {
		font-size: var(--type-title-2);
		font-weight: 500;
		letter-spacing: -0.01em;
	}

	.unit,
	.when {
		font-family: var(--font-sans);
		font-size: var(--type-caption);
		font-weight: 400;
		letter-spacing: 0;
		color: var(--text-muted);
		white-space: nowrap;
	}
</style>
