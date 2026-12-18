<script lang="ts">
	import { mondayOf } from '#lib/domain/calendar.ts';
	import { updateTitle } from '#lib/domain/coach-updates.ts';
	import CoachUpdate from '#lib/features/coach/CoachUpdate.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import { markCoachSeen } from '#lib/features/coach/effects.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const blockStart = $derived(mondayOf(data.firstDate));

	markCoachSeen(() => data.update.at);
</script>

<svelte:head>
	<title>{updateTitle(data.update, blockStart)} · Golden Hour</title>
</svelte:head>

<CoachUpdate update={data.update} {blockStart} today={clock.today} />
