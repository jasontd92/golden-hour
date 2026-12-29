<script lang="ts" generics="Choice extends string | number">
	let {
		choices,
		value = $bindable(),
		label,
		columns,
		size = 'regular',
		stretch = false,
		text = String,
		onselect
	}: {
		choices: readonly Choice[];
		value: Choice | undefined;
		label: string;
		columns?: number | undefined;
		size?: 'regular' | 'large';
		stretch?: boolean;
		text?: (choice: Choice) => string;
		onselect?: (choice: Choice) => void;
	} = $props();
</script>

<div class="segmented {size}" class:grid={columns !== undefined} class:stretch role="group" aria-label={label} style:--columns={columns}>
	{#each choices as choice (choice)}
		<button
			type="button"
			class:num={typeof choice === 'number'}
			aria-pressed={value === choice}
			onclick={() => (onselect ? onselect(choice) : (value = choice))}>{text(choice)}</button
		>
	{/each}
</div>

<style>
	.segmented {
		display: flex;
		gap: var(--space-1);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(44px, 56px));
		gap: var(--space-2);
	}

	.stretch {
		gap: var(--space-2);
	}

	.stretch button {
		flex: 1;
	}

	button {
		min-width: 44px;
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-md);
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: var(--type-secondary);
		white-space: nowrap;
		cursor: pointer;
	}

	.grid button {
		padding: 0;
		font-size: var(--type-body);
	}

	.large button {
		height: 56px;
		border-radius: var(--radius-lg);
		font-size: var(--type-title-3);
	}

	button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--bg-base);
	}
</style>
