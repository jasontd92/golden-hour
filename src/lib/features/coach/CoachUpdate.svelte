<script lang="ts">
	import { resolve } from '$app/paths';
	import { weekdayShort } from '#lib/domain/calendar.ts';
	import { testName } from '#lib/domain/battery.ts';
	import { blockWeekOf, updateTitle, type CoachUpdate, type Dose } from '#lib/domain/coach-updates.ts';
	import { isHardSession, planWeeks, type PlanSession } from '#lib/domain/plan.ts';
	import Button from '#lib/ui/Button.svelte';
	import Disclosure from '#lib/ui/Disclosure.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import Row from '#lib/ui/Row.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import { caption, changeCaption, outlineStatus, shortDate, signalLines } from './words.ts';

	let { update, blockStart, today }: { update: CoachUpdate; blockStart: string; today: string } = $props();

	// why: an outline can answer trips in several weeks, so each of its days needs its week beside it
	const lines = $derived(update.outline ? update.outline.causes.flatMap((c) => signalLines(c.signals).map((line) => ({ ...line, detail: `${line.label} · Week ${c.week}` }))) : signalLines(update.signals));
	const status = $derived(update.outline ? outlineStatus(update.outline) : caption(update, today));
	const minutes = (session: PlanSession) => session.blocks.reduce((t, b) => t + b.minutes, 0);
	const doseRows: { key: keyof Dose; name: string; unit: string }[] = [
		{ key: 'sessions', name: 'Sessions', unit: '' },
		{ key: 'hardSessions', name: 'Hard sessions', unit: '' },
		{ key: 'minutes', name: 'Minutes', unit: 'min' },
		{ key: 'steadyRunMinutes', name: 'Steady running', unit: 'min' },
		{ key: 'runMiles', name: 'Running in workouts', unit: 'mi' }
	];
	const weekHref = (week: number) => `${resolve('/week')}?w=${week}`;
</script>

<ScreenHeader kicker="{shortDate(update.today)} · Week {blockWeekOf(blockStart, update.today)} of {planWeeks}" title={updateTitle(update, blockStart)}>
	{#snippet meta()}
		{#if status}<span class:attention={update.retry === 'stopped'}>{status}</span>{/if}
	{/snippet}
</ScreenHeader>

<main>
	{#if lines.length > 0}
		<section aria-labelledby="from-record">
			<h2 id="from-record">From your record</h2>
			<div class="rows">
				{#each lines as line, i (i)}
					<Row>
						<span class="slot"><Mark kind={line.mark} reason={line.reason} pending={line.mark === 'away'} label={line.label} /></span>
						<span class="title">{line.days}</span>
						{#snippet value()}<span class="detail">{line.detail ?? line.label}</span>{/snippet}
					</Row>
				{/each}
			</div>
		</section>
	{/if}

	{#if update.outline}
		<section aria-labelledby="weeks-ahead">
			<h2 id="weeks-ahead">Weeks ahead</h2>
			<div class="rows">
				{#each update.outline.weeks as { week, intent } (week)}
					<Row tall href={weekHref(week)}>
						<span class="week">Week <span class="num">{week}</span></span>
						<span class="text intent">{intent}</span>
					</Row>
				{/each}
			</div>
		</section>
		{#if update.outline.tests.length > 0}
			<section aria-labelledby="tests-moved">
				<h2 id="tests-moved">Tests</h2>
				<div class="rows">
					{#each update.outline.tests as test (`${test.id}:${test.from}`)}
						<Row muted={test.to === null}>
							<span class="title">{testName(test.id)}</span>
							{#snippet value()}<span class="detail">{#if test.to === null}Dropped from week {test.from}{:else if test.to === test.from}Back to week {test.to}{:else}Week {test.from} → {test.to}{/if}</span>{/snippet}
						</Row>
					{/each}
				</div>
			</section>
		{/if}
	{/if}

	{#if update.testsLeftOut}
		<section aria-labelledby="tests-left-out">
			<h2 id="tests-left-out">Tests left out</h2>
			<div class="rows">
				{#each update.testsLeftOut as id, i (i)}
					<Row><span class="title">{testName(id)}</span></Row>
				{/each}
			</div>
		</section>
	{/if}

	{#if update.days.length > 0}
		<section aria-labelledby="changes">
			<h2 id="changes">Changes</h2>
			<div class="rows">
				{#each update.days as change (change.date)}
					{#if change.kind === 'dropped'}
						<Row tall muted>
							<span class="day">{weekdayShort(change.date)}</span>
							<span class="text"><span>Rest</span><span class="caption">{changeCaption(change)}</span></span>
						</Row>
					{:else}
						{@const session = change.session}
						<Disclosure look="row">
							{#snippet summary()}
								<span class="day">{weekdayShort(change.date)}</span>
								<span class="text"><span>{session.title}</span><span class="caption">{changeCaption(change)}</span></span>
								{#if isHardSession(session)}<Mark kind="hard" />{/if}
								<span class="num">{minutes(session)} min</span>
							{/snippet}
							<div class="why">
								<p>{session.why}</p>
								<ul>
									{#each session.blocks as block, b (b)}
										<li><span>{block.name}</span><span class="num">{block.minutes} min</span></li>
									{/each}
								</ul>
							</div>
						</Disclosure>
					{/if}
				{/each}
			</div>
		</section>
	{/if}

	{#if update.dose}
		{@const dose = update.dose}
		<section aria-labelledby="dose">
			<h2 id="dose">{update.action === 'rewrite-week' ? 'Week against the block plan' : 'Week, before and after'}</h2>
			<dl>
				{#each doseRows as row (row.key)}
					{@const after = dose.after[row.key]}
					{@const before = dose.before[row.key]}
					<div>
						<dt>{row.name}</dt>
						<dd class="num">
							{#if before !== after}<span class="was" aria-label="was {before}{row.unit ? ` ${row.unit}` : ''}">{before} →</span>{/if}
							{after}{row.unit ? ` ${row.unit}` : ''}
						</dd>
					</div>
				{/each}
			</dl>
		</section>
	{/if}

	{#if !update.outline}
		<div class="actions">
			<Button variant="secondary" href={weekHref(update.week)}>Open week {update.week}</Button>
		</div>
	{/if}

	<Disclosure>
		{#snippet summary()}More{/snippet}
		<dl class="more">
			<div><dt>Model</dt><dd>{update.model}</dd></div>
			<div><dt>Cost</dt><dd class="num">${update.costUsd.toFixed(2)}</dd></div>
			{#if update.attempts !== undefined}<div><dt>Tries</dt><dd class="num">{update.attempts}</dd></div>{/if}
		</dl>
	</Disclosure>
</main>

<style>
	main {
		padding: 0 var(--space-4) var(--space-8);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	section {
		display: flex;
		flex-direction: column;
	}

	h2 {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--type-secondary);
		font-weight: 400;
		color: var(--text-muted);
	}

	.rows {
		border-bottom: 1px solid var(--border-glass);
	}

	.slot {
		width: 18px;
		display: inline-flex;
		justify-content: center;
	}

	.title {
		flex: 1;
	}

	.detail {
		font-family: var(--font-sans);
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.day {
		flex: none;
		width: 44px;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-2) 0;
	}

	.week {
		flex: none;
		width: 64px;
		font-size: var(--type-secondary);
		color: var(--text-muted);
	}

	.intent {
		font-size: var(--type-secondary);
	}

	.caption {
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.num {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.why {
		padding: 0 var(--space-2) var(--space-4) calc(var(--space-2) + 44px + var(--space-3));
		font-size: var(--type-secondary);
	}

	.why p {
		margin: 0 0 var(--space-3);
	}

	.why ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		color: var(--text-muted);
	}

	.why li {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
	}

	dl {
		margin: 0;
		border-bottom: 1px solid var(--border-glass);
	}

	dl > div {
		min-height: 52px;
		padding: 0 var(--space-2);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		border-top: 1px solid var(--border-glass);
		font-size: var(--type-body);
	}

	dt {
		flex: 1;
		color: var(--text-muted);
	}

	dd {
		margin: 0;
	}

	.was {
		color: var(--text-muted);
	}

	.more {
		border-bottom: 0;
	}

	.more > div {
		font-size: var(--type-secondary);
	}

	.actions {
		display: flex;
	}

	.attention {
		color: var(--attention);
	}
</style>
