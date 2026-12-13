<script lang="ts">
	import { resolve } from '$app/paths';
	import { hardAgain, returnRules, type RulesPage } from '#lib/domain/rules.ts';
	import { timeOffLabels, type TimeOffReason } from '#lib/domain/time-off.ts';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let { sections, reason }: RulesPage & { reason?: TimeOffReason | undefined } = $props();
	const shown = $derived(reason ? sections.filter((section) => returnRules[reason].includes(section.title)) : sections);
	const conditions = $derived(reason ? hardAgain({ sections }, reason) : []);
</script>

<ScreenHeader detail kicker={reason ? timeOffLabels[reason] : undefined} title="Rules" />
<main>
	{#if reason}
		<section aria-labelledby="hard-again">
			<h2 id="hard-again">When can I train hard again?</h2>
			<ol class="conditions">
				{#each conditions as condition (condition.text)}
					<li>
						{condition.text}
						{#if condition.steps.length}
							<ol class="steps">
								{#each condition.steps as step (step)}<li>{step}</li>{/each}
							</ol>
						{/if}
						{#each condition.then as after (after)}<p class="then">{after}</p>{/each}
					</li>
				{/each}
			</ol>
		</section>
	{/if}
	{#each shown as section, i (section.title)}
		<Disclosure look="row" open={!reason && i === 0}>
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

	/* why: the lead's dividers span the same width as the disclosure rows' borders below; text keeps the rows' inset */
	section {
		padding: 0 0 var(--space-6);
	}

	h2 {
		margin: 0 0 var(--space-3);
		padding-inline: var(--space-2);
		font-size: var(--type-title-3);
		font-weight: 650;
	}

	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.conditions > li {
		padding: var(--space-3) var(--space-2);
		border-top: 1px solid var(--border-glass);
		font-size: var(--type-body);
		line-height: 1.4;
	}

	.steps {
		margin-top: var(--space-2);
		display: grid;
		gap: var(--space-1);
	}

	.steps > li {
		padding-left: var(--space-3);
		border-left: 2px solid var(--border-glass);
		color: var(--text-muted);
	}

	.then {
		margin: var(--space-2) 0 0;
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
		gap: var(--space-3);
	}

	p {
		margin: 0;
		max-width: 62ch;
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-muted);
	}
</style>
