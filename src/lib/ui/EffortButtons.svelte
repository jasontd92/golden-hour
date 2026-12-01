<script lang="ts">
	let { value = $bindable(), min, max, label }: { value: number | undefined; min: number; max: number; label: string } = $props();

	const efforts = $derived(Array.from({ length: max - min + 1 }, (_, i) => min + i));
</script>

<div class="efforts" role="group" aria-label={label}>
	{#each efforts as effort (effort)}
		<button type="button" class="num" aria-pressed={value === effort} onclick={() => (value = effort)}>{effort}</button>
	{/each}
</div>

<style>
	.efforts {
		display: grid;
		grid-template-columns: repeat(5, minmax(44px, 56px));
		gap: 10px;
	}

	button {
		height: 56px;
		border: 0;
		border-radius: 16px;
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: 22px;
	}

	button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--bg-base);
	}
</style>
