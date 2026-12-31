<script lang="ts">
	import { monthDay, weekdayName } from '#lib/domain/calendar.ts';
	import { phaseName } from '#lib/domain/evolution.ts';
	import DayActions from '#lib/features/log/DayActions.svelte';
	import { dayRecords, loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import SessionView from '#lib/features/today/SessionView.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();
</script>

<svelte:head>
	<title>{data.session.title} · Golden Hour</title>
</svelte:head>

{#key data.session.date}
	{@const date = data.session.date}
	<SessionView
		session={data.session}
		dayLabel="{weekdayName(date)}, {monthDay(date)} · Week {data.session.week} · {phaseName(data.session.week)}"
		state={loggedSessions.state(date, data.session, clock.today)}
		log={loggedSessions.on(date)}
		last={loggedSessions.lastScores(data.session, data.lastScores)}
		today={clock.today}
		markDone={(i) => dayRecords.markDone(data.session, i)}
		undoMark={(ids) => dayRecords.unmark(ids)}
	>
		{#snippet correct(blockIndex)}{#await import('#lib/features/log/CorrectSets.svelte') then { default: CorrectSets }}<CorrectSets session={data.session} {blockIndex} log={loggedSessions.on(date)} />{/await}{/snippet}
		{#snippet under()}<DayActions {date} session={data.session} today={clock.today} part="secondary" />{/snippet}
		{#snippet dock()}<DayActions {date} session={data.session} today={clock.today} part="primary" start={data.startEnabled && date === clock.today} />{/snippet}
	</SessionView>
{/key}
