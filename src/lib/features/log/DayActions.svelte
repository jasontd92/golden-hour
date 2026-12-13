<script lang="ts">
	import { resolve } from '$app/paths';
	import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { backOn, timeOffLabels, timeOffSpan, type TimeOffRecord } from '#lib/domain/time-off.ts';
	import Button from '#lib/ui/Button.svelte';
	import type { SheetStep } from './DaySheet.svelte';
	import { dayRecords, loggedSessions } from './effects.svelte.ts';

	let { date, session, today }: { date: string; session?: PlanSession | undefined; today: string } = $props();

	let sheet = $state<{ step: SheetStep; timeOff?: TimeOffRecord }>();

	const day = $derived(loggedSessions.state(date, session, today));
	const activities = $derived(loggedSessions.activities(date));
	const untold = $derived(day.kind === 'off' && day.timeOff.reason === 'other_activity' && activities.length === 0 && date <= today);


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
				<Button variant="quiet" aria-label="Remove {activity.name}" onclick={() => dayRecords.remove(activity.id)}>Remove</Button>
			</p>
		{/each}
		{#if day.kind === 'off'}
			{@const timeOff = day.timeOff}
			<p>
				<span>{timeOffLabels[timeOff.reason]} {timeOffSpan(timeOff)}</span>
				{#if timeOff.to === undefined && date <= today}
					<Button onclick={() => back(timeOff)}>I’m back</Button>
				{/if}
				<Button variant="quiet" onclick={() => (sheet = { step: 'length', timeOff })}>Change</Button>
			</p>
			{#if !day.timeOff.to || day.timeOff.to >= today}<Button variant="quiet" href="{resolve('/rules')}?for={timeOff.reason}">Coming back</Button>{/if}
			{#if untold}<Button variant="quiet" onclick={() => (sheet = { step: 'activity' })}>Add what you did</Button>{/if}
		{:else if day.kind === 'notLogged'}
			<p>
				<span>Not logged</span>
				<Button href={resolve('/log/[date]', { date })}>Did it</Button>
				<Button variant="quiet" onclick={() => (sheet = { step: 'reason' })}>Missed</Button>
			</p>
		{:else if day.kind === 'planned'}
			<Button variant="quiet" onclick={() => (sheet = { step: 'reason' })}>{date === today ? 'Skip' : 'Time off'}</Button>
		{:else}
			<p class="choices">
				{#if session && date < today}<Button href={resolve('/log/[date]', { date })}>{loggedSessions.on(date).session ? 'Review' : 'Continue'}</Button>{/if}
				{#if date <= today}<Button variant="quiet" onclick={() => (sheet = { step: 'activity' })}>Add activity</Button>{/if}
				{#if day.kind === 'rest'}<Button variant="quiet" onclick={() => (sheet = { step: 'reason' })}>Time off</Button>{/if}
			</p>
		{/if}
	</div>
	{#if sheet}
		{#await import('./DaySheet.svelte') then { default: DaySheet }}
		<DaySheet
			{date}
			{today}
			title="{weekdayShort(date)} {monthDay(date)}"
			step={sheet.step}
			timeOff={sheet.timeOff}
			skipped={day.kind === 'planned' || day.kind === 'notLogged'}
			onclose={() => (sheet = undefined)}
		/>
		{/await}
	{/if}
{/if}

<style>
	.day-actions {
		padding: var(--space-1) 0 var(--space-3);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		font-size: var(--type-secondary);
	}

	p {
		margin: 0;
		padding: 0 var(--space-2);
		min-height: 44px;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
	}

	.choices {
		padding: 0;
	}
</style>
