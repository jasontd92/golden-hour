<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		summary,
		children,
		look = 'quiet',
		name,
		open = false,
		flush = false,
		class: extra = ''
	}: {
		summary: Snippet;
		children: Snippet;
		look?: 'row' | 'quiet';
		name?: string | undefined;
		open?: boolean;
		flush?: boolean;
		class?: string;
	} = $props();
</script>

<details class={[extra, "disclosure", look, { flush }]} {name} {...open ? { open } : {}}>
	<summary>{@render summary()}<svg class="chevron" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg></summary>
	<div class="content">{@render children()}</div>
</details>

<style>
	summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.chevron {
		flex: none;
		color: var(--text-muted);
		transition: rotate 200ms var(--ease-out);
	}

	[open] > summary .chevron {
		rotate: 90deg;
	}

	[open] > .content {
		animation: reveal 200ms var(--ease-out);
	}

	@keyframes reveal {
		from {
			opacity: 0;
			translate: 0 calc(-1 * var(--space-1));
		}
	}

	.row {
		border-top: 1px solid var(--border-glass);
	}

	.row > summary {
		min-height: 56px;
		padding: 0 var(--space-2);
		font-size: var(--type-body);
		gap: var(--space-3);
	}

	.row > summary > .chevron {
		margin-left: auto;
	}

	.quiet > summary {
		width: fit-content;
		min-height: 44px;
		padding: 0 var(--space-2);
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	.flush > summary {
		padding-inline: 0;
	}

	@media (hover: hover) and (pointer: fine) {
		.row > summary:hover {
			background: var(--bg-glass);
		}
	}
</style>
