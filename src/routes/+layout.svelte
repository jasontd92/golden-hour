<script lang="ts">
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import geistMono from '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url';
	import geist from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
	import '#lib/ui/tokens.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { keepSyncing, logSync } from '#lib/features/log/effects.svelte.ts';
	import Mark from '#lib/ui/Mark.svelte';
	import { trackToday } from '#lib/ui/clock.svelte.ts';
	import { appUpdate, watchServiceWorker } from '#lib/ui/service-worker.svelte.ts';
	import { activeTab, isPushed, tabRoots, type Place } from '#lib/ui/navigation.ts';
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

	const place = $derived<Place>({ routeId: page.route.id, hash: viewport.hydrated ? page.url.hash.slice(1) : '' });
	const scope = $derived(page.route.id?.startsWith('/progress') ? 'history' : 'plan');
	const phoneSearch = $derived(tabRoots.includes(page.route.id) && !isPushed(place, 'phone'));
	const searching = import('#lib/features/search/HeaderSearch.svelte');
	const midSession = $derived(page.url.pathname.startsWith('/log'));
	const syncLabels = { synced: 'Synced', offline: 'Offline', pending: 'Waiting to sync', failed: 'Not synced' } as const;

	function goBack(event: MouseEvent, inApp: boolean): void {
		if (!inApp) return;
		event.preventDefault();
		history.back();
	}
</script>

<svelte:head>
	<!-- why: the fonts load before first paint, so text usually paints in Geist from the first frame; a swap had moved the header's Rules and Sync up to 6 px (§1.8) -->
	<link rel="preload" href={geist} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={geistMono} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

{#snippet headerSearch(phone: boolean)}
	{#await searching then { default: HeaderSearch }}
		{#key scope}<HeaderSearch {scope} {phone} />{/key}
	{/await}
{/snippet}

{#snippet places(plan: boolean)}
	{#if plan}<a class="quiet pressable slot" href={resolve('/coach')}>Coach</a><a class="quiet pressable slot" href={resolve('/rules')}>Rules</a>{/if}
	{@const glyph = logSync.state !== 'synced' && page.route.id !== '/sync'}
	{#if plan}
		<!-- why: the glyph and the word share one grid cell, so the slot keeps its width and Rules beside it never shifts when sync state changes (§1.8) -->
		<a class="quiet pressable slot sync-slot" href={resolve('/sync')}
			><span class:gone={glyph} aria-hidden={glyph}>Sync</span><span class:gone={!glyph} aria-hidden={!glyph}>{#if logSync.state !== 'synced'}<Mark kind="sync" label={syncLabels[logSync.state]} failed={logSync.state === 'failed'} />{/if}</span></a
		>
	{:else if glyph}<a class="quiet pressable" href={resolve('/sync')}><Mark kind="sync" label={syncLabels[logSync.state]} failed={logSync.state === 'failed'} /></a>{/if}
{/snippet}

{#snippet back(view: View)}
	{@const target = trail.back(place, view)}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- trail.back builds its href with resolve() or from the visited URL -->
	<a class="back pressable" href={target.href} onclick={(event) => goBack(event, target.inApp)} aria-label="Back to {target.label}"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-back"></use></svg><span>{target.label}</span></a>
{/snippet}

<div class="shell" class:mid-session={midSession}>
	{#if !midSession}
		<Viewport only="desk">
			<TabBar view="desk" active={activeTab(place, 'desk', trail.lastTab)}>{@render places(true)}{@render headerSearch(false)}</TabBar>
			{#if isPushed(place, 'desk')}<div class="top">{@render back('desk')}</div>{/if}
		</Viewport>
		<Viewport only="phone">
			<div class="top">
				{#if isPushed(place, 'phone')}{@render back('phone')}{/if}
				<div class="end">{@render places(page.route.id === '/week')}{#if phoneSearch}<span class="search-slot">{@render headerSearch(true)}</span>{/if}</div>
			</div>
		</Viewport>
	{/if}
	<div class="content">{@render children()}</div>
	{#if !midSession}<Viewport only="phone"><TabBar view="phone" active={activeTab(place, 'phone', trail.lastTab)} /></Viewport>{/if}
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

	.end {
		margin-left: auto;
		display: flex;
		align-items: center;
	}

	.quiet {
		min-width: 44px;
		min-height: 44px;
		padding: 0 var(--space-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: var(--text-muted);
		font-size: var(--type-secondary);
		text-decoration: none;
	}

	/* why: the search field loads after the page; its slot is reserved so Rules and Sync beside it never shift (§1.8) */
	.search-slot {
		min-width: 132px;
		display: inline-flex;
		justify-content: flex-end;
	}

	/* why: Coach, Rules and Sync keep a fixed width, so none moves when the font loads or the sync state changes (§1.8); below about 360 px the three share what the gutters and the search slot leave, so the header still fits at 320 px */
	.slot {
		width: min(calc(var(--space-12) + var(--space-3)), calc((100vw - 2 * var(--space-6) - 132px) / 3));
		padding: 0;
	}

	.sync-slot {
		display: inline-grid;
	}

	.sync-slot > span {
		grid-area: 1 / 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.sync-slot > .gone {
		visibility: hidden;
	}

	/* why: on desktop the nav and search span the window on every page; only page content takes the centred column (DESIGN.md §1.8, §3) */
	.top,
	.content {
		width: 100%;
		max-width: var(--content-width, none);
		margin-inline: auto;
	}

	.content {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	.back {
		--icon-size: 22px;
		min-width: 44px;
		min-height: 44px;
		margin-left: calc(-1 * var(--space-2));
		padding-right: var(--space-2);
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--text-primary);
		font-size: var(--type-body);
		text-decoration: none;
	}

	.back span {
		max-width: 16ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
		.shell {
			--shell-width: none;
			--content-width: 430px;
		}

		.shell:has(:global([data-desk-page])) {
			--content-width: none;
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
