<script lang="ts">
	import { dayRecords, loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import { page } from '$app/state';
	import DayActions from '#lib/features/log/DayActions.svelte';
	import NotLogged from '#lib/features/log/NotLogged.svelte';
	import Plan from '#lib/features/plan/Plan.svelte';
	import SessionView from '#lib/features/today/SessionView.svelte';
	import Today from '#lib/features/today/Today.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import Viewport from '#lib/ui/Viewport.svelte';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const found = $derived(viewport.hydrated ? page.url.hash.slice(1) : '');

	trackLoggedSessions();
</script>

<svelte:head>
	<title>Golden Hour</title>
</svelte:head>

<Viewport only="phone" page>
	<NotLogged plan={data.plan} today={clock.today} />
	<Today plan={data.plan} today={clock.today} startable={data.startEnabled} logOn={(date) => loggedSessions.on(date)} lastOn={(session) => loggedSessions.lastScores(session, data.lastScores)} markDone={(session, i) => dayRecords.markDone(session, i)} undoMark={(ids) => dayRecords.unmark(ids)}>
		{#snippet day(date, session)}
			<div class="phone-day"><DayActions {date} {session} today={clock.today} /></div>
		{/snippet}
	</Today>
</Viewport>
<Viewport only="desk" page>
	{#key found}
	<Plan picked={found.split('~')[0]} plan={data.plan} today={clock.today} logged={loggedSessions.dates} stateOf={(date, session) => loggedSessions.state(date, session, clock.today)}>
		{#snippet session(session, dayLabel, status)}
			<SessionView {session} {dayLabel} {status} nested log={loggedSessions.on(session.date)} last={loggedSessions.lastScores(session, data.lastScores)} today={clock.today} markDone={(i) => dayRecords.markDone(session, i)} undoMark={(ids) => dayRecords.unmark(ids)} />
		{/snippet}
		{#snippet actions(date, session)}
			<DayActions {date} {session} today={clock.today} />
		{/snippet}
	</Plan>
	{/key}
</Viewport>

<style>
	.phone-day {
		padding: 0 var(--space-4);
	}
</style>
