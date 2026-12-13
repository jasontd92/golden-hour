<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ProgressRow } from '#lib/domain/progress.ts';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';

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
				{#snippet marks()}{#if row.conflicted}<Mark kind="conflict" />{/if}{/snippet}
				{#snippet value()}{row.best}{/snippet}
			</Row>
		</li>
	{/each}
	{#if allCount !== undefined}
		<li>
			<Row muted href={kind === 'lifts' ? resolve('/progress/lifts') : resolve('/progress/benchmarks')}>
				<span>All <span class="visually-hidden">{kind}</span></span>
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
