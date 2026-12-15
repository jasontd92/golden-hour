<script lang="ts">
	import { resolve } from '$app/paths';
	import { monthDay, weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { placeName } from '#lib/domain/away.ts';
	import { backOn, timeOffSpan, type TimeOffRecord } from '#lib/domain/time-off.ts';
	import Button from '#lib/ui/Button.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import type { SheetStep } from './DaySheet.svelte';
	import { dayRecords, loggedSessions } from './effects.svelte.ts';

	let {
		date,
		session,
		today,
		part = 'all',
		start = false
	}: {
		date: string;
		session?: PlanSession | undefined;
		today: string;
		part?: 'all' | 'primary' | 'secondary';
		start?: boolean;
	} = $props();

	let sheet = $state<{ step: SheetStep; timeOff?: TimeOffRecord }>();
	let whereSheet = $state(false);

	const day = $derived(loggedSessions.state(date, session, today));
	const log = $derived(loggedSessions.on(date));
	const started = $derived(log.session !== undefined || log.sets.length > 0);
	const activities = $derived(loggedSessions.activities(date));
	const sessionLink = $derived(resolve('/log/[date]', { date }));

	type Primary = { label: string; href: string } | { label: string; timeOff: TimeOffRecord };

	// why: one primary per screen (DESIGN.md §4 Day): Start, Continue, Review, Log it or I’m back; Start and today’s Continue only where the screen offers the session flow
	const primary = $derived.by((): Primary | undefined => {
		if (day.kind === 'off') return day.timeOff.to === undefined && date <= today ? { label: 'I’m back', timeOff: day.timeOff } : undefined;
		if (!session) return undefined;
		if (log.session) return { label: 'Review', href: sessionLink };
		if (day.kind === 'notLogged') return { label: 'Log it', href: sessionLink };
		if (started) return date < today || start ? { label: 'Continue', href: sessionLink } : undefined;
		return start && date >= today ? { label: 'Start', href: sessionLink } : undefined;
	});

	const timeOff = $derived(day.kind === 'off' ? day.timeOff : undefined);
	const span = $derived(timeOff && timeOff.to !== timeOff.from ? timeOffSpan(timeOff) : undefined);
	const comingBack = $derived(timeOff !== undefined && (!timeOff.to || timeOff.to >= today));
	const untold = $derived(timeOff?.reason === 'other_activity' && activities.length === 0 && date <= today);
	const offersTimeOff = $derived(day.kind === 'planned' || day.kind === 'notLogged' || day.kind === 'rest');
	const offersActivity = $derived((day.kind === 'rest' || day.kind === 'done') && date <= today);
	const away = $derived(loggedSessions.awayRecord(date));
	const where = $derived(loggedSessions.where(date, session));
	const awaySpan = $derived(away ? timeOffSpan(away) : undefined);
	// why: where you will be is set ahead (DESIGN.md §2); a day already gone or taken off has nowhere to plan for
	const offersWhere = $derived(date >= today && !timeOff && day.kind !== 'done');
	const sheetTitle = $derived(date < today && session ? `Why no session, ${weekdayShort(date)} ${monthDay(date)}?` : `Taking ${weekdayShort(date)} ${monthDay(date)} off?`);

	async function back(record: TimeOffRecord): Promise<void> {
		const ending = backOn(record, today);
		if (ending.kind === 'remove') await dayRecords.remove(record.id);
		else await dayRecords.changeTimeOff(record.id, { to: ending.to });
	}
</script>

{#if loggedSessions.loaded}
	{#if part !== 'secondary' && primary}
		<div class="primary">
			{#if 'href' in primary}
				<Button variant="primary" href={primary.href}>{primary.label}</Button>
			{:else}
				{@const record = primary.timeOff}
				<Button variant="primary" onclick={() => back(record)}>{primary.label}</Button>
			{/if}
		</div>
	{/if}
	{#if part !== 'primary' && (activities.length > 0 || timeOff || offersTimeOff || offersActivity || offersWhere || away)}
		<div class="day-actions">
			{#each activities as activity (activity.id)}
				<p>
					<span>{activity.name} · <span class="num">{activity.minutes}</span> min · RPE <span class="num">{activity.rpe}</span></span>
					<Button variant="quiet" aria-label="Remove {activity.name}" onclick={() => dayRecords.remove(activity.id)}>Remove</Button>
				</p>
			{/each}
			{#if timeOff}
				{@const record = timeOff}
				{#if span}<p class="span">{span[0]?.toUpperCase()}{span.slice(1)}</p>{/if}
				<p>
					<Button variant="quiet" onclick={() => (sheet = { step: 'length', timeOff: record })}>Change</Button>
					{#if comingBack}<Button variant="quiet" href="{resolve('/rules')}?for={record.reason}">Rules</Button>{/if}
					{#if untold}<Button variant="quiet" onclick={() => (sheet = { step: 'activity' })}>Add what you did</Button>{/if}
				</p>
			{/if}
			{#if away && !timeOff}
				{@const record = away}
				<p class="away">{#if record.place !== 'home'}<Mark kind="away" />{/if}<span>{placeName(record.place)}{awaySpan ? ` · ${awaySpan}` : ''}</span></p>
				{#if where?.pending && session}<p><span>Still planned for {placeName(session.location)} until the coach rewrites it.</span></p>{/if}
				<p>
					<Button variant="quiet" onclick={() => (whereSheet = true)}>Change</Button>
					<Button variant="quiet" aria-label="Remove {placeName(record.place)}" onclick={() => dayRecords.remove(record.id)}>Remove</Button>
				</p>
			{/if}
			{#if !timeOff && (offersTimeOff || offersActivity || (offersWhere && !away))}
				<p>
					{#if offersWhere && !away}<Button variant="quiet" onclick={() => (whereSheet = true)}>Where</Button>{/if}
					{#if offersTimeOff}<Button variant="quiet" onclick={() => (sheet = { step: 'reason' })}>Time off</Button>{/if}
					{#if offersActivity}<Button variant="quiet" onclick={() => (sheet = { step: 'activity' })}>Add activity</Button>{/if}
				</p>
			{/if}
		</div>
	{/if}
	{#if whereSheet}
		{#await import('./WhereSheet.svelte') then { default: WhereSheet }}
			<WhereSheet {date} title="Where will you be, {weekdayShort(date)} {monthDay(date)}?" {away} onclose={() => (whereSheet = false)} />
		{/await}
	{/if}
	{#if sheet}
		{#await import('./DaySheet.svelte') then { default: DaySheet }}
			<DaySheet
				{date}
				{today}
				title={sheetTitle}
				step={sheet.step}
				timeOff={sheet.timeOff}
				skipped={day.kind === 'planned' || day.kind === 'notLogged'}
				onclose={() => (sheet = undefined)}
			/>
		{/await}
	{/if}
{/if}

<style>
	.primary {
		display: flex;
		flex-direction: column;
	}

	.day-actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	p {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
	}

	p > span,
	.span {
		padding-inline: var(--space-2);
	}

	.span,
	.away {
		color: var(--text-primary);
	}
</style>
