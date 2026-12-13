<script lang="ts">
	import { trendDirection } from '#lib/domain/progress.ts';

	let { values, better }: { values: readonly number[]; better: 'lower' | 'higher' } = $props();

	const width = 48;
	const height = 20;
	const pad = 3;

	const direction = $derived(trendDirection(values, better));
	const points = $derived.by(() => {
		const low = Math.min(...values);
		const high = Math.max(...values);
		const span = high - low;
		const last = Math.max(values.length - 1, 1);
		return values.map((value, i) => {
			const share = span === 0 ? 0.5 : (value - low) / span;
			const up = better === 'higher' ? share : 1 - share;
			return { x: pad + (i / last) * (width - 2 * pad), y: pad + (1 - up) * (height - 2 * pad) };
		});
	});
	const end = $derived(points.at(-1));
	const words = { better: 'Trending better', worse: 'Trending worse', level: 'Level' } as const;
	const label = $derived(direction ? `${words[direction]} over the last ${values.length} results` : '');
</script>

{#if direction && end}
	<svg class="trend" role="img" aria-label={label} {width} {height} viewBox="0 0 {width} {height}">
		<polyline points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} />
		<circle cx={end.x} cy={end.y} r="2.5" />
	</svg>
{:else}
	<span class="trend" aria-hidden="true"></span>
{/if}

<style>
	.trend {
		flex: none;
		display: block;
		width: 48px;
		height: 20px;
		overflow: visible;
	}

	polyline {
		fill: none;
		stroke: var(--text-muted);
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	circle {
		fill: var(--text-primary);
	}
</style>
