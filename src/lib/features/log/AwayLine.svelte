<script lang="ts">
	import type { AwayRecord } from '#lib/domain/away.ts';
	import { placeName, type Whereabouts } from '#lib/domain/where.ts';
	import type { PlanSession } from '#lib/domain/plan.ts';
	import { timeOffSpan } from '#lib/domain/time-off.ts';
	import Button from '#lib/ui/Button.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import { deviceId } from './device.ts';
	import { dayRecords } from './effects.svelte.ts';
	import { newAway } from './entry.ts';

	let {
		session,
		away,
		where,
		removed,
		onchange,
		onremoved
	}: {
		session?: PlanSession | undefined;
		away?: AwayRecord | undefined;
		where?: Whereabouts | undefined;
		removed?: AwayRecord | undefined;
		onchange: () => void;
		onremoved: (record: AwayRecord | undefined) => void;
	} = $props();

	const spanOf = (record: AwayRecord) => timeOffSpan(record);

	async function remove(record: AwayRecord): Promise<void> {
		await dayRecords.remove(record.id);
		onremoved(record);
	}

	async function undo(record: AwayRecord): Promise<void> {
		await dayRecords.addAway(newAway({ from: record.from, to: record.to, place: record.place }, deviceId()));
		onremoved(undefined);
	}
</script>

<!-- why: loaded on demand, apart from the day's actions, so the first screen carries none of it (scripts/budgets.ts) -->
{#if away}
	{@const record = away}
	<p class="place">{#if record.place !== 'home'}<Mark kind="away" pending={where?.pending} label={where?.pending ? 'Away, plan not yet updated' : undefined} />{/if}<span>{placeName(record.place)} · {spanOf(record)}</span></p>
	{#if where?.pending && session}<p><span>Still planned for {placeName(session.location)} until the coach rewrites it.</span></p>{/if}
	<p>
		<Button variant="quiet" onclick={onchange}>Change</Button>
		<Button variant="quiet" aria-label="Remove {placeName(record.place)}, {spanOf(record)}" onclick={() => remove(record)}>Remove</Button>
	</p>
{:else if removed}
	{@const record = removed}
	<p><span>{placeName(record.place)} removed</span><Button variant="quiet" onclick={() => undo(record)}>Undo</Button></p>
{:else if where && where.place !== 'home'}
	<!-- why: the coach already planned this day away; the day says where, as the week above it does (DESIGN.md §1.5) -->
	<p class="place"><Mark kind="away" /><span>{placeName(where.place)}</span></p>
	<p><Button variant="quiet" onclick={onchange}>Change</Button></p>
{/if}

<style>
	p {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
	}

	p > span {
		padding-inline: var(--space-2);
	}

	.place {
		color: var(--text-primary);
	}
</style>
