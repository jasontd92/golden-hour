<script lang="ts">
	import { page } from '$app/state';
	import History from '#lib/features/progress/History.svelte';
	import Progress from '#lib/features/progress/Progress.svelte';
	import ProgressDesk from '#lib/features/progress/ProgressDesk.svelte';
	import { loadHistoryFor, trainingHistory } from '#lib/features/search/effects.svelte.ts';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import Viewport from '#lib/ui/Viewport.svelte';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const found = $derived(viewport.hydrated ? page.url.hash.slice(1) : '');
	const picked = $derived(found ? trainingHistory.find(found.split('~')[0] ?? '') : undefined);

	loadHistoryFor(() => found);
</script>

<svelte:head>
	<title>Progress · Golden Hour</title>
</svelte:head>

<Viewport only="phone" page>
	{#if picked}
		{#key found}<History detail={picked} today={clock.today} />{/key}
	{:else}
	<Progress
		benchmarks={data.benchmarks}
		lifts={data.lifts}
		benchmarkCount={data.benchmarkCount}
		liftCount={data.liftCount}
	/>
	{/if}
</Viewport>
<Viewport only="desk" page>
	{#key picked ? found : ''}
	<ProgressDesk
		{picked}
		benchmarks={data.benchmarks}
		lifts={data.lifts}
		details={data.details}
		plan={data.plan}
		firstMonday={data.firstMonday}
		today={clock.today}
	/>
	{/key}
</Viewport>
