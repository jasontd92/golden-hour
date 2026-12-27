<script lang="ts">
	import { page } from '$app/state';
	import { focusDate, pickToday, requestedWeek } from '#lib/domain/schedule.ts';
	import { loggedSessions, trackLoggedSessions } from '#lib/features/log/effects.svelte.ts';
	import Week from '#lib/features/week/Week.svelte';
	import WeekOutline from '#lib/features/coach/WeekOutline.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	trackLoggedSessions();

	const highlighted = $derived(focusDate(pickToday(data.plan, clock.today)));
	// why: the page is prerendered, so the query is only readable once hydrated
	const week = $derived(viewport.hydrated ? requestedWeek(page.url.searchParams.get('w')) : undefined);
</script>

<svelte:head>
	<title>Plan · Golden Hour</title>
</svelte:head>

<!-- why: the prerendered page holds the build date's week; it stays hidden (inline, so it holds before any stylesheet loads), its space kept, until the real date and ?w are known (a URL-addressed view never renders a different view first) -->
<div style:display={viewport.hydrated ? 'contents' : 'block'} style:visibility={viewport.hydrated ? null : 'hidden'}>
	<Week plan={data.plan} {highlighted} today={clock.today} {week} stateOf={(date, session) => loggedSessions.state(date, session, clock.today)} whereOf={(date, session) => loggedSessions.where(date, session)}>
		{#snippet after(n)}
			{@const outline = data.outline.find((w) => w.week === n)}
			{#if outline}<WeekOutline {outline} />{/if}
		{/snippet}
	</Week>
</div>

