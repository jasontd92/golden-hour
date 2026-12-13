<script lang="ts">
	import { page } from '$app/state';
	import { TimeOffReason } from '#lib/domain/time-off.ts';
	import Rules from '#lib/features/rules/Rules.svelte';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const reason = $derived(viewport.hydrated ? TimeOffReason.safeParse(page.url.searchParams.get('for')).data : undefined);
</script>

<svelte:head>
	<title>Coming back · Golden Hour</title>
</svelte:head>

<Rules sections={data.sections} {reason} />
