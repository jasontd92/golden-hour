<script lang="ts">
	import { monthDay, weekdayName } from '#lib/domain/calendar.ts';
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
	<SessionView session={data.session} dayLabel="{weekdayName(data.session.date)}, {monthDay(data.session.date)}" log={loggedSessions.on(data.session.date)} last={loggedSessions.lastScores(data.session, data.lastScores)} today={clock.today} markDone={(i) => dayRecords.markDone(data.session, i)} undoMark={(ids) => dayRecords.unmark(ids)}>
		{#snippet actions()}<div class="phone-day"><DayActions date={data.session.date} session={data.session} today={clock.today} /></div>{/snippet}
	</SessionView>
{/key}

<style>
	.phone-day {
		padding: 0 var(--space-4);
	}
</style>
