<script lang="ts">
	import type { RulesPage } from '#lib/domain/rules.ts';

	let { sections }: RulesPage = $props();
</script>

<header>
	<h1>Missed days, sick, hurt or skied</h1>
</header>
<main>
	{#each sections as section, i (section.title)}
		<details open={i === 0}>
			<summary>{section.title}</summary>
			<div class="lines">
				{#each section.lines as line, n (n)}<p>{line}</p>{/each}
			</div>
		</details>
	{/each}
</main>

<style>
	header {
		padding: 24px 24px 20px;
	}

	h1 {
		font-size: 28px;
		line-height: 1.1;
	}

	main {
		padding: 0 16px 24px;
		max-width: 680px;
	}

	details {
		border-top: 1px solid var(--border-glass);
	}

	summary {
		min-height: 56px;
		padding: 0 8px;
		display: flex;
		align-items: center;
		list-style: none;
		font-size: 17px;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.lines {
		padding: 0 8px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	p {
		margin: 0;
		max-width: 62ch;
		font-size: 15px;
		line-height: 1.5;
		color: var(--text-muted);
	}
</style>
