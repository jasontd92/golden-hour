<script lang="ts">
	import type { ProgressDetail } from '#lib/domain/progress-detail.ts';
	import Recorded from './Recorded.svelte';

	let {
		detail,
		today,
		next,
		size = 'row'
	}: { detail: ProgressDetail; today: string; next?: number | undefined; size?: 'row' | 'stat' } = $props();

	const stats = $derived.by(() => {
		const list: { label: string; score: string; unit: string; on?: string | undefined; recency: boolean; quiet: boolean }[] = [];
		if (detail.best) list.push({ label: 'Best', score: detail.best, unit: detail.bestUnit, on: detail.bestOn, recency: true, quiet: false });
		if (detail.latest) list.push({ label: 'Latest', score: detail.latest, unit: detail.latestUnit, on: detail.latestOn, recency: true, quiet: false });
		if (detail.target) list.push({ label: 'Target', score: detail.target, unit: detail.targetUnit, recency: false, quiet: true });
		if (next !== undefined) list.push({ label: 'Next', score: `Wk ${next}`, unit: '', recency: false, quiet: true });
		return list;
	});
</script>

{#if stats.length > 0}
	<dl class={size}>
		{#each stats as stat (stat.label)}
			<div>
				<dt>{stat.label}</dt>
				<dd class:quiet={stat.quiet}>
					<Recorded score={stat.score} unit={stat.unit} on={stat.on} recency={stat.recency} {today} {size} align={size === 'stat' ? 'end' : 'start'} />
				</dd>
			</div>
		{/each}
	</dl>
{/if}

<style>
	dl {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-6);
	}

	.stat {
		gap: var(--space-8);
	}

	dl div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat div {
		align-items: flex-end;
	}

	dt {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	dd {
		margin: 0;
		color: var(--text-primary);
		font-size: var(--type-body);
	}

	dd.quiet {
		color: var(--text-muted);
	}
</style>
