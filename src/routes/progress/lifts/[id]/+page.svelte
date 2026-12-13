<script lang="ts">
	import History from '#lib/features/progress/History.svelte';
	import { clock } from '#lib/ui/clock.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.detail.name} · Golden Hour</title>
</svelte:head>

<History detail={data.detail} evolution={data.evolution} today={clock.today} />
