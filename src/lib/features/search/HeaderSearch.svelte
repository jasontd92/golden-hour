<script lang="ts">
	import { resolve } from '$app/paths';
	import { planEntries, type SearchEntry } from '#lib/domain/search.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { trainingHistory } from './effects.svelte.ts';
	import Search from './Search.svelte';

	let { plan, scope, phone = false }: { plan: PlanSession[]; scope: 'plan' | 'history'; phone?: boolean } = $props();
</script>

{#snippet words(entry: SearchEntry)}<span class="title">{entry.title}</span><span class="note">{entry.note}</span>{/snippet}

{#if scope === 'plan'}
	<Search label="Search this evolution" entries={planEntries(plan)}>
		{#snippet link(entry, turn)}
			{#if phone}
				<a href={resolve('/day/[date]', { date: entry.key })}>{@render words(entry)}</a>
			{:else}
				<a href={resolve(`/#${entry.key}~${turn}`)}>{@render words(entry)}</a>
			{/if}
		{/snippet}
	</Search>
{:else}
	<Search label="Search your history" entries={trainingHistory.searchable} failed={trainingHistory.failed} onopen={() => trainingHistory.load()}>
		{#snippet link(entry, turn)}
			<a href={resolve(`/progress#${entry.key}~${turn}`)}>{@render words(entry)}</a>
		{/snippet}
	</Search>
{/if}
