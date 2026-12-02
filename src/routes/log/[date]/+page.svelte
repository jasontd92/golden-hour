<script lang="ts">
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import LogSet from '#lib/features/log/LogSet.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();
</script>

<svelte:head>
	<title>{data.session.title} · Golden Hour</title>
</svelte:head>

{#key data.session.date}
	<LogSet session={data.session} last={loggedSessions.lastScores(data.session, data.lastScores)} today={clock.today} />
{/key}
