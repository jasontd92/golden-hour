<script lang="ts">
	import Icon from './Icon.svelte';

	let { href, label, inApp = false }: { href: string; label: string; inApp?: boolean } = $props();

	function onclick(event: MouseEvent): void {
		if (!inApp || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		history.back();
	}
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass an href already built with resolve() -->
<a class="back" {href} {onclick} aria-label="Back to {label}"><Icon name="back" /><span>{label}</span></a>

<style>
	.back {
		--icon-size: 22px;
		align-self: flex-start;
		min-width: 44px;
		min-height: 44px;
		margin-left: calc(-1 * var(--space-2));
		padding-right: var(--space-2);
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--text-primary);
		font-size: var(--type-body);
		text-decoration: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	.back:active {
		transform: scale(0.97);
	}

	span {
		max-width: 16ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
