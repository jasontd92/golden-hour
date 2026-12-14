<script lang="ts">
	import ProgressList from '#lib/features/progress/ProgressList.svelte';
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import { loggedProgress } from '#lib/features/progress/effects.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();
	const logged = loggedProgress(() => loggedSessions.records);
	const rows = $derived(data.rows.map((row) => logged.lift(row)));
</script>

<svelte:head>
	<title>Lifts · Golden Hour</title>
</svelte:head>

<ProgressList title="Lifts · 1 rep max" {rows} kind="lifts" />
