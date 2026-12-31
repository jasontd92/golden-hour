<script lang="ts">
	import type { DayLog } from '#lib/domain/log.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { correctableSets } from './correct.ts';
	import { dayRecords } from './effects.svelte.ts';

	let { session, blockIndex, log }: { session: PlanSession; blockIndex: number; log: DayLog } = $props();

	const sets = $derived(correctableSets(session, blockIndex, log.sets));
	const units = { reps: 'reps', seconds: 's', load: 'lb' } as const;
</script>

<div class="sets" data-testid="correct-sets">
	{#each sets as { id, title, fields } (id)}
		<div class="set" class:both={fields.length > 1} role="group" aria-label={title}>
			<span class="title">{title}</span>
			{#each fields as { field, value } (field)}
				{@const [less, more] = field === 'load' ? ['Lighter', 'Heavier'] : ['Less', 'More']}
				<span class="stepper">
					<button type="button" class="step" aria-label={less} onclick={() => dayRecords.correct(id, field, -1)}>−</button>
					<span class="value" aria-live="polite"><span class="num">{value}</span> <span class="unit">{field === 'reps' && value === 1 ? 'rep' : units[field]}</span></span>
					<button type="button" class="step" aria-label={more} onclick={() => dayRecords.correct(id, field, 1)}>+</button>
				</span>
			{/each}
		</div>
	{/each}
</div>

<style>
	.sets {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.set {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-2);
	}

	.both .title {
		flex-basis: 100%;
	}

	.stepper {
		display: flex;
		align-items: center;
	}

	.title {
		flex: 1;
		min-width: 0;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.value {
		min-width: 64px;
		text-align: center;
		font-size: var(--type-body);
	}

	.unit {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.step {
		flex: none;
		width: 48px;
		height: 48px;
		border: 0;
		border-radius: 50%;
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: var(--type-title-3);
	}

	.step:active {
		background: var(--border-glass);
	}
</style>
