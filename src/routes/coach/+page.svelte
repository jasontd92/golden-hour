<script lang="ts">
	import CoachFeed from '#lib/features/coach/CoachFeed.svelte';
	import { markCoachSeen } from '#lib/features/coach/effects.svelte.ts';
	import { mondayOf } from '#lib/domain/calendar.ts';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	markCoachSeen(() => data.updates[0]?.at);
</script>

<svelte:head>
	<title>Coach · Golden Hour</title>
</svelte:head>

<!-- why: the next write and the week depend on the real date, which the prerendered page does not know; it stays hidden, its space kept, until hydrated (DESIGN.md §1.3) -->
<div style:display={viewport.hydrated ? 'contents' : 'block'} style:visibility={viewport.hydrated ? null : 'hidden'}>
	<CoachFeed updates={data.updates} coachWeeks={data.coachWeeks} blockStart={mondayOf(data.firstDate)} today={clock.today} />
</div>
