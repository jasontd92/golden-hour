<script lang="ts">
	import Rules from '#lib/features/rules/Rules.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Rules · Golden Hour</title>
</svelte:head>

<Rules sections={data.sections} />
