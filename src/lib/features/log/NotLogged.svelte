<script lang="ts">
	import { addDays, monthDay, weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import DayActions from './DayActions.svelte';
	import { loggedSessions } from './effects.svelte.ts';

	let { plan, today }: { plan: PlanSession[]; today: string } = $props();

	const open = $derived(
		plan.filter(
			(s) => s.date < today && s.date >= addDays(today, -7) && loggedSessions.state(s.date, s, today).kind === 'notLogged'
		)
	);
	const days = $derived(open.map((s) => weekdayShort(s.date)).join(', '));
</script>

{#if loggedSessions.loaded && open.length > 0}
	<details>
		<summary>{days} not logged</summary>
		{#each open as session (session.date)}
			<p>{weekdayShort(session.date)} {monthDay(session.date)} · {session.title}</p>
			<DayActions date={session.date} {session} {today} />
		{/each}
	</details>
{/if}

<style>
	details {
		padding: 12px 16px 0;
		font-size: 15px;
		color: var(--text-muted);
	}

	summary {
		padding: 0 8px;
		min-height: 44px;
		display: flex;
		align-items: center;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	p {
		margin: 0;
		padding: 8px 8px 0;
		color: var(--text-primary);
	}
</style>
