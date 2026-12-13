<script lang="ts">
	import { dateRange } from '#lib/domain/calendar.ts';
	import type { MainLift } from '#lib/domain/evolution.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import type { DayState } from '#lib/domain/time-off.ts';
	import { weekSummary } from '#lib/domain/plan-grid.ts';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let {
		plan,
		week,
		today,
		stateOf
	}: { plan: PlanSession[]; week: number; today: string; stateOf: (date: string, session: PlanSession | undefined) => DayState } = $props();

	const liftNames: Record<MainLift, string> = { back_squat: 'Squat TM', shoulder_press: 'Press TM', deadlift: 'Deadlift TM' };

	const summary = $derived(weekSummary(plan, week));
	const rows = $derived.by(() => {
		if (!summary) return [];
		const sessions = plan.filter((s) => s.week === week);
		const facts: [name: string, value: string][] = [];
		if (summary.scheme) facts.push(['Main lifts', summary.scheme]);
		for (const tm of summary.trainingMaxes) facts.push([liftNames[tm.lift], String(tm.value)]);
		if (summary.longRunMinutes !== undefined) facts.push(['Long run', `${summary.longRunMinutes} min`]);
		if (!summary.scheme && summary.tests > 0) facts.push(['Tests', String(summary.tests)]);
		if (summary.monday <= today) {
			const done = sessions.filter((s) => stateOf(s.date, s).kind === 'done').length;
			facts.push(['Done', `${done} of ${summary.planned}`]);
		}
		return facts;
	});
</script>

{#if summary}
	<ScreenHeader nested kicker={dateRange(summary.monday, summary.sunday)} title="Week {summary.week} · {summary.phase}" />
	<dl>
		{#each rows as [name, value] (name)}
			<div>
				<dt>{name}</dt>
				<dd class="num">{value}</dd>
			</div>
		{/each}
	</dl>
{/if}

<style>
	dl {
		margin: 0;
		border-bottom: 1px solid var(--border-glass);
	}

	div {
		min-height: 52px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		gap: 10px;
		border-top: 1px solid var(--border-glass);
		font-size: var(--type-body);
	}

	dt {
		flex: 1;
		color: var(--text-muted);
	}

	dd {
		margin: 0;
		font-size: var(--type-secondary);
	}
</style>
