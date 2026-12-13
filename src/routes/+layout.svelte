<script lang="ts">
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '#lib/ui/tokens.css';
	import { page } from '$app/state';
	import { keepSyncing } from '#lib/features/log/effects.svelte.ts';
	import { trackToday } from '#lib/ui/clock.svelte.ts';
	import { appUpdate, watchServiceWorker } from '#lib/ui/service-worker.svelte.ts';
	import BackLink from '#lib/ui/BackLink.svelte';
	import DeskNav from '#lib/ui/DeskNav.svelte';
	import { activeTab, isPushed, type Place } from '#lib/ui/navigation.ts';
	import TabBar from '#lib/ui/TabBar.svelte';
	import Viewport from '#lib/ui/Viewport.svelte';
	import { trackTrail, trail } from '#lib/ui/trail.svelte.ts';
	import { trackHydration, viewport, type View } from '#lib/ui/viewport.svelte.ts';
	import UpdatePrompt from '#lib/ui/UpdatePrompt.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	trackHydration();
	trackToday();
	watchServiceWorker();
	keepSyncing();
	trackTrail();

	const place = $derived<Place>({ routeId: page.route.id, params: page.params, hash: viewport.hydrated ? page.url.hash.slice(1) : '' });
	const scope = $derived(page.route.id?.startsWith('/progress') ? 'history' : 'plan');
	const searchRoutes: ReadonlySet<string | null> = new Set(['/', '/week', '/progress']);
	const phoneSearch = $derived(searchRoutes.has(page.route.id) && !isPushed(place, 'phone'));
	const searching = import('#lib/features/search/HeaderSearch.svelte');
	const midSession = $derived(page.url.pathname.startsWith('/log'));
</script>

{#snippet headerSearch(phone: boolean)}
	{#await searching then { default: HeaderSearch }}
		{#key scope}<HeaderSearch {scope} {phone} />{/key}
	{/await}
{/snippet}

{#snippet back(view: View)}
	{@const target = trail.back(place, view)}
	<BackLink href={target.href} label={target.label} inApp={target.inApp} />
{/snippet}

<div class="shell" class:mid-session={midSession}>
	{#if !midSession}
		<Viewport only="desk">
			<DeskNav active={activeTab(place, 'desk', trail.lastTab)}>{@render headerSearch(false)}</DeskNav>
			{#if isPushed(place, 'desk')}<div class="top">{@render back('desk')}</div>{/if}
		</Viewport>
		<Viewport only="phone">
			<div class="top">
				{#if isPushed(place, 'phone')}{@render back('phone')}{:else if phoneSearch}<div class="search">{@render headerSearch(true)}</div>{/if}
			</div>
		</Viewport>
	{/if}
	{@render children()}
	{#if !midSession}<Viewport only="phone"><TabBar active={activeTab(place, 'phone', trail.lastTab)} /></Viewport>{/if}
	{#if appUpdate.ready && !midSession}<UpdatePrompt />{/if}
</div>

<style>
	.shell {
		position: relative;
		--tab-bar-height: 52px;
		--shell-width: 100%;
		width: 100%;
		max-width: var(--shell-width);
		margin-inline: auto;
		min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
		padding-bottom: calc(var(--tab-bar-height) + 12px);
		display: flex;
		flex-direction: column;
	}

	.top {
		position: relative;
		z-index: 5;
		min-height: 44px;
		margin-top: var(--space-2);
		padding-inline: var(--space-6);
		display: flex;
		align-items: center;
	}

	.search {
		margin-left: auto;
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
