<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		kicker,
		title,
		meta,
		back,
		trailing,
		nested = false,
		detail = false,
		inset = true
	}: {
		kicker?: string | Snippet | undefined;
		title: string | Snippet;
		meta?: Snippet | undefined;
		back?: { href: string; label: string } | undefined;
		trailing?: Snippet | undefined;
		nested?: boolean;
		detail?: boolean;
		inset?: boolean;
	} = $props();
</script>

{#snippet text(value: string | Snippet)}{#if typeof value === 'string'}{value}{:else}{@render value()}{/if}{/snippet}

<header class:nested class:detail class:inset>
	<div class="titles">
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass an href already built with resolve() -->
		{#if back}<a class="back" href={back.href}>{back.label}</a>{/if}
		{#if kicker}<p class="kicker">{@render text(kicker)}</p>{/if}
		<svelte:element this={nested ? 'h2' : 'h1'} class="title">{@render text(title)}</svelte:element>
		{#if meta}<div class="meta">{@render meta()}</div>{/if}
	</div>
	{#if trailing}<div class="trailing">{@render trailing()}</div>{/if}
</header>

<style>
	header {
		padding: var(--space-6) 0;
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-6);
	}

	.inset {
		padding-inline: var(--space-6);
	}

	.nested {
		padding: 0 0 var(--space-6);
	}

	.titles {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.back {
		align-self: flex-start;
		min-height: 44px;
		margin-bottom: var(--space-2);
		display: flex;
		align-items: center;
		color: var(--text-muted);
		font-size: var(--type-secondary);
		text-decoration: none;
	}

	.kicker,
	.meta {
		margin: 0;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.meta {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.title {
		font-size: var(--type-title-1);
		line-height: 1.08;
	}

	.nested .title,
	.detail .title {
		font-size: var(--type-title-2);
		line-height: 1.1;
	}

	.trailing {
		flex: none;
	}
</style>
