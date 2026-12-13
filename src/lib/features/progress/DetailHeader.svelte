<script lang="ts">
	import { resolve } from '$app/paths';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let { title }: { title: string } = $props();
</script>

<ScreenHeader back={{ href: resolve('/progress'), label: 'Progress' }} {title} />
