<script lang="ts">
	import { page } from '$app/state';
	import { focusDate, pickToday, requestedWeek } from '#lib/domain/schedule.ts';
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import Week from '#lib/features/week/Week.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();

	const highlighted = $derived(focusDate(pickToday(data.plan, clock.today)));
	// why: the page is prerendered, so the query is only readable once hydrated
	const week = $derived(viewport.hydrated ? requestedWeek(page.url.searchParams.get('w')) : undefined);
</script>

<svelte:head>
	<title>Plan · Golden Hour</title>
</svelte:head>

<Week plan={data.plan} {highlighted} today={clock.today} {week} stateOf={(date, session) => loggedSessions.state(date, session, clock.today)} />
