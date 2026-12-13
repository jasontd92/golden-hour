<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let { title, meta }: { title: string; meta?: Snippet | undefined } = $props();
</script>

<ScreenHeader back={{ href: resolve('/progress'), label: 'Progress' }} {title} {meta} />
