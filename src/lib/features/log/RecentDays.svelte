<script lang="ts">
	import { resolve } from '$app/paths';
	import { addDays, monthDay, weekdayName, weekdayShort } from '#lib/domain/calendar.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { stateLabel, type DayState } from '#lib/domain/time-off.ts';
	import Mark, { type MarkKind } from '#lib/ui/Mark.svelte';
	import { loggedSessions } from './effects.svelte.ts';

	let { plan, today }: { plan: PlanSession[]; today: string } = $props();

	const markKinds: Partial<Record<DayState['kind'], MarkKind>> = { done: 'done', inProgress: 'partial', notLogged: 'open', off: 'off' };

	const days = $derived(
		Array.from({ length: 7 }, (_, i) => {
			const date = addDays(today, i - 7);
			const session = plan.find((s) => s.date === date);
			const state = loggedSessions.state(date, session, today);
			return { date, session, state, mark: markKinds[state.kind] };
		})
	);
	const open = $derived(days.some((d) => d.state.kind === 'notLogged'));
</script>

{#if loggedSessions.loaded && open}
	<ol class="recent" aria-label="Last 7 days">
		{#each days as day (day.date)}
			{@const label = [`${weekdayShort(day.date)} ${monthDay(day.date)}`, day.session?.title ?? 'Rest', stateLabel(day.state)?.toLowerCase()].filter(Boolean).join(', ')}
			<li>
				{#if day.session}
					<a href={resolve('/day/[date]', { date: day.date })} aria-label={label} class:open={day.state.kind === 'notLogged'}>
						<span class="letter" aria-hidden="true">{weekdayName(day.date)[0]}</span>
						<span class="slot" aria-hidden="true">{#if day.mark}<Mark kind={day.mark} reason={day.state.kind === 'off' ? day.state.timeOff.reason : undefined} />{/if}</span>
					</a>
				{:else}
					<span class="day" aria-label={label} role="img">
						<span class="letter" aria-hidden="true">{weekdayName(day.date)[0]}</span>
						<span class="slot" aria-hidden="true">{#if day.mark}<Mark kind={day.mark} reason={day.state.kind === 'off' ? day.state.timeOff.reason : undefined} />{/if}</span>
					</span>
				{/if}
			</li>
		{/each}
	</ol>
{/if}

<style>
	.recent {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: repeat(7, minmax(44px, 1fr));
	}

	a,
	.day {
		min-height: 52px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		border-radius: var(--radius-md);
		color: var(--text-muted);
		font-size: var(--type-caption);
		text-decoration: none;
		touch-action: manipulation;
		transition: transform var(--press-duration) var(--ease-out);
	}

	a:active {
		transform: scale(0.97);
	}

	.open {
		color: var(--text-primary);
	}

	.slot {
		height: 18px;
		display: flex;
		align-items: center;
	}

	@media (hover: hover) and (pointer: fine) {
		a:hover {
			background: var(--bg-glass);
		}
	}
</style>
