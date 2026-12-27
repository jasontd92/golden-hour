<script lang="ts">
	import { resolve } from '$app/paths';
	import { blockWeekOf, nextWeeklyWrite, stillMatters, updateTitle, type CoachUpdate } from '#lib/domain/coach-updates.ts';
	import { phaseName } from '#lib/domain/evolution.ts';
	import { planWeeks } from '#lib/domain/plan.ts';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import SignalMarks from './SignalMarks.svelte';
	import { caption, shortDate } from './words.ts';

	let { updates, coachWeeks, blockStart, today }: { updates: CoachUpdate[]; coachWeeks: number[]; blockStart: string; today: string } = $props();

	const week = $derived(blockWeekOf(blockStart, today));
	const inBlock = $derived(week >= 1 && week <= planWeeks);
	const next = $derived(nextWeeklyWrite(today, blockStart, coachWeeks));
	const groups = $derived(
		updates.filter((update) => stillMatters(update, blockStart, today)).reduce<{ week: number; updates: CoachUpdate[] }[]>((all, update) => {
			const n = blockWeekOf(blockStart, update.today);
			const last = all.at(-1);
			if (last?.week === n) last.updates.push(update);
			else all.push({ week: n, updates: [update] });
			return all;
		}, [])
	);
</script>

<ScreenHeader title="Coach" kicker={inBlock ? `Week ${week} of ${planWeeks} · ${phaseName(week)}` : undefined} />
<main>
	<dl>
		{#if next}
			<div>
				<dt>Next week's plan</dt>
				<dd>Week <span class="num">{next.week}</span> · {next.date === today ? 'Today' : shortDate(next.date)}</dd>
			</div>
		{/if}
		<div>
			<dt>Checks your record</dt>
			<dd>Every night</dd>
		</div>
	</dl>

	{#each groups as group (group.week)}
		<section aria-labelledby="coach-week-{group.week}">
			<h2 id="coach-week-{group.week}">Week {group.week}</h2>
			<div class="rows">
				{#each group.updates as update (update.id)}
					{@const line = caption(update, today)}
					<Row tall href={resolve('/coach/[id]', { id: update.id })}>
						<span class="text">
							<span class="title">{updateTitle(update, blockStart)}</span>
							<span class="caption" class:attention={update.retry === 'stopped'}>{[shortDate(update.today), line].filter(Boolean).join(' · ')}</span>
						</span>
						{#snippet marks()}<SignalMarks signals={update.signals} />{/snippet}
					</Row>
				{/each}
			</div>
		</section>
	{:else}
		<p class="empty">Each change the coach makes to your plan shows here, the day it makes it.</p>
	{/each}

	<Disclosure>
		{#snippet summary()}What the coach reads{/snippet}
		<h3>Acts on</h3>
		<ul class="reads">
			<li><span class="slot"><Mark kind="off" label="Time off" /></span>Time off you set ahead, and main-lift days you marked off after missing them</li>
			<li><span class="slot"><Mark kind="away" pending label="Away, plan not yet updated" /></span>Days away the plan does not fit yet</li>
			<li><span class="slot"></span>Weeks ahead that a trip or days off leave without a main lift or a test: it outlines them once, and writes each later week to follow</li>
			<li><span class="slot"></span>Fridays: next week, if it is not written and you are not off for all of it</li>
		</ul>
		<h3>Reads when it writes</h3>
		<ul class="reads">
			<li><span class="slot"></span>What you logged in the last three weeks: sets, loads, reps, effort, scores, runs and notes</li>
			<li><span class="slot"></span>The block plan and the last three weeks it wrote</li>
			<li><span class="slot"></span>The four weeks after the one it writes, and its outline of them</li>
		</ul>
	</Disclosure>
</main>

<style>
	main {
		padding: 0 var(--space-4) var(--space-8);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	dl {
		margin: 0;
		border-bottom: 1px solid var(--border-glass);
	}

	dl > div {
		min-height: 52px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		border-top: 1px solid var(--border-glass);
		font-size: var(--type-body);
	}

	dt {
		flex: 1;
		color: var(--text-muted);
	}

	dd {
		margin: 0;
	}

	.num {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	section {
		display: flex;
		flex-direction: column;
	}

	h2 {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--type-secondary);
		font-weight: 400;
		color: var(--text-muted);
	}

	.rows {
		border-bottom: 1px solid var(--border-glass);
	}

	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) 0;
	}

	.caption {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.caption.attention {
		color: var(--attention);
	}

	.empty {
		margin: 0;
		padding: 0 var(--space-2);
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	.reads {
		margin: 0;
		padding: 0 var(--space-2);
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		font-size: var(--type-secondary);
	}

	.reads li {
		min-height: 24px;
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.slot {
		flex: none;
		width: 18px;
		display: inline-flex;
		justify-content: center;
	}

	h3 {
		margin: var(--space-3) var(--space-2) var(--space-2);
		font-size: var(--type-caption);
		font-weight: 400;
		color: var(--text-muted);
	}
</style>
