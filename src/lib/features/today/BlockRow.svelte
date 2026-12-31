<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DayLog } from '#lib/domain/log.ts';
	import type { Block } from '#lib/domain/plan.ts';
	import Button from '#lib/ui/Button.svelte';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import { backOffAt } from '#lib/domain/block-progress.ts';
	import { blockLines, contingencies, loggedText } from './prescription-lines.ts';

	let {
		block,
		blockIndex,
		log,
		mark,
		group,
		canMark = false,
		markDone,
		undoMark,
		correct
	}: {
		block: Block;
		blockIndex: number;
		log?: DayLog;
		mark?: string | undefined;
		group: string;
		canMark?: boolean;
		markDone?: (blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
		correct?: Snippet<[blockIndex: number]> | undefined;
	} = $props();
	let marked = $state<string[]>();
	let markedOutside = $state(false);
	let correcting = $state(false);
	let busy = false;
	async function act(work: () => Promise<void>): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			await work();
		} finally {
			busy = false;
		}
	}
	const markIt = (outside: boolean) => act(async () => {
		if (!markDone) return;
		marked = await markDone(blockIndex);
		markedOutside = outside;
	});
	const undoIt = () => act(async () => {
		if (marked && undoMark) await undoMark(marked);
		marked = undefined;
	});
	// why: a partly logged block offers Mark done without being opened (DESIGN.md §1.1); Undo stays where the tap was
	const partial = $derived(mark !== undefined && mark !== 'done');
	const undoable = $derived(marked !== undefined && marked.length > 0 && undoMark !== undefined);
	const outside = $derived(undoable ? markedOutside : partial);
	// why: a hold logged before the app timed them has no number to correct
	const correctable = $derived(correct !== undefined && log?.sets.some((set) => set.blockIndex === blockIndex && (set.seconds !== undefined || block.prescriptions[set.prescriptionIndex]?.kind !== 'holdSets')) === true);
	const correctsOutside = $derived(undoable && markedOutside);
	const lines = $derived(blockLines(block));
	const ifs = $derived(contingencies(block));
	const backOffStart = $derived(lines.findIndex((line) => line.at !== undefined && backOffAt(block, line.at.prescriptionIndex)));
</script>

{#snippet markAction(here: boolean)}
	{#if undoable}
		<Button variant="quiet" flush onclick={undoIt}>Undo</Button>
	{:else if canMark && markDone}
		<Button variant="quiet" flush onclick={() => markIt(here)}>Mark done</Button>
	{/if}
{/snippet}

{#snippet actions(here: boolean)}
	{@const marks = outside === here && (undoable || (canMark && markDone !== undefined))}
	{@const corrects = correctable && correctsOutside === here}
	{#if marks || corrects}
		<div class="actions">
			{#if marks}{@render markAction(here)}{/if}
			{#if corrects}<Button variant="quiet" flush aria-expanded={correcting} onclick={() => (correcting = !correcting)}>{correcting ? 'Hide sets' : 'Correct sets'}</Button>{/if}
		</div>
		{#if corrects && correcting}{@render correct?.(blockIndex)}{/if}
	{/if}
{/snippet}

<div class="block-row">
<Disclosure look="row" class="block" name={group}>
	{#snippet summary()}
		<span class="name">{block.name}</span>
		{#if block.hard}<Mark kind="hard" />{/if}
		{#if mark === 'done'}
			<Mark kind="done" />
		{:else if mark}
			<span class="partial num" aria-label="{mark.replace('/', ' of ')} done">{mark}</span>
		{:else}
			<span class="minutes num">{block.minutes}</span>
		{/if}
	{/snippet}
	<div class="lines">
		{#each lines as line, i (i)}
			{#if i === backOffStart}<p class="group-label">Back-off</p>{/if}
			{@const logged = log ? loggedText(line, blockIndex, log) : undefined}
			{#if logged}
				<p class="{line.tone} with-log">
					<span>{line.text}</span>
					<span class="logged num">{logged}</span>
				</p>
			{:else}
				<p class={line.tone}>{line.text}</p>
			{/if}
		{/each}
		{#if block.detail?.length || ifs.length}
			<Disclosure class="more" flush>
				{#snippet summary()}More{/snippet}
				<div class="parts">
					{#each ifs as text, i (i)}<p class="quiet">{text}</p>{/each}
					{#each block.detail ?? [] as part, i (i)}<p class="quiet"><strong>{part.label}.</strong> {part.text}</p>{/each}
				</div>
			</Disclosure>
		{/if}
		{@render actions(false)}
	</div>
</Disclosure>
{#if outside}<div class="outside">{@render actions(true)}</div>{/if}
</div>

<style>
	.outside {
		padding: 0 var(--space-2);
	}

	.actions {
		display: flex;
		gap: var(--space-6);
	}

	.parts {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.parts p {
		font-size: var(--type-secondary);
	}

	.parts strong {
		font-weight: 500;
		color: var(--text-primary);
	}

	.name {
		flex: 1;
	}

	.minutes,
	.partial {
		color: var(--text-muted);
		font-size: var(--type-secondary);
	}

	.group-label {
		margin-top: var(--space-2);
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.lines {
		padding: 0 var(--space-2) var(--space-4);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	p {
		margin: 0;
		font-size: var(--type-body);
		line-height: 1.4;
	}

	.quiet {
		color: var(--text-muted);
	}

	.with-log {
		display: flex;
		gap: var(--space-3);
	}

	.with-log > :first-child {
		flex: 1;
	}

	.logged {
		font-size: var(--type-secondary);
		font-weight: 400;
		color: var(--text-muted);
		text-align: right;
	}

	.strong {
		font-weight: 600;
	}
</style>
