<script lang="ts">
	import { resolve } from '$app/paths';
	import { dateRange, weekdayShort } from '#lib/domain/calendar.ts';
	import { isHardSession, planWeeks, type PlanSession } from '#lib/domain/plan.ts';
	import { weekView } from '#lib/domain/schedule.ts';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let {
		plan,
		highlighted,
		mark
	}: { plan: PlanSession[]; highlighted: string; mark?: (date: string, session: PlanSession | undefined) => string | undefined } = $props();

	const view = $derived(weekView(plan, highlighted));
</script>

{#if view}
	<ScreenHeader kicker={dateRange(view.days[0]?.date ?? '', view.days.at(-1)?.date ?? '')}>
		{#snippet title()}Week {view.week} <span class="of">of {planWeeks}</span>{/snippet}
	</ScreenHeader>
	<main>
		{#each view.days as day (day.date)}
			{@const current = day.date === highlighted}
			{@const state = mark?.(day.date, day.session)}
			{#if day.session}
				{@const session = day.session}
				<Row tall href={current ? resolve('/') : resolve('/day/[date]', { date: day.date })} current={current ? 'date' : undefined}>
					<span class="day" class:current>{weekdayShort(day.date)}</span>
					<span class="title" class:current>{session.title}</span>
					{#snippet marks()}
						{#if state}<span class="state">{state}</span>{/if}
						{#if isHardSession(session)}<Mark kind="hard" />{/if}
					{/snippet}
				</Row>
			{:else}
				<Row tall muted current={current ? 'date' : undefined}>
					<span class="day" class:current>{weekdayShort(day.date)}</span>
					<span class="title" class:current>Rest</span>
				</Row>
			{/if}
		{/each}
	</main>
{/if}

<style>
	.state {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.of {
		color: var(--text-muted);
		font-weight: 600;
	}

	main {
		padding: 0 var(--space-4);
		display: flex;
		flex-direction: column;
	}

	main > :global(.row:last-child) {
		border-bottom: 1px solid var(--border-glass);
	}

	.day {
		width: 36px;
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
</style>
