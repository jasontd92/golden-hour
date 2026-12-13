<script lang="ts">
	import type { Snippet } from 'svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';

	let { title, meta }: { title: string; meta?: Snippet | undefined } = $props();
</script>

<ScreenHeader {title} {meta} />
