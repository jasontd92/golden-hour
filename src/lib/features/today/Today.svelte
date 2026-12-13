<script lang="ts">
	import type { Snippet } from 'svelte';
	import { monthDay, weekdayName } from '#lib/domain/calendar.ts';
	import type { LastScore } from '#lib/domain/last-score.ts';
	import type { DayLog } from '#lib/domain/log.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { pickToday } from '#lib/domain/schedule.ts';
	import SessionView from './SessionView.svelte';

	let {
		plan,
		today,
		startable,
		day,
		logOn,
		lastOn,
		markDone,
		undoMark
	}: {
		plan: PlanSession[];
		today: string;
		startable?: boolean;
		day?: Snippet<[date: string, session: PlanSession | undefined]>;
		logOn?: (date: string) => DayLog;
		lastOn?: (session: PlanSession) => LastScore[];
		markDone?: (session: PlanSession, blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
	} = $props();

	const pick = $derived(pickToday(plan, today));
</script>

{#if pick.kind === 'session'}
	{@const date = pick.session.date}
	{#key date}
		<SessionView
			session={pick.session}
			dayLabel={pick.beforePlan ? `${weekdayName(date)}, ${monthDay(date)}` : weekdayName(date)}
			{startable}
			log={logOn?.(date)}
			last={lastOn?.(pick.session)}
			{today}
			markDone={markDone && ((i: number) => markDone(pick.session, i))}
			{undoMark}
		>
			{#snippet actions()}{@render day?.(date, pick.session)}{/snippet}
		</SessionView>
	{/key}
{:else}
	<header>
		<p>{weekdayName(pick.date)}</p>
		<h1>Rest</h1>
	</header>
	{@render day?.(pick.date, undefined)}
{/if}

<style>
	header {
		padding: 24px 24px 28px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	p {
		margin: 0;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	h1 {
		font-size: var(--type-title-1);
		line-height: 1.08;
	}
</style>
