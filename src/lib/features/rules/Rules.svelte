<script lang="ts">
	import { resolve } from '$app/paths';
	import { returnRules, type RulesPage } from '#lib/domain/rules.ts';
	import { timeOffLabels, type TimeOffReason } from '#lib/domain/time-off.ts';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let { sections, reason }: RulesPage & { reason?: TimeOffReason | undefined } = $props();
	const shown = $derived(reason ? sections.filter((section) => returnRules[reason].includes(section.title)) : sections);
</script>

<ScreenHeader detail title={reason ? timeOffLabels[reason] : 'Missed days, sick, hurt or skied'} />
<main>
	{#each shown as section, i (section.title)}
		<Disclosure look="row" open={i === 0}>
			{#snippet summary()}{section.title}{/snippet}
			<div class="lines">
				{#each section.lines as line, n (n)}<p>{line}</p>{/each}
			</div>
		</Disclosure>
	{/each}
	{#if reason}<a class="all" href={resolve('/rules')}>All rules</a>{/if}
</main>

<style>
	main {
		padding: 0 var(--space-4) var(--space-6);
		max-width: 680px;
	}

	.all {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-2);
		border-top: 1px solid var(--border-glass);
		color: var(--text-muted);
		font-size: var(--type-secondary);
		text-decoration: none;
	}

	.lines {
		padding: 0 var(--space-2) var(--space-4);
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	p {
		margin: 0;
		max-width: 62ch;
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-muted);
	}
</style>
