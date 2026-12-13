<script lang="ts">
	import { chartY } from '#lib/domain/evolution-chart.ts';
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import { rangeChart, type ChartRange } from '#lib/domain/range-chart.ts';
	import { formatScore } from '#lib/domain/score.ts';

	let { detail, range, today }: { detail: ProgressDetail; range: ChartRange; today: string } = $props();

	const height = 168;
	let width = $state(320);

	const chart = $derived(rangeChart(detail.better, detail.observations, today, range));
	const show = (value: number) => formatScore(Math.round(value), detail.scoreType);
	const y = (value: number) => (chart ? chartY(chart, value, height) : 0);
	const line = $derived.by(() => {
		if (!chart) return '';
		const points = [...(chart.carried ? [chart.carried] : []), ...chart.points];
		const last = points.at(-1);
		const drawn = chart.points.length === 0 && last ? [last, { ...last, share: 1 }] : points;
		return drawn.map((p, i) => `${i ? 'L' : 'M'}${(p.share * width).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
	});
	const count = $derived(chart?.points.length ?? 0);
</script>

{#if chart}
	<figure aria-label="{detail.name}, {range}: {count} {count === 1 ? 'result' : 'results'}">
		<figcaption>{count === 0 ? 'None in this range' : 'Up is better'}</figcaption>
		<div class="plot" bind:clientWidth={width}>
			{#each chart.ticks as tick (tick)}
				<div class="grid" style:top="{y(tick)}px"></div>
				<div class="y num" style:top="{y(tick)}px">{show(tick)}</div>
			{/each}
			<svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
				<path class:carried={count === 0} d={line} />
				{#each chart.points as point, i (i)}
					<circle cx={point.share * width} cy={y(point.value)} r="4"><title>{point.date}: {show(point.value)}</title></circle>
				{/each}
			</svg>
			{#each chart.dates as date (date.share)}
				<span class="x" class:end={date.share === 1} class:middle={date.share === 0.5} style:left="{date.share * 100}%">{date.label}</span>
			{/each}
		</div>
	</figure>
{/if}

<style>
	figure {
		flex: none;
		position: relative;
		margin: var(--space-4) 0 0;
		height: 236px;
	}

	figcaption {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.plot {
		position: absolute;
		left: 48px;
		right: 8px;
		top: 34px;
		height: 168px;
	}

	.grid {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 1px solid var(--border-glass);
	}

	.y {
		position: absolute;
		left: -48px;
		width: 40px;
		transform: translateY(-50%);
		text-align: right;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	svg {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	path {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	path.carried {
		stroke: var(--text-muted);
		stroke-dasharray: 4 5;
	}

	circle {
		fill: var(--accent);
		stroke: var(--bg-base);
		stroke-width: 2;
		paint-order: stroke;
	}

	.x {
		position: absolute;
		top: 178px;
		font-size: var(--type-caption);
		color: var(--text-muted);
		white-space: nowrap;
	}

	.middle {
		transform: translateX(-50%);
	}

	.end {
		transform: translateX(-100%);
	}
</style>
