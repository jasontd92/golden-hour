<script lang="ts">
	import type { HistoryRow } from '#lib/domain/progress.ts';
	import Mark from '#lib/ui/Mark.svelte';

	let { rows, label, dense = false }: { rows: HistoryRow[]; label: string; dense?: boolean } = $props();

	const note = (row: HistoryRow) => [row.score === undefined ? 'No score' : '', row.conflict ?? ''].filter(Boolean).join(' · ');
</script>

<ol aria-label={label} class:dense>
	{#each rows as row, index (index)}
		<li>
			<span class="date">{row.date}</span>
			{#if row.score !== undefined}
				<span class="score num">{row.score}{#if row.unit}<span class="unit">&nbsp;{row.unit}</span>{/if}{#if row.reps !== undefined}{` × ${row.reps}`}{/if}</span>
			{/if}
			<span class="source">{row.source}{#if row.best}&nbsp;· Best{/if}</span>
			{#if note(row)}
				<span class="note">{#if row.conflict}<Mark kind="conflict" />{/if}{note(row)}</span>
			{/if}
		</li>
	{/each}
</ol>

<style>
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'date score'
			'source source'
			'note note';
		align-items: baseline;
		column-gap: var(--space-3);
		row-gap: 2px;
		padding: var(--space-3) var(--space-2);
		border-top: 1px solid var(--border-glass);
	}

	.date {
		grid-area: date;
		font-size: var(--type-body);
	}

	.score {
		grid-area: score;
		font-size: var(--type-body);
		font-weight: 500;
		white-space: nowrap;
	}

	.unit {
		font-family: var(--font-sans);
		font-size: var(--type-caption);
		font-weight: 400;
		color: var(--text-muted);
	}

	.source,
	.note {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.source {
		grid-area: source;
	}

	.note {
		grid-area: note;
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.dense li {
		grid-template-columns: 136px 120px minmax(0, 1fr);
		grid-template-areas:
			'date score source'
			'. . note';
		column-gap: var(--space-4);
		padding: var(--space-2);
	}

	.dense .date {
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.dense .score {
		font-size: var(--type-secondary);
		text-align: right;
	}
</style>
