<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import { tabHome, tabLabels, type Tab } from './navigation.ts';
	import type { View } from './viewport.svelte.ts';

	let { view, active, children }: { view: View; active: Tab; children?: Snippet } = $props();

	const tabs = $derived<Tab[]>(view === 'desk' ? ['plan', 'progress'] : ['today', 'plan', 'progress']);
</script>

<nav aria-label="Main" class={view}>
	{#each tabs as tab (tab)}
		{@const current = tab === active}
		<a href={resolve(tabHome(tab, view))} aria-current={current ? 'page' : undefined}>
			<span class="indicator"><svg class="icon" class:filled={current} aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-{tab}"></use></svg></span>
			<span>{tabLabels[tab]}</span>
		</a>
	{/each}
	{#if children}<div class="end">{@render children()}</div>{/if}
</nav>

<style>
	a {
		display: flex;
		align-items: center;
		color: var(--text-muted);
		text-decoration: none;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	a:active {
		transform: scale(0.97);
	}

	.indicator {
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-pill);
	}

	[aria-current='page'] {
		color: var(--text-primary);
		font-weight: 600;
	}

	.phone {
		position: fixed;
		inset: auto 0 0;
		max-width: var(--shell-width, none);
		margin-inline: auto;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		padding: var(--space-1) calc(var(--safe-right) + var(--space-2)) max(var(--safe-bottom), var(--space-2)) calc(var(--safe-left) + var(--space-2));
		background: color-mix(in srgb, var(--bg-base) 72%, transparent);
		backdrop-filter: blur(var(--blur)) saturate(180%);
		-webkit-backdrop-filter: blur(var(--blur)) saturate(180%);
	}

	.phone a {
		min-height: var(--tab-bar-height);
		flex-direction: column;
		justify-content: center;
		gap: 2px;
		font-size: var(--type-caption);
		line-height: 1.15;
	}

	.phone .indicator {
		width: 56px;
		height: 30px;
	}

	.phone [aria-current='page'] .indicator,
	.desk [aria-current='page'] {
		background: var(--bg-glass);
	}

	.desk {
		height: 56px;
		flex: none;
		padding: 0 clamp(24px, 10vw - 96px, 48px);
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--type-secondary);
	}

	.desk a {
		--icon-size: 20px;
		height: 44px;
		padding: 0 var(--space-4) 0 var(--space-3);
		gap: var(--space-2);
		border-radius: var(--radius-pill);
	}

	.desk a:first-child {
		margin-left: calc(-1 * var(--space-3));
	}

	.end {
		margin-left: auto;
	}

	@media (hover: hover) and (pointer: fine) {
		.desk a:hover {
			color: var(--text-primary);
		}
	}
</style>
