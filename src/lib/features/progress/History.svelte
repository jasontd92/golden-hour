<script lang="ts">
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import { chartRanges, type ChartRange } from '#lib/domain/range-chart.ts';
	import About from './About.svelte';
	import DetailHeader from './DetailHeader.svelte';
	import RangeChart from './RangeChart.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';

	let { detail, today }: { detail: ProgressDetail; today: string } = $props();

	let range = $state<ChartRange>('All');
	const name = $derived(detail.name);
</script>

<DetailHeader title={name} />
<main>
	{#if detail.about}<div class="what"><About lines={detail.about} /></div>{/if}
	{#if detail.observations.length > 1}
		<Segmented choices={chartRanges} bind:value={() => range, (next) => (range = next ?? 'All')} label="Chart range" />
		<RangeChart {detail} {range} {today} />
	{/if}
	<ol aria-label="{name} results">
		{#each detail.history as row, index (index)}
			<li>
				<div class="when">
					<span class="date">{row.date}</span>
					<span class="source">{row.source}</span>
				</div>
				<span class="score num">{row.score}</span>
				{#if row.conflict}
					<p class="conflict"><Mark kind="conflict" />{row.conflict}</p>
				{/if}
			</li>
		{/each}
	</ol>
</main>

<style>
	main {
		padding: 0 var(--space-4) var(--space-8);
	}

	.what {
		padding: 0 var(--space-2) var(--space-3);
	}

	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
		padding: var(--space-3) var(--space-2);
		border-top: 1px solid var(--border-glass);
	}

	.when {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.date {
		font-size: var(--type-body);
	}

	.source,
	.conflict {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.score {
		font-size: var(--type-body);
		font-weight: 500;
	}

	.conflict {
		flex-basis: 100%;
		display: flex;
		gap: var(--space-2);
		margin: 0;
	}
</style>
