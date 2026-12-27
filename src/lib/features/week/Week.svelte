<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { dateRange, weekdayShort } from '#lib/domain/calendar.ts';
	import { phaseName } from '#lib/domain/evolution.ts';
	import { isHardSession, planWeeks, type PlanSession } from '#lib/domain/plan.ts';
	import { planWeekRange, weekView, weekViewOf } from '#lib/domain/schedule.ts';
	import { placeName, type Whereabouts } from '#lib/domain/where.ts';
	import type { DayState } from '#lib/domain/time-off.ts';
	import Mark, { todayOutline, type MarkKind } from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let {
		plan,
		highlighted,
		today,
		week,
		stateOf,
		whereOf,
		after
	}: {
		plan: PlanSession[];
		highlighted: string;
		today: string;
		week?: number | undefined;
		stateOf?: (date: string, session: PlanSession | undefined) => DayState;
		whereOf?: (date: string, session: PlanSession | undefined) => Whereabouts | undefined;
		after?: Snippet<[week: number]>;
	} = $props();

	const markKinds: Partial<Record<DayState['kind'], MarkKind>> = { done: 'done', inProgress: 'partial', notLogged: 'open', off: 'off' };

	const current = $derived(weekView(plan, highlighted));
	const view = $derived(week === undefined ? current : weekViewOf(plan, week));
	const range = $derived(planWeekRange(plan));
	const away = $derived(view !== undefined && current !== undefined && view.week !== current.week);
	const weekHref = (n: number) => `${resolve('/week')}?w=${n}`;
</script>

{#snippet chevron(path: string)}<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={path}></path></svg>{/snippet}

<!-- why: the pin keeps its own slot, so it lines up down the week whether or not the day is hard (DESIGN.md §1.8) -->
{#snippet awayMark(where: Whereabouts | undefined)}
	<span class="slot">{#if where && where.place !== 'home'}<Mark kind="away" pending={where.pending} label="Away: {placeName(where.place)}{where.pending ? ', plan not yet updated' : ''}" />{/if}</span>
{/snippet}

{#snippet stateMark(state: DayState | undefined)}
	{@const kind = state && markKinds[state.kind]}
	<span class="slot">{#if kind}<Mark {kind} reason={state?.kind === 'off' ? state.timeOff.reason : undefined} />{/if}</span>
{/snippet}

{#if view && range}
	<ScreenHeader kicker="{dateRange(view.days[0]?.date ?? '', view.days.at(-1)?.date ?? '')} · {phaseName(view.week)}">
		{#snippet title()}Week {view.week} <span class="of">of {planWeeks}</span>{/snippet}
	</ScreenHeader>
	<!-- why: each control keeps its slot while unavailable (DESIGN.md §1.8), and is absent rather than dimmed (§1.2) -->
	<nav class="steps" aria-label="Weeks">
		{#if view.week > range.first}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- weekHref builds on resolve() -->
			<a class="step pressable" href={weekHref(view.week - 1)} aria-label="Previous week, week {view.week - 1}">{@render chevron('M15 6l-6 6 6 6')}Week <span class="num">{view.week - 1}</span></a>
		{:else}
			<span class="step" aria-hidden="true"></span>
		{/if}
		{#if away}
			<a class="step here pressable" href={resolve('/week')}>This week</a>
		{:else}
			<span class="step here" aria-hidden="true"></span>
		{/if}
		{#if view.week < range.last}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- weekHref builds on resolve() -->
			<a class="step next pressable" href={weekHref(view.week + 1)} aria-label="Next week, week {view.week + 1}">Week <span class="num">{view.week + 1}</span>{@render chevron('M9 6l6 6-6 6')}</a>
		{:else}
			<span class="step next" aria-hidden="true"></span>
		{/if}
	</nav>
	<main>
		<div class="days">
		{#each view.days as day (day.date)}
			{@const isCurrent = day.date === highlighted}
			{@const state = stateOf?.(day.date, day.session)}
			{@const where = whereOf?.(day.date, day.session)}
			{#if day.session}
				{@const session = day.session}
				<Row tall href={isCurrent ? resolve('/') : resolve('/day/[date]', { date: day.date })} current={isCurrent ? 'date' : undefined}>
					<span class="day {day.date === today ? todayOutline : ''}" class:current={isCurrent}>{weekdayShort(day.date)}</span>
					<span class="title" class:current={isCurrent}>{session.title}</span>
					{#snippet marks()}
						{@render awayMark(where)}
						<span class="slot dot">{#if isHardSession(session)}<Mark kind="hard" />{/if}</span>
						{@render stateMark(state)}
					{/snippet}
				</Row>
			{:else}
				<Row tall muted current={isCurrent ? 'date' : undefined}>
					<span class="day {day.date === today ? todayOutline : ''}" class:current={isCurrent}>{weekdayShort(day.date)}</span>
					<span class="title" class:current={isCurrent}>Rest</span>
					{#snippet marks()}{@render awayMark(where)}{#if state?.kind === 'off'}{@render stateMark(state)}{/if}{/snippet}
				</Row>
			{/if}
		{/each}
		</div>
		{@render after?.(view.week)}
	</main>
{/if}

<style>
	.of {
		color: var(--text-muted);
		font-weight: 600;
	}

	.steps {
		padding: 0 var(--space-4) var(--space-2);
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
	}

	.step {
		min-width: 44px;
		min-height: 44px;
		padding: 0 var(--space-2);
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--text-muted);
		font-size: var(--type-secondary);
		text-decoration: none;
	}

	.here {
		justify-self: center;
	}

	.next {
		justify-self: end;
	}

	.num {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	main {
		padding: 0 var(--space-4);
		display: flex;
		flex-direction: column;
	}

	.days > :global(.row:last-child) {
		border-bottom: 1px solid var(--border-glass);
	}

	.day {
		width: 44px;
		padding: var(--space-1) 0;
		border-radius: var(--radius-sm);
		text-align: center;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.title {
		flex: 1;
		font-size: var(--type-body);
	}

	.day.current {
		color: var(--accent);
		font-weight: 600;
	}

	.title.current {
		font-weight: 600;
	}

	.slot {
		width: 18px;
		display: inline-flex;
		justify-content: center;
	}

	.slot.dot {
		width: 8px;
	}

	@media (hover: hover) and (pointer: fine) {
		a.step:hover {
			color: var(--text-primary);
		}
	}
</style>
