<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ProgressRow } from '#lib/domain/progress.ts';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import Recorded from './Recorded.svelte';
	import Trend from './Trend.svelte';

	let {
		rows,
		kind,
		label,
		allCount
	}: { rows: ProgressRow[]; kind: 'benchmarks' | 'lifts'; label?: string; allCount?: number } = $props();
</script>

<ul aria-label={label}>
	{#each rows as row (row.id)}
		<li>
			<Row href={kind === 'lifts' ? resolve('/progress/lifts/[id]', { id: row.id }) : resolve('/progress/benchmarks/[id]', { id: row.id })}>
				{row.name}
				{#snippet marks()}{#if row.conflicted}<Mark kind="conflict" />{/if}<Trend values={row.trend} better={row.better} />{/snippet}
				{#snippet value()}<Recorded score={row.best} unit={row.unit} on={row.setOn} recency today={clock.today} />{/snippet}
			</Row>
		</li>
	{/each}
	{#if allCount !== undefined}
		<li>
			<Row href={kind === 'lifts' ? resolve('/progress/lifts') : resolve('/progress/benchmarks')}>
				All {kind}
				{#snippet value()}{allCount}{/snippet}
			</Row>
		</li>
	{/if}
</ul>

<style>
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
