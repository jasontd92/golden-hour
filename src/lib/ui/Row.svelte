<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href,
		onclick,
		pressed,
		current,
		tall = false,
		muted = false,
		children,
		marks,
		value
	}: {
		href?: string | undefined;
		onclick?: (() => void) | undefined;
		pressed?: boolean | undefined;
		current?: 'date' | 'page' | undefined;
		tall?: boolean;
		muted?: boolean;
		children: Snippet;
		marks?: Snippet | undefined;
		value?: Snippet | undefined;
	} = $props();
</script>

{#snippet body()}
	<span class="leading">{@render children()}</span>
	{#if marks}{@render marks()}{/if}
	{#if value}<span class="value">{@render value()}</span>{/if}
	{#if href !== undefined}
		<svg class="chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg>
	{/if}
{/snippet}

{#if href !== undefined}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass an href already built with resolve() -->
	<a class="row tappable" class:tall class:muted {href} aria-current={current}>{@render body()}</a>
{:else if onclick}
	<button type="button" class="row tappable" class:tall class:muted class:selected={pressed} aria-pressed={pressed} {onclick}>{@render body()}</button>
{:else}
	<div class="row" class:tall class:muted aria-current={current}>{@render body()}</div>
{/if}

<style>
	.row {
		position: relative;
		isolation: isolate;
		width: 100%;
		min-height: 52px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		border: 0;
		border-top: 1px solid var(--border-glass);
		background: transparent;
		color: var(--text-primary);
		font: inherit;
		font-size: var(--type-body);
		text-align: left;
		text-decoration: none;
	}

	.tall {
		min-height: 64px;
	}

	.muted {
		color: var(--text-muted);
	}

	.tappable {
		cursor: pointer;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	.tappable:active {
		transform: scale(0.98);
	}

	.selected {
		background: var(--bg-glass);
	}

	.leading {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.value {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: var(--type-body);
		font-weight: 500;
	}

	.chevron {
		flex: none;
		color: var(--text-muted);
	}

	:global([data-view='desk']) .chevron {
		display: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.tappable:hover {
			background: var(--bg-glass);
		}
	}
</style>
