<script lang="ts">
	import type { Snippet } from 'svelte';
	import { search, type SearchEntry } from '#lib/domain/search.ts';

	let {
		label,
		entries,
		link,
		failed = false,
		onopen
	}: { label: string; entries: SearchEntry[]; link: Snippet<[entry: SearchEntry, turn: number]>; failed?: boolean; onopen?: () => void } = $props();

	let query = $state('');
	let open = $state(false);
	let root = $state<HTMLElement>();
	let input = $state<HTMLInputElement>();
	let picks = $state(0);

	const found = $derived(search(entries, query));
	const links = () => [...(root?.querySelectorAll('a') ?? [])];

	function begin(): void {
		open = true;
		onopen?.();
	}

	function close(): void {
		open = false;
		query = '';
	}

	function picked(): void {
		picks += 1;
		close();
		input?.blur();
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.stopPropagation();
			close();
			input?.blur();
			return;
		}
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if (step !== 0) {
			event.preventDefault();
			const all = links();
			const at = all.findIndex((link) => link === document.activeElement) + step;
			if (at < 0) input?.focus();
			else all[Math.min(at, all.length - 1)]?.focus();
		} else if (event.key === 'Enter' && document.activeElement === input) links()[0]?.click();
	}

	function onfocusout(event: FocusEvent): void {
		if (!(event.relatedTarget instanceof Node && root?.contains(event.relatedTarget))) close();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="search" role="search" bind:this={root} {onkeydown} {onfocusout}>
	<svg class="icon glass" aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-search"></use></svg>
	<input
		type="search"
		aria-label={label}
		placeholder="Search"
		autocomplete="off"
		enterkeyhint="search"
		bind:this={input}
		bind:value={query}
		onfocus={begin}
	/>
	{#if open && query.trim()}
		<!-- why: WebKit does not focus a tapped link, so the field's blur closed the list before the tap's click landed; keeping focus in the field lets the click through -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<ul aria-label="Search results" onmousedown={(event) => event.preventDefault()}>
			{#each found as entry (entry.key)}
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<li onclick={picked}>
					{@render link(entry, picks + 1)}
				</li>
			{:else}
				<li class="none">{failed ? 'Search could not load' : 'No match'}</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.search {
		position: relative;
	}

	.glass {
		--icon-size: 18px;
		position: absolute;
		top: 0;
		bottom: 0;
		left: var(--space-2);
		margin: auto 0;
		color: var(--text-muted);
		pointer-events: none;
	}

	input {
		width: 132px;
		height: 44px;
		padding: 0 var(--space-3) 0 var(--space-8);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		background: var(--bg-glass);
		color: var(--text-primary);
		font: inherit;
		font-size: var(--type-input);
		appearance: none;
		transition: width 200ms var(--ease-out);
	}

	input::placeholder {
		color: var(--text-muted);
	}

	input:focus {
		width: min(260px, 100vw - 32px);
		border-color: var(--text-muted);
		outline: none;
	}

	input::-webkit-search-cancel-button {
		display: none;
	}

	ul {
		position: absolute;
		z-index: 10;
		top: 48px;
		right: 0;
		width: min(340px, calc(100vw - 32px));
		max-height: 60vh;
		overflow: auto;
		margin: 0;
		padding: var(--space-1);
		list-style: none;
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-lg);
		background: var(--bg-base);
	}

	li :global(a),
	.none {
		min-height: 44px;
		padding: 0 var(--space-3);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		border-radius: var(--radius-lg);
		font-size: var(--type-secondary);
		color: var(--text-primary);
		text-decoration: none;
	}

	li :global(.title) {
		flex: 1;
	}

	li :global(.note),
	.none {
		font-size: var(--type-caption);
		color: var(--text-muted);
		white-space: nowrap;
	}

	li :global(a:focus-visible) {
		background: var(--bg-glass);
	}

	@media (hover: hover) and (pointer: fine) {
		li :global(a:hover) {
			background: var(--bg-glass);
		}
	}
</style>
