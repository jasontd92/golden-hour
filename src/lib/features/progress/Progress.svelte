<script lang="ts">
	import type { ProgressRow } from '#lib/domain/progress.ts';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import ProgressRows from './ProgressRows.svelte';

	let {
		benchmarks,
		lifts,
		benchmarkCount,
		liftCount
	}: { benchmarks: ProgressRow[]; lifts: ProgressRow[]; benchmarkCount: number; liftCount: number } = $props();
</script>

<ScreenHeader title="Progress" />
<main>
	<section aria-label="Benchmarks">
		<h2>Benchmarks</h2>
		<ProgressRows rows={benchmarks} kind="benchmarks" allCount={benchmarkCount} />
	</section>
	<section aria-label="Lifts · 1 rep max">
		<h2>Lifts · 1 rep max</h2>
		<ProgressRows rows={lifts} kind="lifts" allCount={liftCount} />
	</section>
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		gap: 28px;
		padding: 0 var(--space-4) var(--space-8);
	}

	section {
		display: flex;
		flex-direction: column;
	}

	h2 {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--type-secondary);
		font-weight: 400;
		letter-spacing: 0;
		color: var(--text-muted);
	}
</style>
