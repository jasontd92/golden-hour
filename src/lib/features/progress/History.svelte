<script lang="ts">
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import { chartRanges, type ChartRange } from '#lib/domain/range-chart.ts';
	import About from './About.svelte';
	import ConflictMarker from './ConflictMarker.svelte';
	import DetailHeader from './DetailHeader.svelte';
	import RangeChart from './RangeChart.svelte';
	import RangePicker from './RangePicker.svelte';

	let { detail, today }: { detail: ProgressDetail; today: string } = $props();

	let range = $state<ChartRange>('All');
	const name = $derived(detail.name);
</script>

<DetailHeader title={name} />
<main>
	{#if detail.about}<div class="what"><About lines={detail.about} /></div>{/if}
	{#if detail.observations.length > 1}
		<RangePicker choices={chartRanges} bind:chosen={range} />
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
					<p class="conflict"><ConflictMarker />{row.conflict}</p>
				{/if}
			</li>
		{/each}
	</ol>
</main>

<style>
	main {
		padding: 0 16px 32px;
	}

	.what {
		padding: 0 8px 12px;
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
		padding: 12px 8px;
		border-top: 1px solid var(--border-glass);
	}

	.when {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.date {
		font-size: 17px;
	}

	.source,
	.conflict {
		font-size: 13px;
		color: var(--text-muted);
	}

	.score {
		font-size: 16px;
		font-weight: 500;
	}

	.conflict {
		flex-basis: 100%;
		display: flex;
		gap: 8px;
		margin: 0;
	}
</style>
