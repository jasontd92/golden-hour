<script lang="ts">
	import { resolve } from '$app/paths';
	import { monthDay } from '#lib/domain/calendar.ts';
	import { planWeeks, type PlanSession } from '#lib/domain/plan.ts';
	import { nextAttempt } from '#lib/domain/plan-grid.ts';
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import { defaultRange, evolutionContext, progressRanges, type ProgressRange } from '#lib/domain/progress-evolution.ts';
	import type { ProgressRow } from '#lib/domain/progress.ts';
	import { weeksSince } from '#lib/domain/evolution-chart.ts';
	import About from './About.svelte';
	import EvolutionChart from './EvolutionChart.svelte';
	import HistoryList from './HistoryList.svelte';
	import RangeChart from './RangeChart.svelte';
	import Recorded from './Recorded.svelte';
	import Stats from './Stats.svelte';
	import Trend from './Trend.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';

	let {
		benchmarks,
		lifts,
		benchmarkCount,
		liftCount,
		details,
		picked,
		plan,
		firstMonday,
		today
	}: {
		benchmarks: ProgressRow[];
		lifts: ProgressRow[];
		benchmarkCount: number;
		liftCount: number;
		details: ProgressDetail[];
		picked?: ProgressDetail | undefined;
		plan: PlanSession[];
		firstMonday: string;
		today: string;
	} = $props();

	const groups = $derived([
		{ name: 'Benchmarks', kind: 'benchmark' as const, rows: benchmarks, all: { label: 'All benchmarks', href: resolve('/progress/benchmarks'), count: benchmarkCount } },
		{ name: 'Lifts · 1 rep max', kind: 'lift' as const, rows: lifts, all: { label: 'All lifts', href: resolve('/progress/lifts'), count: liftCount } }
	]);
	let chosen = $state<string | undefined>();
	let range = $state<ProgressRange | undefined>();
	const key = (kind: string, id: string) => `${kind}:${id}`;
	const selected = $derived(
		details.find((d) => key(d.kind, d.id) === chosen) ?? picked ?? details[0]
	);
	const evolution = $derived(selected ? evolutionContext(plan, selected, firstMonday) : undefined);
	const ranges = $derived(progressRanges(evolution));
	const shown = $derived(range && ranges.includes(range) ? range : defaultRange(evolution));
	const week = $derived(Math.floor(weeksSince(firstMonday, today)) + 1);
	const next = $derived(selected ? nextAttempt(plan, selected.kind, selected.id, today) : undefined);
</script>

<div class="progress">
	<section aria-label="Results">
		<ScreenHeader
			inset={false}
			kicker="Evolution 5 · {week < 1 ? `starts ${monthDay(firstMonday)}` : week > planWeeks ? 'done' : `week ${week} of ${planWeeks}`}"
			title="Progress"
		/>
		<div class="groups">
			{#each groups as group (group.name)}
				<div class="group">
					<h2>{group.name}</h2>
					<ul aria-label={group.name}>
						{#each group.rows as row (row.id)}
							{@const current = selected?.kind === group.kind && selected.id === row.id}
							<li>
								<Row pressed={current} onclick={() => (chosen = key(group.kind, row.id))}>
									{row.name}
									{#snippet marks()}{#if row.conflicted}<Mark kind="conflict" />{/if}<Trend values={row.trend} better={row.better} />{/snippet}
									{#snippet value()}<Recorded score={row.best} unit={row.unit} on={row.setOn} recency {today} />{/snippet}
								</Row>
							</li>
						{/each}
						<li>
							<Row href={group.all.href}>
								{group.all.label}
								{#snippet value()}{group.all.count}{/snippet}
							</Row>
						</li>
					</ul>
				</div>
			{/each}
		</div>
	</section>

	{#if selected}
		<article aria-label={selected.name}>
			<ScreenHeader nested kicker="{selected.kind === 'lift' ? 'Lift' : 'Benchmark'} · {selected.unit}" title={selected.name}>
				{#snippet trailing()}<Stats detail={selected} {today} {next} size="stat" />{/snippet}
			</ScreenHeader>
			{#if selected.about}<div class="what"><About lines={selected.about} /></div>{/if}
			<div class="ranges"><Segmented choices={ranges} bind:value={() => shown, (choice) => (range = choice)} label="Chart range" /></div>
			{#key key(selected.kind, selected.id)}
				{#if shown === 'Evolution' && evolution}
					<EvolutionChart detail={selected} trainingMaxes={evolution.trainingMaxes} {firstMonday} {today} />
				{:else if shown !== 'Evolution'}
					<RangeChart detail={selected} range={shown} {today} />
				{/if}
			{/key}
			<div class="history">
				<h3>History</h3>
				<HistoryList rows={selected.history} label="{selected.name} history" dense />
			</div>
		</article>
	{/if}
</div>

<style>
	.progress {
		flex: 1;
		min-height: 0;
		padding: 0 clamp(24px, 10vw - 96px, 48px) 36px;
		display: grid;
		grid-template-columns: 360px minmax(0, 1fr);
		gap: 40px;
		font-variant-numeric: tabular-nums;
	}

	section {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.groups {
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	.group h2 {
		margin: 0 8px 6px;
		font-size: var(--type-secondary);
		font-weight: 400;
		letter-spacing: 0;
		color: var(--text-muted);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	article {
		border-left: 1px solid var(--border-glass);
		padding: 24px 0 0 40px;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.ranges {
		margin-top: var(--space-4);
	}

	.history {
		margin-top: 20px;
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}

	h3 {
		margin: 0 8px 6px;
		font-size: var(--type-caption);
		font-weight: 400;
		letter-spacing: 0;
		color: var(--text-muted);
	}
</style>
