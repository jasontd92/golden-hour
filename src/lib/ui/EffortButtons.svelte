<script lang="ts">
	let {
		value = $bindable(),
		min,
		max,
		label,
		planned,
		compact = false
	}: { value: number | undefined; min: number; max: number; label: string; planned?: number | undefined; compact?: boolean } = $props();

	const efforts = $derived(Array.from({ length: max - min + 1 }, (_, i) => min + i));
</script>

<div class="efforts" class:compact role="group" aria-label={label}>
	{#each efforts as effort (effort)}
		<button
			type="button"
			class="num"
			class:planned={planned === effort}
			aria-pressed={value === effort}
			aria-label={planned === effort ? `${effort}, planned` : undefined}
			onclick={() => (value = effort)}>{effort}</button
		>
	{/each}
</div>

<style>
	.efforts {
		display: grid;
		grid-template-columns: repeat(5, minmax(44px, 56px));
		gap: 10px;
	}

	.efforts.compact {
		grid-template-columns: repeat(10, minmax(28px, 1fr));
		gap: var(--space-1);
		width: 100%;
		max-width: 400px;
	}

	button {
		position: relative;
		height: 56px;
		border: 0;
		border-radius: var(--radius-lg);
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: var(--type-title-3);
	}

	.compact button {
		height: 44px;
		border-radius: var(--radius-md);
		font-size: var(--type-body);
	}

	/* why: the plan's number is a mark on the scale, not a sentence */
	button.planned::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 6px;
		width: 5px;
		height: 5px;
		margin-left: -2.5px;
		border-radius: 50%;
		background: var(--accent);
	}

	button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--bg-base);
	}

	button[aria-pressed='true'].planned::after {
		background: var(--bg-base);
	}
</style>
