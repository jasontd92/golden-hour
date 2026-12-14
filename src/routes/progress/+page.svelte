<script lang="ts">
	import { page } from '$app/state';
	import { evolutionContext } from '#lib/domain/progress-evolution.ts';
	import History from '#lib/features/progress/History.svelte';
	import Progress from '#lib/features/progress/Progress.svelte';
	import ProgressDesk from '#lib/features/progress/ProgressDesk.svelte';
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import { loggedProgress } from '#lib/features/progress/effects.svelte.ts';
	import { loadHistoryFor, trainingHistory } from '#lib/features/search/effects.svelte.ts';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import Viewport from '#lib/ui/Viewport.svelte';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();
	const logged = loggedProgress(() => loggedSessions.records);
	const benchmarks = $derived(data.benchmarks.map((row) => logged.benchmark(row)));
	const lifts = $derived(data.lifts.map((row) => logged.lift(row)));
	const details = $derived(data.details.map((detail) => logged.detail(detail)));

	const found = $derived(viewport.hydrated ? page.url.hash.slice(1) : '');
	const historyEntry = $derived(found ? trainingHistory.find(found.split('~')[0] ?? '') : undefined);
	const picked = $derived(historyEntry ? logged.detail(historyEntry) : undefined);
	const evolution = $derived(picked ? evolutionContext(data.plan, picked, data.firstMonday) : undefined);

	loadHistoryFor(() => found);
</script>

<svelte:head>
	<title>Progress · Golden Hour</title>
</svelte:head>

<Viewport only="phone" page>
	{#if picked}
		{#key found}<History detail={picked} {evolution} today={clock.today} />{/key}
	{:else}
	<Progress
		{benchmarks}
		{lifts}
		benchmarkCount={data.benchmarkCount}
		liftCount={data.liftCount}
	/>
	{/if}
</Viewport>
<Viewport only="desk" page>
	{#key picked ? found : ''}
	<ProgressDesk
		{picked}
		{benchmarks}
		{lifts}
		benchmarkCount={data.benchmarkCount}
		liftCount={data.liftCount}
		{details}
		plan={data.plan}
		firstMonday={data.firstMonday}
		today={clock.today}
	/>
	{/key}
</Viewport>
