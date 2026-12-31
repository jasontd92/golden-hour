<script lang="ts">
	import type { Snippet } from 'svelte';
	import { monthDay, weekdayName } from '#lib/domain/calendar.ts';
	import { phaseName } from '#lib/domain/evolution.ts';
	import type { LastScore } from '#lib/domain/last-score.ts';
	import type { DayLog } from '#lib/domain/log.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { pickToday, weekView } from '#lib/domain/schedule.ts';
	import type { DayState } from '#lib/domain/time-off.ts';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import SessionView from './SessionView.svelte';

	let {
		plan,
		today,
		under,
		end,
		dock,
		stateOn,
		logOn,
		lastOn,
		markDone,
		undoMark,
		correct
	}: {
		plan: PlanSession[];
		today: string;
		under?: Snippet<[date: string, session: PlanSession | undefined]>;
		end?: Snippet<[date: string, session: PlanSession | undefined]>;
		dock?: Snippet<[date: string, session: PlanSession | undefined]>;
		stateOn?: (date: string, session: PlanSession | undefined) => DayState;
		logOn?: (date: string) => DayLog;
		lastOn?: (session: PlanSession) => LastScore[];
		markDone?: (session: PlanSession, blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
		correct?: Snippet<[session: PlanSession, blockIndex: number]>;
	} = $props();

	const pick = $derived(pickToday(plan, today));
	const inPlan = (date: string) => (plan[0]?.date ?? '') <= date && date <= (plan.at(-1)?.date ?? '');

	function kicker(date: string, day: string): string {
		const week = inPlan(date) ? weekView(plan, date)?.week : undefined;
		return week === undefined ? day : `${day} · Week ${week} · ${phaseName(week)}`;
	}
</script>

{#if pick.kind === 'session'}
	{@const session = pick.session}
	{@const date = session.date}
	{#snippet dayUnder()}{@render under?.(date, session)}{/snippet}
	{#snippet dayEnd()}{@render end?.(date, session)}{/snippet}
	{#snippet dayDock()}{@render dock?.(date, session)}{/snippet}
	{#snippet dayCorrect(blockIndex: number)}{@render correct?.(session, blockIndex)}{/snippet}
	{#key date}
		<SessionView
			{session}
			dayLabel={kicker(date, pick.beforePlan ? `${weekdayName(date)}, ${monthDay(date)}` : weekdayName(date))}
			state={stateOn?.(date, session)}
			log={logOn?.(date)}
			last={lastOn?.(session)}
			{today}
			markDone={markDone && ((i: number) => markDone(session, i))}
			{undoMark}
			correct={correct && dayCorrect}
			under={under && dayUnder}
			end={end && dayEnd}
			dock={dock && dayDock}
		/>
	{/key}
{:else}
	<div class="rest">
		<ScreenHeader kicker={kicker(pick.date, weekdayName(pick.date))} title="Rest" />
		<div class="under">{@render under?.(pick.date, undefined)}{@render end?.(pick.date, undefined)}</div>
		{#if dock}<div class="dock">{@render dock(pick.date, undefined)}</div>{/if}
	</div>
{/if}

<style>
	.rest {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.under {
		flex: 1;
		padding: 0 var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.dock {
		position: sticky;
		bottom: calc(var(--tab-bar-height, 0px) + 4px + max(var(--safe-bottom, 0px), 8px));
		padding: var(--space-3) var(--space-4) 0;
		display: flex;
		flex-direction: column;
	}
</style>
