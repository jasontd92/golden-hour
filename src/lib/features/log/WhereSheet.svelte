<script lang="ts">
	import { untrack } from 'svelte';
	import { addDays } from '#lib/domain/calendar.ts';
	import { maxAwayDays, placeName, places, type AwayRecord } from '#lib/domain/away.ts';
	import { placeSummary } from '#lib/domain/places.ts';
	import type { Location } from '#lib/domain/plan.ts';
	import Button from '#lib/ui/Button.svelte';
	import Row from '#lib/ui/Row.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import { deviceId } from './device.ts';
	import { dayRecords } from './effects.svelte.ts';
	import { newAway } from './entry.ts';

	let {
		date,
		title,
		away: existing,
		onclose
	}: {
		date: string;
		title: string;
		away?: AwayRecord | undefined;
		onclose: () => void;
	} = $props();

	let away = $state.raw(untrack(() => existing));
	let step = $state<'place' | 'length'>('place');
	// why: the day screen hands the sheet back the stay it just saved, so Undo follows what this sheet created, not the prop
	let created = $state(false);
	let until = $state(untrack(() => existing !== undefined && existing.to !== existing.from));

	const spans = ['day', 'until'] as const;
	const spanLabels: Record<(typeof spans)[number], string> = { day: 'One day', until: 'Until' };
	const span = $derived(away && (until || away.to !== away.from) ? 'until' : 'day');
	const lastDay = $derived(away ? addDays(away.from, maxAwayDays - 1) : undefined);

	async function pick(place: Location): Promise<void> {
		if (!away) {
			away = await dayRecords.addAway(newAway({ from: date, to: date, place }, deviceId()));
			created = true;
		}
		else if (away.place !== place) await change({ place });
		step = 'length';
	}

	async function change(next: { to?: string; place?: Location }): Promise<void> {
		if (!away) return;
		await dayRecords.changeAway(away.id, next);
		away = { ...away, ...next };
	}

	function pickSpan(next: (typeof spans)[number]): void {
		until = next === 'until';
		if (next === 'day' && away) void change({ to: away.from });
	}

	async function undo(): Promise<void> {
		if (away && created) await dayRecords.remove(away.id);
		onclose();
	}
</script>

<Sheet title={step === 'length' && away ? `${placeName(away.place)}, until when?` : title} {onclose}>
	{#if step === 'place' || !away}
		<div class="rows">
			{#each places as place (place)}
				<Row onclick={() => pick(place)} pressed={away?.place === place}>
					<span class="place"><span>{placeName(place)}</span><span class="summary">{placeSummary(place)}</span></span>
				</Row>
			{/each}
		</div>
	{:else}
		{@const saved = away}
		<Segmented choices={spans} value={span} label="How long" text={(choice) => spanLabels[choice]} stretch onselect={pickSpan} />
		{#if span === 'until'}
			<label class="field">
				<span>Last day there</span>
				<input
					type="date"
					min={saved.from}
					max={lastDay}
					value={saved.to}
					onchange={(e) => {
						const to = e.currentTarget.value;
						if (to >= saved.from && lastDay !== undefined && to <= lastDay) void change({ to });
					}}
				/>
			</label>
		{/if}
		<div class="end">
			{#if created}<Button variant="quiet" onclick={undo}>Undo</Button>{/if}
			<Button variant="primary" onclick={onclose}>Done</Button>
		</div>
	{/if}
</Sheet>

<style>
	.rows {
		display: flex;
		flex-direction: column;
	}

	.place {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding-block: var(--space-2);
		text-align: start;
	}

	.summary {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.field {
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	input {
		width: 60%;
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		background: var(--bg-glass);
		color: var(--text-primary);
		font: inherit;
		font-size: var(--type-input);
	}

	.end {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
