<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { ago, type LastScore } from '#lib/domain/last-score.ts';
	import type { DayLog, RunLog } from '#lib/domain/log.ts';
	import { coachNames, sessionMinutes, type PlanSession } from '#lib/domain/plan.ts';
	import { blockProgress, unloggedRecordable } from '#lib/domain/block-progress.ts';
	import { stateLabel, type DayState, type TimeOffReason } from '#lib/domain/time-off.ts';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Mark, { type MarkKind } from '#lib/ui/Mark.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import { durationText, paceText, runName } from '#lib/domain/run-text.ts';
	import BlockRow from './BlockRow.svelte';

	let {
		session,
		dayLabel,
		nested = false,
		state,
		log,
		last = [],
		today,
		under,
		end,
		dock,
		markDone,
		undoMark,
		correct
	}: {
		session: PlanSession;
		dayLabel: string;
		nested?: boolean;
		state?: DayState | undefined;
		log?: DayLog;
		last?: LastScore[];
		today?: string;
		under?: Snippet;
		end?: Snippet;
		dock?: Snippet;
		markDone?: (blockIndex: number) => Promise<string[]>;
		undoMark?: (ids: string[]) => Promise<void>;
		correct?: Snippet<[blockIndex: number]> | undefined;
	} = $props();

	const progress = $derived(log ? blockProgress(session, log) : undefined);
	const started = $derived(log !== undefined && (log.session !== undefined || log.sets.length > 0));
	const shown = $derived.by((): { mark: MarkKind; label: string; reason?: TimeOffReason } | undefined => {
		const label = state && stateLabel(state);
		switch (state?.kind) {
			case 'off':
				return { mark: 'off', label: label ?? '', reason: state.timeOff.reason };
			case 'done':
				return { mark: 'done', label: label ?? '' };
			case 'inProgress':
				return { mark: 'partial', label: label ?? '' };
			case 'notLogged':
				return { mark: 'open', label: label ?? '' };
			case 'planned':
			case 'rest':
			case undefined:
				return undefined;
		}
	});
	const hard = $derived(session.blocks.some((b) => b.hard));
	const separator = ' · ';
	function markOf(i: number): string | undefined {
		const p = progress?.[i];
		if (!p || !started) return undefined;
		if (p.done === p.total) return 'done';
		return p.done > 0 ? `${p.done}/${p.total}` : undefined;
	}

	const markable = $derived(log !== undefined && today !== undefined && session.date <= today);
	const canMark = (i: number) => markable && log !== undefined && (progress?.[i]?.done ?? 0) < (progress?.[i]?.total ?? 0) && unloggedRecordable(session.blocks[i]!, i, log) > 0;

	const uid = $props.id();
</script>

<!-- why: a logged run has no block line to show its result on, so its distance, time and pace sit in the meta line beside the RPE (§7 Screen header) -->
{#snippet ran(run: RunLog | undefined)}
	{#if run}
		{@const pace = paceText(run)}
		{@const label = runName(session)}
		{separator}{#if label}{label}&nbsp;{/if}{#if run.distanceMi !== undefined}<span class="num">{run.distanceMi}</span>&nbsp;mi{/if}{#if run.distanceMi !== undefined && run.seconds !== undefined}{separator}{/if}{#if run.seconds !== undefined}<span class="num">{durationText(run.seconds)}</span>{/if}{#if pace}{separator}<span class="num">{pace}</span>&nbsp;min/mi{/if}
	{/if}
{/snippet}

<div class="screen" class:nested>
	<ScreenHeader kicker={dayLabel} title={session.title} {nested}>
		{#snippet meta()}
			<p><span class="num">{sessionMinutes(session)}</span> min{#if session.rpe !== undefined && !log?.session && state?.kind !== 'off'}{separator}Planned RPE <span class="num">{session.rpe}</span>{/if}{#if shown}{separator}<span class="state-mark" aria-hidden="true"><Mark kind={shown.mark} reason={shown.reason} /></span>{shown.label}{/if}{#if log?.session}{separator}RPE <span class="num">{log.session.rpe}</span>{#if session.rpe !== undefined}{separator}planned <span class="num">{session.rpe}</span>{/if}{@render ran(log.session.run)}{/if}</p>
			{#each last as score (score.workout)}
				{@const text = `${(session.tests?.length ?? 0) > 1 ? `${score.name} ` : 'Last '}${score.score} · ${today ? ago(score.date, today) : score.date}`}
				{#if score.linked}<a class="last" href={resolve('/progress/benchmarks/[id]', { id: score.workout })}>{text}</a>{:else}<p>{text}</p>{/if}
			{/each}
		{/snippet}
	</ScreenHeader>
	{#if under}<div class="under">{@render under()}</div>{/if}
	<svelte:element this={nested ? 'div' : 'main'} class="blocks">
		{#each session.blocks as block, i (i)}
			<BlockRow {block} blockIndex={i} {log} mark={markOf(i)} group="{uid}-blocks" canMark={canMark(i)} {markDone} {undoMark} {correct} />
		{/each}
		<div class="rule"></div>
		<Disclosure class="why">
			{#snippet summary()}<span class="closed">Why this session</span><span class="opened">Hide why</span>{/snippet}
			<p class="why-text">{session.why}</p>
			{#each session.check?.split('\n') ?? [] as line, i (i)}<p class="why-text">{line}</p>{/each}
			{#if session.signedBy.length > 0}<p class="signed">Signed, {session.signedBy.map((coach) => coachNames[coach]).join(', ')}</p>{/if}
		</Disclosure>
		{#if hard && !nested}<p class="key"><span aria-hidden="true"><Mark kind="hard" /></span>Hard effort</p>{/if}
		<!-- why: what arrives after hydration sits below the session, so it never moves the blocks the athlete is reading (DESIGN.md §1.8) -->
		{#if end}{@render end()}{/if}
	</svelte:element>
	{#if dock}<div class="dock">{@render dock()}</div>{/if}
</div>

<style>
	.screen {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.nested .blocks {
		padding: 0;
	}

	.blocks {
		flex: 1;
		padding: 0 var(--space-4);
		display: flex;
		flex-direction: column;
	}

	.rule {
		margin-bottom: var(--space-3);
		border-top: 1px solid var(--border-glass);
	}

	p,
	.last {
		margin: 0;
		color: var(--text-muted);
		text-decoration: none;
	}

	:global(.why[open]) .closed,
	:global(.why:not([open])) .opened {
		display: none;
	}

	.why-text {
		margin: 0;
		padding: 0 var(--space-2);
		max-width: 34ch;
		font-size: var(--type-secondary);
		line-height: 1.5;
		color: var(--text-muted);
	}

	.signed {
		margin: var(--space-3) 0 0;
		padding: 0 var(--space-2);
		font-size: var(--type-secondary);
		font-style: italic;
		color: var(--text-primary);
	}

	.state-mark {
		margin-right: var(--space-1);
		display: inline-flex;
		vertical-align: -2px;
	}

	.under {
		padding: 0 var(--space-4) var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.nested .under {
		padding-inline: 0;
	}

	.key {
		margin-top: auto;
		padding: var(--space-6) var(--space-2) 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--type-caption);
	}

	.dock {
		position: sticky;
		bottom: calc(var(--tab-bar-height, 0px) + 4px + max(var(--safe-bottom, 0px), 8px));
		padding: var(--space-3) var(--space-4) 0;
		display: flex;
		flex-direction: column;
		background: linear-gradient(to bottom, transparent, var(--bg-base) var(--space-3));
	}
</style>
