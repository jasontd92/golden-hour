<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';
	import { tabHome, tabLabels, type Tab } from './navigation.ts';

	let { active }: { active: Tab } = $props();

	const tabs: Tab[] = ['today', 'plan', 'progress'];
</script>

<nav aria-label="Main">
	{#each tabs as tab (tab)}
		{@const current = tab === active}
		<a href={resolve(tabHome(tab, 'phone'))} aria-current={current ? 'page' : undefined}>
			<span class="indicator"><Icon name={tab} filled={current} /></span>
			<span>{tabLabels[tab]}</span>
		</a>
	{/each}
</nav>

<style>
	nav {
		position: fixed;
		inset: auto 0 0;
		max-width: var(--shell-width, none);
		margin-inline: auto;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		padding: var(--space-1) calc(var(--safe-right) + var(--space-2)) max(var(--safe-bottom), var(--space-2)) calc(var(--safe-left) + var(--space-2));
		border-top: 1px solid var(--border-glass);
		background: color-mix(in srgb, var(--bg-base) 72%, transparent);
		backdrop-filter: blur(var(--blur)) saturate(180%);
		-webkit-backdrop-filter: blur(var(--blur)) saturate(180%);
	}

	a {
		min-height: var(--tab-bar-height);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		color: var(--text-muted);
		font-size: var(--type-caption);
		line-height: 1.15;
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
		width: 56px;
		height: 30px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-pill);
	}

	[aria-current='page'] {
		color: var(--text-primary);
		font-weight: 600;
	}

	[aria-current='page'] .indicator {
		background: var(--bg-glass);
	}
</style>
