<script lang="ts">
	let { name, filled = false }: { name: 'today' | 'plan' | 'progress' | 'back' | 'search'; filled?: boolean } = $props();
</script>

<svg class:filled aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-{name}"></use></svg>

<style>
	svg {
		width: var(--icon-size, 24px);
		height: var(--icon-size, 24px);
		flex: none;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.filled {
		--icon-fill: currentColor;
		--icon-cut: var(--bg-base);
	}
</style>
