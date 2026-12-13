<script lang="ts" generics="Choice extends string | number">
	let {
		choices,
		value = $bindable(),
		label,
		planned,
		columns,
		size = 'regular',
		stretch = false,
		text = String,
		onselect
	}: {
		choices: readonly Choice[];
		value: Choice | undefined;
		label: string;
		planned?: Choice | undefined;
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
			class:planned={planned === choice}
			aria-pressed={value === choice}
			aria-label={planned === choice ? `${text(choice)}, planned` : undefined}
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
		position: relative;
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

	/* why: the plan's number is a mark on the scale, not a sentence */
	button.planned::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: var(--space-1);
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
