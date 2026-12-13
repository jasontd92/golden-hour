<script lang="ts">
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import { defaultRange, progressRanges, type EvolutionContext, type ProgressRange } from '#lib/domain/progress-evolution.ts';
	import About from './About.svelte';
	import DetailHeader from './DetailHeader.svelte';
	import EvolutionChart from './EvolutionChart.svelte';
	import HistoryList from './HistoryList.svelte';
	import RangeChart from './RangeChart.svelte';
	import Stats from './Stats.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';

	let {
		detail,
		today,
		evolution
	}: { detail: ProgressDetail; today: string; evolution?: EvolutionContext | undefined } = $props();

	const ranges = $derived(progressRanges(evolution));
	let chosen = $state<ProgressRange | undefined>();
	const range = $derived(chosen && ranges.includes(chosen) ? chosen : defaultRange(evolution));
	const name = $derived(detail.name);
	const charted = $derived(evolution !== undefined || detail.observations.length > 1);
</script>

<DetailHeader title={name}>
	{#snippet meta()}<Stats {detail} {today} />{/snippet}
</DetailHeader>
<main>
	{#if detail.about}<div class="what"><About lines={detail.about} /></div>{/if}
	{#if charted}
		<Segmented choices={ranges} bind:value={() => range, (next) => (chosen = next)} label="Chart range" />
		{#if range === 'Evolution' && evolution}
			<EvolutionChart {detail} trainingMaxes={evolution.trainingMaxes} firstMonday={evolution.firstMonday} {today} />
		{:else if range !== 'Evolution'}
			<RangeChart {detail} {range} {today} />
		{/if}
	{/if}
	<div class:charted><HistoryList rows={detail.history} label="{name} results" /></div>
</main>

<style>
	main {
		padding: 0 var(--space-4) var(--space-8);
	}

	.charted {
		margin-top: var(--space-6);
	}

	.what {
		padding: 0 var(--space-2) var(--space-3);
	}
</style>
