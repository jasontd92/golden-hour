<script lang="ts">
	import { dayRecords, loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import { page } from '$app/state';
	import DayActions from '#lib/features/log/DayActions.svelte';
	import RecentDays from '#lib/features/log/RecentDays.svelte';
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

	// why: the coach row shows only once this device's seen state is read, after hydration, so it stays out of Today's first-load script
	const coachNotice = import('#lib/features/coach/CoachNotice.svelte');
	const weekOutline = import('#lib/features/coach/WeekOutline.svelte');
</script>

<svelte:head>
	<title>Golden Hour</title>
</svelte:head>

<Viewport only="phone" page>
	<Today plan={data.plan} today={clock.today} stateOn={(date, session) => loggedSessions.state(date, session, clock.today)} logOn={(date) => loggedSessions.on(date)} lastOn={(session) => loggedSessions.lastScores(session, data.lastScores)} markDone={(session, i) => dayRecords.markDone(session, i)} undoMark={(ids) => dayRecords.unmark(ids)}>
		{#snippet correct(session, blockIndex)}
			{#await import('#lib/features/log/CorrectSets.svelte') then { default: CorrectSets }}<CorrectSets {session} {blockIndex} log={loggedSessions.on(session.date)} />{/await}
		{/snippet}
		{#snippet under(date, session)}
			<DayActions {date} {session} today={clock.today} part="secondary" />
			<RecentDays plan={data.plan} today={clock.today} />
		{/snippet}
		{#snippet end()}
			{#await coachNotice then { default: CoachNotice }}<CoachNotice latest={data.coachUpdate} today={clock.today} />{/await}
		{/snippet}
		{#snippet dock(date, session)}
			<DayActions {date} {session} today={clock.today} part="primary" start={data.startEnabled} />
		{/snippet}
	</Today>
</Viewport>
<Viewport only="desk" page>
	{#key found}
	<Plan picked={found.split('~')[0]} plan={data.plan} today={clock.today} stateOf={(date, session) => loggedSessions.state(date, session, clock.today)} whereOf={(date, session) => loggedSessions.where(date, session)}>
		{#snippet session(session, dayLabel)}
			<SessionView {session} {dayLabel} state={loggedSessions.state(session.date, session, clock.today)} nested log={loggedSessions.on(session.date)} last={loggedSessions.lastScores(session, data.lastScores)} today={clock.today} markDone={(i) => dayRecords.markDone(session, i)} undoMark={(ids) => dayRecords.unmark(ids)}>
				{#snippet correct(blockIndex)}{#await import('#lib/features/log/CorrectSets.svelte') then { default: CorrectSets }}<CorrectSets {session} {blockIndex} log={loggedSessions.on(session.date)} />{/await}{/snippet}
				{#snippet under()}<DayActions date={session.date} {session} today={clock.today} start={data.startEnabled && session.date === clock.today} />{/snippet}
			</SessionView>
		{/snippet}
		{#snippet afterWeek(week)}
			{@const outline = data.outline.find((w) => w.week === week)}
			{#if outline}{#await weekOutline then { default: WeekOutline }}<WeekOutline {outline} />{/await}{/if}
		{/snippet}
		{#snippet actions(date, session)}
			{#if !session}<DayActions {date} today={clock.today} />{/if}
		{/snippet}
	</Plan>
	{/key}
</Viewport>
