<script module lang="ts">
	export type SheetStep = 'reason' | 'length' | 'activity';
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { gearChoices, gearLabels, timeOffLabels, timeOffReasons, type TimeOffReason, type TimeOffRecord } from '#lib/domain/time-off.ts';
	import { deviceId } from './device.ts';
	import { dayRecords } from './effects.svelte.ts';
	import { newActivity, newTimeOff } from './entry.ts';
	import Button from '#lib/ui/Button.svelte';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Row from '#lib/ui/Row.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import { rpeScale } from './session-step.ts';

	let {
		date,
		today,
		title,
		step: opening,
		timeOff: existing,
		skipped,
		onclose
	}: {
		date: string;
		today: string;
		title: string;
		step: SheetStep;
		timeOff?: TimeOffRecord | undefined;
		skipped: boolean;
		onclose: () => void;
	} = $props();

	let step = $state(untrack(() => opening));
	let timeOff = $state.raw(untrack(() => existing));
	let name = $state('');
	let minutes = $state<number | undefined>();
	let rpe = $state<number | undefined>();
	let until = $state(false);

	const ready = $derived(name.trim().length > 0 && Number.isInteger(minutes) && (minutes ?? 0) > 0 && rpe !== undefined);
	const span = $derived(!timeOff ? undefined : timeOff.to === undefined ? 'open' : timeOff.to === timeOff.from && !until ? 'day' : 'until');

	async function pick(reason: TimeOffReason): Promise<void> {
		if (reason === 'other_activity' && date <= today) {
			step = 'activity';
			return;
		}
		timeOff = await dayRecords.addTimeOff(newTimeOff({ from: date, to: date, reason }, deviceId()));
		step = 'length';
	}

	async function change(next: { to?: string | undefined; gear?: TimeOffRecord['gear']; note?: string | undefined }): Promise<void> {
		if (!timeOff) return;
		await dayRecords.changeTimeOff(timeOff.id, next as Parameters<typeof dayRecords.changeTimeOff>[1]);
		timeOff = { ...timeOff, ...next } as TimeOffRecord;
	}

	const spans = ['day', 'until', 'open'] as const;
	const spanLabels: Record<(typeof spans)[number], string> = { day: 'One day', until: 'Until', open: 'Not sure yet' };

	function pickSpan(saved: TimeOffRecord, next: (typeof spans)[number]): void {
		until = next === 'until';
		void change({ to: next === 'open' ? undefined : next === 'day' ? saved.from : (saved.to ?? saved.from) });
	}

	async function undo(): Promise<void> {
		if (timeOff) await dayRecords.remove(timeOff.id);
		onclose();
	}

	async function saveActivity(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!ready || minutes === undefined || rpe === undefined) return;
		if (skipped) await dayRecords.addTimeOff(newTimeOff({ from: date, to: date, reason: 'other_activity' }, deviceId()));
		await dayRecords.addActivity(newActivity({ date, name: name.trim(), minutes, rpe }, deviceId()));
		onclose();
	}
</script>

<Sheet title={step === 'activity' ? 'What did you do?' : timeOff ? `${timeOffLabels[timeOff.reason]}, for how long?` : title} {onclose}>
		{#if step === 'reason'}
			<div class="rows">
				{#each timeOffReasons as reason (reason)}
					<Row onclick={() => pick(reason)}>{timeOffLabels[reason]}</Row>
				{/each}
			</div>
		{:else if step === 'length' && timeOff}
			{@const saved = timeOff}
			<Segmented choices={spans} value={span} label="How long" text={(choice) => spanLabels[choice]} stretch onselect={(choice) => pickSpan(saved, choice)} />
			{#if span === 'until'}
				<label class="field">
					<span>Last day off</span>
					<input
						type="date"
						min={saved.from}
						value={saved.to}
						onchange={(e) => e.currentTarget.value >= saved.from && change({ to: e.currentTarget.value })}
					/>
				</label>
			{/if}
			{#if saved.reason === 'travel'}
				<Segmented
					choices={gearChoices}
					value={saved.gear}
					label="What you’ll have"
					text={(gear) => gearLabels[gear]}
					stretch
					onselect={(gear) => change({ gear: saved.gear === gear ? undefined : gear })}
				/>
			{/if}
			<Disclosure>
				{#snippet summary()}{saved.note ? 'Note' : 'Add a note'}{/snippet}
				<textarea rows="3" maxlength="500" aria-label="Note" value={saved.note ?? ''} onchange={(e) => change({ note: e.currentTarget.value.trim() || undefined })}></textarea>
			</Disclosure>
			<div class="end">
				<Button variant="quiet" onclick={undo}>Undo</Button>
				<Button variant="primary" onclick={onclose}>Done</Button>
			</div>
		{:else}
			<form onsubmit={saveActivity}>
				<label class="field"><span>Activity</span><input type="text" maxlength="40" autocomplete="off" bind:value={name} /></label>
				<label class="field"><span>Minutes</span><input class="num" type="number" inputmode="numeric" min="1" max="1440" bind:value={minutes} /></label>
				<div class="field"><span>Effort</span></div>
				<Segmented choices={rpeScale} bind:value={rpe} label="Effort" columns={5} size="large" />
				<div class="end"><Button variant="primary" type="submit" disabled={!ready}>Save</Button></div>
			</form>
		{/if}
</Sheet>

<style>
	.rows,
	form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.rows {
		gap: 0;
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

	input,
	textarea {
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 1px solid var(--border-glass);
		border-radius: var(--radius-md);
		background: var(--bg-glass);
		color: var(--text-primary);
		font: inherit;
		font-size: var(--type-input);
	}

	input {
		width: 60%;
	}

	textarea {
		width: 100%;
		padding: var(--space-3);
		resize: none;
	}

	.end {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
	}
</style>
