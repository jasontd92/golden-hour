<script lang="ts">
	import type { Signal } from '#lib/domain/coach-decide.ts';
	import Mark from '#lib/ui/Mark.svelte';
	import { signalLines } from './signal-lines.ts';

	let { signals }: { signals: readonly Signal[] } = $props();

	// why: one mark per kind of thing the record raised; the dates are on the update itself, one tap down (DESIGN.md §1.5)
	const marks = $derived.by(() => {
		const lines = signalLines(signals);
		const kind = (line: (typeof lines)[number]) => `${line.mark}:${line.reason ?? ''}`;
		return [...new Map(lines.map((line) => [kind(line), line])).values()].map((line) => ({ ...line, days: lines.filter((other) => kind(other) === kind(line)).map((other) => other.days).join(', ') }));
	});
</script>

{#if marks.length > 0}
	<span class="marks">
		{#each marks as line (`${line.mark}:${line.reason ?? ''}`)}
			<Mark kind={line.mark} reason={line.reason} pending={line.mark === 'away'} label="{line.label}: {line.days}" />
		{/each}
	</span>
{/if}

<style>
	.marks {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--text-muted);
	}
</style>
