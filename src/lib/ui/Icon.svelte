<script lang="ts">
	let { name, filled = false, size = 24 }: { name: 'today' | 'plan' | 'progress' | 'back' | 'search'; filled?: boolean; size?: number } = $props();
</script>

<svg class:filled aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
	{#if name === 'today'}
		<circle class="body" cx="12" cy="12" r="4.5"></circle>
		<path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"></path>
	{:else if name === 'plan'}
		<rect class="body" x="3.5" y="5" width="17" height="15.5" rx="2.5"></rect>
		<path class="cut" d="M5 10h14"></path>
		<path d="M8 3v4M16 3v4"></path>
	{:else if name === 'progress'}
		<rect class="body" x="4" y="13" width="4" height="7.5" rx="1"></rect>
		<rect class="body" x="10" y="8.5" width="4" height="12" rx="1"></rect>
		<rect class="body" x="16" y="3.5" width="4" height="17" rx="1"></rect>
	{:else if name === 'back'}
		<path d="M15 5l-7 7 7 7" stroke-width="2.25"></path>
	{:else}
		<circle cx="10.5" cy="10.5" r="6"></circle>
		<path d="M15 15l5.5 5.5"></path>
	{/if}
</svg>

<style>
	svg {
		flex: none;
		display: block;
	}

	.filled .body {
		fill: currentColor;
	}

	.filled .cut {
		stroke: var(--bg-base);
	}
</style>
