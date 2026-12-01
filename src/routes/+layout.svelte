<script lang="ts">
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '#lib/ui/tokens.css';
	import { page } from '$app/state';
	import { keepSyncing } from '#lib/features/log/effects.svelte.ts';
	import { trackToday } from '#lib/ui/clock.svelte.ts';
	import { appUpdate, watchServiceWorker } from '#lib/ui/service-worker.svelte.ts';
	import DeskNav from '#lib/ui/DeskNav.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import Viewport from '#lib/ui/Viewport.svelte';
	import { trackHydration } from '#lib/ui/viewport.svelte.ts';
	import UpdatePrompt from '#lib/ui/UpdatePrompt.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	trackHydration();
	trackToday();
	watchServiceWorker();
	keepSyncing();

	const scope = $derived(page.route.id?.startsWith('/progress') ? 'history' : 'plan');
	const phoneSearch = $derived(page.route.id === '/week' || page.route.id === '/progress');
	const searching = import('#lib/features/search/HeaderSearch.svelte');
	const midSession = $derived(page.url.pathname.startsWith('/log'));
</script>

{#snippet headerSearch(phone: boolean)}
	{#await searching then { default: HeaderSearch }}
		{#key scope}<HeaderSearch plan={data.plan} {scope} {phone} />{/key}
	{/await}
{/snippet}

<div class="shell" class:mid-session={midSession}>
	{#if !midSession}<Viewport only="desk"><DeskNav>{@render headerSearch(false)}</DeskNav></Viewport>{/if}
	{#if phoneSearch}
		<Viewport only="phone"><div class="phone-search">{@render headerSearch(true)}</div></Viewport>
	{/if}
	{@render children()}
	{#if !midSession}<Viewport only="phone"><TabBar /></Viewport>{/if}
	{#if appUpdate.ready && !midSession}<UpdatePrompt />{/if}
</div>

<style>
	.shell {
		position: relative;
		--tab-bar-height: 48px;
		--shell-width: 100%;
		width: 100%;
		max-width: var(--shell-width);
		margin-inline: auto;
		min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
		padding-bottom: calc(var(--tab-bar-height) + 12px);
		display: flex;
		flex-direction: column;
	}

	.phone-search {
		position: absolute;
		z-index: 5;
		top: 12px;
		right: 12px;
	}

	.mid-session {
		padding-bottom: 0;
	}

	@media (min-width: 768px) {
		.shell {
			--shell-width: 430px;
		}
	}

	@media (min-width: 1024px) {
		.shell:has(:global([data-desk-page])) {
			--shell-width: none;
			height: 100dvh;
			min-height: 0;
			padding-bottom: 0;
		}

		.shell :global([data-view='phone']) {
			display: none;
		}
	}

	@media (width < 1024px) {
		.shell :global([data-view='desk']) {
			display: none;
		}
	}
</style>
