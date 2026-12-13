<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import { tabHome, tabLabels, type Tab } from './navigation.ts';

	let { active, children }: { active: Tab; children?: Snippet } = $props();

	const tabs: Tab[] = ['plan', 'progress'];
</script>

<nav aria-label="Main">
	{#each tabs as tab (tab)}
		{@const current = tab === active}
		<a href={resolve(tabHome(tab, 'desk'))} aria-current={current ? 'page' : undefined}><Icon name={tab} filled={current} />{tabLabels[tab]}</a>
	{/each}
	{#if children}<div class="end">{@render children()}</div>{/if}
</nav>

<style>
	nav {
		height: 56px;
		flex: none;
		padding: 0 clamp(24px, 10vw - 96px, 48px);
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--type-secondary);
	}

	.end {
		margin-left: auto;
	}

	a {
		--icon-size: 20px;
		height: 44px;
		padding: 0 var(--space-4) 0 var(--space-3);
		display: flex;
		align-items: center;
		gap: var(--space-2);
		border-radius: var(--radius-pill);
		color: var(--text-muted);
		text-decoration: none;
		transition: color 100ms ease;
	}

	a:first-child {
		margin-left: calc(-1 * var(--space-3));
	}

	[aria-current='page'] {
		background: var(--bg-glass);
		color: var(--text-primary);
		font-weight: 600;
	}

	@media (hover: hover) and (pointer: fine) {
		a:hover {
			color: var(--text-primary);
		}
	}
</style>
