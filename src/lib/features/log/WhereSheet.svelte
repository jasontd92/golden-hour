<script lang="ts">
	import { untrack } from 'svelte';
	import { addDays, monthDay, weekdayShort } from '#lib/domain/calendar.ts';
	import { maxAwayDays, placeName, places, type AwayRecord } from '#lib/domain/away.ts';
	import { placeSummary } from '#lib/domain/places.ts';
	import type { Location } from '#lib/domain/plan.ts';
	import Button from '#lib/ui/Button.svelte';
	import Disclosure from '#lib/ui/Disclosure.svelte';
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
	// why: a stay of several days opened from one of them can change just that day, which then wins over the stay on that date
	let scope = $state<'stay' | 'day'>('stay');
	const multiDay = $derived(existing !== undefined && existing.from !== existing.to);
	const scopes = ['stay', 'day'] as const;

	// why: DESIGN.md §2, the last day is tapped on a strip of days, not typed into a form; a longer stay opens a date field
	const stripDays = 14;
	const strip = $derived(away ? Array.from({ length: stripDays }, (_, i) => addDays(away!.from, i)) : []);
	const lastDay = $derived(away ? addDays(away.from, maxAwayDays - 1) : undefined);

	async function pick(place: Location): Promise<void> {
		if (!away || (multiDay && scope === 'day' && !created)) {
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

	async function undo(): Promise<void> {
		if (away && created) await dayRecords.remove(away.id);
		onclose();
	}
</script>

<Sheet title={step === 'length' && away ? `${placeName(away.place)}, until when?` : title} {onclose}>
	{#if step === 'place' || !away}
		{#if multiDay && existing}
			<Segmented choices={scopes} value={scope} label="What to change" text={(choice) => (choice === 'stay' ? 'Whole stay' : `Just ${weekdayShort(date)}`)} stretch onselect={(choice) => (scope = choice)} />
		{/if}
		<div class="rows">
			{#each places as place (place)}
				<Row onclick={() => pick(place)} pressed={scope === 'stay' && away?.place === place}>
					<span class="place"><span>{placeName(place)}</span><span class="summary">{placeSummary(place)}</span></span>
				</Row>
			{/each}
		</div>
	{:else}
		{@const saved = away}
		<div class="strip" role="group" aria-label="Last day there">
			{#each strip as day (day)}
				<button
					type="button"
					class="day pressable"
					class:within={day > saved.from && day < saved.to}
					class:last={day === saved.to}
					aria-pressed={day === saved.to}
					aria-label="{weekdayShort(day)} {monthDay(day)}"
					onclick={() => change({ to: day })}
				>
					<span class="weekday">{weekdayShort(day).slice(0, 2)}</span><span class="num">{Number(day.slice(8))}</span>
				</button>
			{/each}
		</div>
		<Disclosure>
			{#snippet summary()}Later than {monthDay(strip.at(-1) ?? saved.from)}{/snippet}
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
		</Disclosure>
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

	.strip {
		display: grid;
		grid-template-columns: repeat(7, minmax(44px, 1fr));
		gap: var(--space-1);
	}

	.day {
		min-height: 52px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		background: none;
		color: var(--text-primary);
		font: inherit;
	}

	.day .weekday {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.day .num {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: var(--type-body);
	}

	.day:first-child,
	.day.within {
		background: var(--bg-glass);
		border-color: var(--border-glass);
	}

	.day.last {
		background: var(--accent);
		color: var(--bg-base);
	}

	.day.last .weekday {
		color: inherit;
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
