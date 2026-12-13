<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Variant = 'primary' | 'secondary' | 'quiet';
	type Shared = { variant?: Variant; flush?: boolean; children: Snippet };

	let {
		variant = 'secondary',
		flush = false,
		children,
		...rest
	}: Shared & ((HTMLButtonAttributes & { href?: undefined }) | (HTMLAnchorAttributes & { href: string })) = $props();
</script>

{#if rest.href !== undefined}
	<a class="button pressable {variant}" class:flush {...rest as HTMLAnchorAttributes}>{@render children()}</a>
{:else}
	<button type="button" class="button pressable {variant}" class:flush {...rest as HTMLButtonAttributes}>{@render children()}</button>
{/if}

<style>
	.button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		font: inherit;
		text-decoration: none;
		cursor: pointer;
		transition:
			transform var(--press-duration) var(--ease-out),
			color 100ms ease;
	}

	.primary {
		min-height: 56px;
		padding: 0 var(--space-6);
		border-radius: var(--radius-lg);
		background: var(--accent);
		color: var(--bg-base);
		font-size: var(--type-body);
		font-weight: 600;
	}

	.primary:disabled {
		background: var(--bg-glass);
		color: var(--text-muted);
		cursor: default;
	}

	.secondary {
		min-height: 48px;
		padding: 0 var(--space-6);
		border-radius: var(--radius-lg);
		background: var(--bg-glass);
		color: var(--text-primary);
		font-size: var(--type-body);
		font-weight: 600;
	}

	.quiet {
		min-width: 44px;
		min-height: 44px;
		padding: 0 var(--space-2);
		background: none;
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	.quiet:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.flush {
		padding-inline: 0;
	}

	.button:disabled:active {
		transform: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.quiet:hover:not(:disabled) {
			color: var(--text-primary);
		}
	}
</style>
