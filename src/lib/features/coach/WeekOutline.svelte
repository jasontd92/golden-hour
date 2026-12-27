<script lang="ts">
	import { resolve } from '$app/paths';
	import { testName } from '#lib/domain/battery.ts';
	import type { OutlinedWeek } from '#lib/domain/coach-outline.ts';
	import Row from '#lib/ui/Row.svelte';

	let { outline }: { outline: OutlinedWeek } = $props();

	const href = $derived(resolve('/coach/[id]', { id: outline.update }));
</script>

<section aria-label="Coach's outline, week {outline.week}">
	<p aria-hidden="true">Coach's outline</p>
	<div class="rows">
		{#if outline.intent}
			<Row tall leaves {href}><span class="intent">{outline.intent}</span></Row>
		{/if}
		{#each outline.tests as test (`${test.id}:${test.from}`)}
			<Row leaves={!outline.intent} href={outline.intent ? undefined : href}>
				<span class="test">{testName(test.id)}</span>
				{#snippet value()}<span class="move">{test.from !== outline.week ? `From week ${test.from}` : test.to === null ? 'Dropped' : `To week ${test.to}`}</span>{/snippet}
			</Row>
		{/each}
	</div>
</section>

<style>
	section {
		padding-top: var(--space-6);
	}

	p {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.rows {
		border-bottom: 1px solid var(--border-glass);
	}

	.intent {
		padding: var(--space-3) 0;
		font-size: var(--type-secondary);
	}

	.test {
		flex: 1;
	}

	.move {
		font-family: var(--font-sans);
		font-size: var(--type-secondary);
		font-weight: 400;
		color: var(--text-muted);
	}
</style>
