<script lang="ts">
	import { resolve } from '$app/paths';
	import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { backOn, timeOffLabels, timeOffSpan, type TimeOffRecord } from '#lib/domain/time-off.ts';
	import DaySheet, { type SheetStep } from './DaySheet.svelte';
	import { dayRecords, loggedSessions } from './effects.svelte.ts';

	let { date, session, today }: { date: string; session?: PlanSession | undefined; today: string } = $props();

	let sheet = $state<{ step: SheetStep; timeOff?: TimeOffRecord }>();

	const day = $derived(loggedSessions.state(date, session, today));
	const activities = $derived(loggedSessions.activities(date));
	const untold = $derived(day.kind === 'off' && day.timeOff.reason === 'other_activity' && activities.length === 0 && date <= today);

	const backRule =
		'Back after days off (sick, hurt, travel or other): no hard session until the return rules allow it. Sick: 24 h with no fever and no symptoms first. Hurt: no pain at rest first; 3 or more days off, two separate 30 min walks without pain too. Days off 1-2: the next planned hard day; 3-6: back day 2; 7-13: day 4; 14 or more: day 8. Lifts are not hard sessions here: they follow the Lifting table on the Rules page.';

	async function back(timeOff: TimeOffRecord): Promise<void> {
		const ending = backOn(timeOff, today);
		if (ending.kind === 'remove') await dayRecords.remove(timeOff.id);
		else await dayRecords.changeTimeOff(timeOff.id, { to: ending.to });
	}
</script>

{#if loggedSessions.loaded}
	<div class="day-actions">
		{#each activities as activity (activity.id)}
			<p>
				<span>{activity.name} · <span class="num">{activity.minutes}</span> min · RPE <span class="num">{activity.rpe}</span></span>
				<button type="button" class="quiet" aria-label="Remove {activity.name}" onclick={() => dayRecords.remove(activity.id)}>Remove</button>
			</p>
		{/each}
		{#if day.kind === 'off'}
			{@const timeOff = day.timeOff}
			<p>
				<span>{timeOffLabels[timeOff.reason]} {timeOffSpan(timeOff)}</span>
				{#if timeOff.to === undefined && date <= today}
					<button type="button" class="strong" onclick={() => back(timeOff)}>I’m back</button>
				{/if}
				<button type="button" class="quiet" onclick={() => (sheet = { step: 'length', timeOff })}>Change</button>
			</p>
			{#if !day.timeOff.to || day.timeOff.to >= today}<p class="back-rule">{backRule}</p>{/if}
			{#if untold}<button type="button" class="quiet" onclick={() => (sheet = { step: 'activity' })}>Add what you did</button>{/if}
		{:else if day.kind === 'notLogged'}
			<p>
				<span>Not logged</span>
				<a class="strong" href={resolve('/log/[date]', { date })}>Did it</a>
				<button type="button" class="quiet" onclick={() => (sheet = { step: 'reason' })}>Missed</button>
			</p>
		{:else if day.kind === 'planned'}
			<button type="button" class="quiet" onclick={() => (sheet = { step: 'reason' })}>{date === today ? 'Skip' : 'Time off'}</button>
		{:else}
			<p class="choices">
				{#if date <= today}<button type="button" onclick={() => (sheet = { step: 'activity' })}>Add activity</button>{/if}
				{#if day.kind === 'rest'}<button type="button" onclick={() => (sheet = { step: 'reason' })}>Time off</button>{/if}
			</p>
		{/if}
	</div>
	{#if sheet}
		<DaySheet
			{date}
			{today}
			title="{weekdayShort(date)} {monthDay(date)}"
			step={sheet.step}
			timeOff={sheet.timeOff}
			skipped={day.kind === 'planned' || day.kind === 'notLogged'}
			onclose={() => (sheet = undefined)}
		/>
	{/if}
{/if}

<style>
	.day-actions {
		padding: 4px 0 12px;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		font-size: 15px;
	}

	p {
		margin: 0;
		padding: 0 8px;
		min-height: 44px;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 8px;
	}

	button,
	a {
		min-height: 44px;
		padding: 0 8px;
		display: inline-flex;
		align-items: center;
		border: 0;
		background: none;
		font: inherit;
		color: var(--text-muted);
		text-decoration: none;
		cursor: pointer;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
	}

	.back-rule {
		padding: 4px 8px;
		line-height: 1.5;
		color: var(--text-muted);
	}

	.choices {
		padding: 0;
	}

	.strong {
		color: var(--accent);
	}
</style>
