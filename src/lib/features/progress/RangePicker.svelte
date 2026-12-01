<script lang="ts" generics="Choice extends string">
	let { choices, chosen = $bindable() }: { choices: readonly Choice[]; chosen: Choice } = $props();
</script>

<div role="group" aria-label="Chart range">
	{#each choices as choice (choice)}
		<button type="button" aria-pressed={choice === chosen} onclick={() => (chosen = choice)}>{choice}</button>
	{/each}
</div>

<style>
	div {
		display: flex;
		gap: 4px;
	}

	button {
		min-height: 44px;
		padding: 0 10px;
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		font-size: 14px;
		color: var(--text-muted);
		white-space: nowrap;
		cursor: pointer;
	}

	button[aria-pressed='true'] {
		background: var(--bg-glass);
		color: var(--text-primary);
	}
</style>
