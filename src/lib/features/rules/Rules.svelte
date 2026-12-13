<script lang="ts">
	import { resolve } from '$app/paths';
	import { returnRules, type RulesPage } from '#lib/domain/rules.ts';
	import { timeOffLabels, type TimeOffReason } from '#lib/domain/time-off.ts';

	let { sections, reason }: RulesPage & { reason?: TimeOffReason | undefined } = $props();
	const shown = $derived(reason ? sections.filter((section) => returnRules[reason].includes(section.title)) : sections);
</script>

<header>
	<h1>{reason ? timeOffLabels[reason] : 'Missed days, sick, hurt or skied'}</h1>
</header>
<main>
	{#each shown as section, i (section.title)}
		<details open={i === 0}>
			<summary>{section.title}</summary>
			<div class="lines">
				{#each section.lines as line, n (n)}<p>{line}</p>{/each}
			</div>
		</details>
	{/each}
	{#if reason}<a class="all" href={resolve('/rules')}>All rules</a>{/if}
</main>

<style>
	header {
		padding: 24px 24px 20px;
	}

	h1 {
		font-size: var(--type-title-2);
		line-height: 1.1;
	}

	main {
		padding: 0 var(--space-4) var(--space-6);
		max-width: 680px;
	}

	details {
		border-top: 1px solid var(--border-glass);
	}

	summary {
		min-height: 56px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		list-style: none;
		font-size: var(--type-body);
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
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
