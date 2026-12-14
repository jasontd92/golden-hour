<script lang="ts">
	import History from '#lib/features/progress/History.svelte';
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import { loggedProgress } from '#lib/features/progress/effects.svelte.ts';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();
	const logged = loggedProgress(() => loggedSessions.records);
	const detail = $derived(logged.detail(data.detail));
</script>

<svelte:head>
	<title>{data.detail.name} · Golden Hour</title>
</svelte:head>

<History {detail} evolution={data.evolution} today={clock.today} />
