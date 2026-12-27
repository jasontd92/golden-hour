<script lang="ts">
	import type { Snippet } from 'svelte';
	import { addDays, dateRange, monthDay, weekdayName, weekdayShort } from '#lib/domain/calendar.ts';
	import { planWeeks, type PlanSession } from '#lib/domain/plan.ts';
	import { columnNames, planGrid, type GridDay } from '#lib/domain/plan-grid.ts';
	import { placeName, type Whereabouts } from '#lib/domain/where.ts';
	import { stateLabel, type DayState, type TimeOffReason } from '#lib/domain/time-off.ts';
	import { focusDate, pickToday } from '#lib/domain/schedule.ts';
	import Button from '#lib/ui/Button.svelte';
	import Mark, { todayOutline, type MarkKind } from '#lib/ui/Mark.svelte';
	import ScreenHeader from '#lib/ui/ScreenHeader.svelte';
	import { viewport } from '#lib/ui/viewport.svelte.ts';
	import { keepTogether, splitFirstWord } from './cell-text.ts';
	import WeekSummary from './WeekSummary.svelte';

	let {
		plan,
		picked,
		today,
		stateOf,
		whereOf,
		session,
		actions,
		afterWeek
	}: {
		plan: PlanSession[];
		picked?: string | undefined;
		today: string;
		stateOf: (date: string, session: PlanSession | undefined) => DayState;
		whereOf?: (date: string, session: PlanSession | undefined) => Whereabouts | undefined;
		actions: Snippet<[date: string, session: PlanSession | undefined]>;
		afterWeek?: Snippet<[week: number]>;
		session: Snippet<[session: PlanSession, dayLabel: string, status: string | undefined]>;
	} = $props();

	type Selection = { kind: 'day'; date: string } | { kind: 'week'; week: number };

	const grid = $derived(planGrid(plan));
	const home = $derived(focusDate(pickToday(plan, today)));
	const homeWeek = $derived(plan.find((s) => s.date >= home)?.week ?? plan[0]?.week ?? 1);
	const span = $derived(grid.length > 0 ? dateRange(grid[0]?.monday ?? '', addDays(grid.at(-1)?.monday ?? '', 6)) : '');

	const pickedDay = (): Selection | undefined => (picked && plan.some((s) => s.date === picked) ? { kind: 'day', date: picked } : undefined);
	let chosen = $state<Selection | null | undefined>(pickedDay());
	const selection = $derived(chosen === undefined ? { kind: 'day' as const, date: home } : chosen);
	let focus = $state<{ row: number; col: number } | undefined>();
	const cells: (HTMLButtonElement | undefined)[][] = [];

	const homeCell = $derived.by(() => {
		const row = grid.findIndex((w) => w.days.some((d) => d.date === home));
		const col = row < 0 ? 1 : (grid[row]?.days.findIndex((d) => d.date === home) ?? 0) + 1;
		return { row: Math.max(row, 0), col };
	});
	const tabStop = $derived(focus ?? homeCell);

	const isSelectedDay = (day: GridDay) => selection?.kind === 'day' && selection.date === day.date;

	const markKinds: Partial<Record<DayState['kind'], MarkKind>> = { done: 'done', inProgress: 'partial', notLogged: 'open', off: 'off' };
	type CellMark = { kind: MarkKind; reason: TimeOffReason | undefined; word: string; pending?: boolean };

	const states = $derived(new Map(grid.flatMap((w) => w.days).map((day) => [day.date, stateOf(day.date, day.session)])));
	const wheres = $derived(new Map(grid.flatMap((w) => w.days).map((day) => [day.date, whereOf?.(day.date, day.session)])));
	const awayAt = (date: string) => {
		const where = wheres.get(date);
		return where && where.place !== 'home' ? where : undefined;
	};

	function markOf(date: string): CellMark | undefined {
		const state = states.get(date);
		const kind = state && markKinds[state.kind];
		if (!state || !kind) return undefined;
		return { kind, reason: state.kind === 'off' ? state.timeOff.reason : undefined, word: stateLabel(state) ?? '' };
	}

	// why: DESIGN.md §4, the key names only the marks the grid draws right now, in the grid's order
	const markId = (mark: CellMark) => `${mark.kind}:${mark.reason ?? ''}${mark.pending ? ':pending' : ''}`;
	const key = $derived.by(() => {
		const hard: CellMark[] = grid.some((w) => w.days.some((d) => d.hard)) ? [{ kind: 'hard', reason: undefined, word: 'Hard' }] : [];
		const drawnAway = [...wheres.keys()].flatMap((date) => (markOf(date) ? [] : (awayAt(date) ?? [])));
		const away: CellMark[] = [
			...(drawnAway.some((w) => !w.pending) ? [{ kind: 'away' as const, reason: undefined, word: 'Away' }] : []),
			...(drawnAway.some((w) => w.pending) ? [{ kind: 'away' as const, reason: undefined, word: 'Not yet planned', pending: true }] : [])
		];
		const drawn = [...states.keys()].flatMap((date) => markOf(date) ?? []);
		const order: MarkKind[] = ['done', 'partial', 'open', 'off'];
		const unique = drawn.filter((mark, i) => drawn.findIndex((m) => markId(m) === markId(mark)) === i);
		return [...hard, ...away, ...unique.toSorted((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))];
	});

	function status(date: string): string | undefined {
		const state = states.get(date) ?? stateOf(date, plan.find((s) => s.date === date));
		return stateLabel(state);
	}

	function dayAria(day: GridDay): string {
		const parts = [`${weekdayShort(day.date)} ${monthDay(day.date)}`, day.session?.title ?? day.holiday ?? 'Rest'];
		if (day.hard) parts.push('hard');
		const away = awayAt(day.date);
		if (away) parts.push(`away at ${placeName(away.place)}${away.pending ? ', plan not yet updated' : ''}`);
		if (day.date === today) parts.push('today');
		const state = status(day.date);
		if (state) parts.push(state.toLowerCase());
		return parts.join(', ');
	}

	function select(row: number, col: number): void {
		const week = grid[row];
		if (!week) return;
		focus = { row, col };
		const day = week.days[col - 1];
		chosen = col === 0 || !day ? { kind: 'week', week: week.week } : { kind: 'day', date: day.date };
	}

	const moves: Record<string, [number, number]> = {
		ArrowUp: [-1, 0],
		ArrowDown: [1, 0],
		ArrowLeft: [0, -1],
		ArrowRight: [0, 1]
	};

	function onGridKey(event: KeyboardEvent): void {
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		const row = Math.min(Math.max(tabStop.row + move[0], 0), grid.length - 1);
		const col = Math.min(Math.max(tabStop.col + move[1], 0), 6);
		select(row, col);
		cells[row]?.[col]?.focus();
	}

	function onWindowKey(event: KeyboardEvent): void {
		if (event.key === 'Escape' && selection) chosen = null;
	}

	const selectedDay = $derived.by(() => {
		if (selection?.kind !== 'day') return undefined;
		const date = selection.date;
		return { date, session: plan.find((s) => s.date === date), holiday: grid.flatMap((w) => w.days).find((d) => d.date === date)?.holiday };
	});
</script>

<svelte:window onkeydown={onWindowKey} />

<div class="plan" class:closed={!selection}>
	<section aria-label="Plan calendar">
		<ScreenHeader inset={false} kicker="Evolution 5 · {span}">
			{#snippet title()}Week {homeWeek} <span class="of">of {planWeeks}</span>{/snippet}
		</ScreenHeader>
		<div class="key" aria-hidden="true">
			{#each key as mark (markId(mark))}
				<span><Mark kind={mark.kind} reason={mark.reason} pending={mark.pending} />{mark.word}</span>
			{/each}
		</div>
		<div role="grid" aria-label="Weeks and days" tabindex="-1" onkeydown={onGridKey}>
			<div role="row" class="row columns">
				<span role="columnheader"><span class="visually-hidden">Phase</span></span>
				<span role="columnheader"><span class="visually-hidden">Week</span></span>
				{#each columnNames as name, d (d)}
					<span role="columnheader" class="column" title={name}>
						<span class="muted">{weekdayShort(grid[0]?.days[d]?.date ?? '')}</span>
						<span class="trunc">{name}</span>
					</span>
				{/each}
			</div>
			{#each grid as week, row (week.week)}
				<div role="row" class="row" class:phase-start={week.firstOfPhase && row > 0}>
					<span role="rowheader" class="phase">{week.firstOfPhase ? week.phase : ''}</span>
					<span role="gridcell">
						<button
							type="button"
							class="cell week"
							class:home={week.week === homeWeek}
							class:selected={selection?.kind === 'week' && selection.week === week.week}
							aria-label="Week {week.week}, {week.phase}, starts {monthDay(week.monday)}"
							aria-pressed={selection?.kind === 'week' && selection.week === week.week}
							tabindex={tabStop.row === row && tabStop.col === 0 ? 0 : -1}
							bind:this={() => cells[row]?.[0], (el) => ((cells[row] ??= [])[0] = el)}
							onclick={() => select(row, 0)}
						>
							<span class="num n">{week.week}</span><span class="muted">{monthDay(week.monday)}</span>
						</button>
					</span>
					{#each week.days as day, d (day.date)}
						{@const col = d + 1}
						{@const mark = markOf(day.date)}
						<!-- why: a dense cell has room for two marks beside its label; once a day is done or off, its state is what the grid needs, and the pane still names the place -->
						{@const away = mark ? undefined : awayAt(day.date)}
						{@const text = keepTogether(day.label ?? day.short ?? '')}
						{@const [first, rest] = splitFirstWord(text)}
						{@const muted = !day.test || mark?.kind === 'off'}
						<span role="gridcell">
							<button
								type="button"
								class="cell day {day.date === today ? todayOutline : ''}"
								class:today={day.date === today}
								class:selected={isSelectedDay(day)}
								aria-label={dayAria(day)}
								title={dayAria(day)}
								aria-pressed={isSelectedDay(day)}
								tabindex={tabStop.row === row && tabStop.col === col ? 0 : -1}
								bind:this={() => cells[row]?.[col], (el) => ((cells[row] ??= [])[col] = el)}
								onclick={() => select(row, col)}
							>
								<span class="flow">
									<span class="label"
										><span class="lead"
											>{#if day.hard || mark || away}<span class="marks"
													>{#if away}<Mark kind="away" pending={away.pending} label="Away: {placeName(away.place)}{away.pending ? ', plan not yet updated' : ''}" />{/if}{#if day.hard}<Mark kind="hard" />{/if}{#if mark}<Mark kind={mark.kind} reason={mark.reason} />{/if}</span
												>{/if}<span class:muted>{first}</span></span
										><span class:muted>{rest}</span></span
									>
								</span>
							</button>
						</span>
					{/each}
				</div>
			{/each}
		</div>
	</section>

	{#if selection}
		<aside aria-label="Selected">
			{#if !(selectedDay && selectedDay.date === home)}
				<span class="today-link"><Button variant="quiet" onclick={() => (chosen = undefined)}>Today</Button></span>
			{/if}
			<div class="pane">
				{#if selection.kind === 'week'}
					<WeekSummary {plan} week={selection.week} {today} {stateOf} />
					{@render afterWeek?.(selection.week)}
				{:else if selectedDay}
					{@const label = `${weekdayName(selectedDay.date)}, ${monthDay(selectedDay.date)}${selectedDay.holiday ? ` · ${selectedDay.holiday}` : ''}`}
					{#if selectedDay.session && viewport.hydrated}
						{#key selectedDay.date}
							{@render session(selectedDay.session, label, status(selectedDay.date))}
						{/key}
					{:else if !selectedDay.session}
						<ScreenHeader nested kicker={label} title="Rest" />
					{/if}
					{#key selectedDay.date}{@render actions(selectedDay.date, selectedDay.session)}{/key}
				{/if}
			</div>
		</aside>
	{/if}
</div>

<style>
	.plan {
		flex: 1;
		min-height: 0;
		--gutter: clamp(24px, 10vw - 96px, 48px);
		--pane-gap: clamp(24px, 10vw - 104px, 40px);
		--cell-pad: clamp(6px, 2.5vw - 26px, 10px);
		padding: 0 var(--gutter) 36px;
		display: grid;
		grid-template-rows: minmax(0, 1fr);
		grid-template-columns: minmax(0, 1fr) clamp(264px, 75vw - 680px, 400px);
		gap: var(--pane-gap);
		font-variant-numeric: tabular-nums;
	}

	.plan.closed {
		grid-template-columns: minmax(0, 1fr);
	}

	section {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	/* why: the grid scrolls inside its region when it outgrows the viewport, so the header and pane stay put */
	[role='grid'] {
		min-height: 0;
		overflow-y: auto;
	}

	.of {
		color: var(--text-muted);
		font-weight: 600;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-4);
		padding-bottom: var(--space-2);
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	.key span {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.row {
		display: grid;
		grid-template-columns: clamp(60px, 4vw + 19px, 76px) clamp(88px, 2vw + 67.2px, 96px) repeat(6, minmax(0, 1fr));
		column-gap: var(--space-1);
		min-height: 34px;
		align-items: stretch;
	}

	.row.columns {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--bg-base);
		align-items: center;
		height: 40px;
		font-size: var(--type-caption);
	}

	.row.phase-start {
		margin-top: var(--space-2);
	}

	.column {
		padding: 0 var(--cell-pad);
		display: flex;
		flex-direction: column;
		line-height: 1.25;
		min-width: 0;
	}

	.phase {
		align-self: center;
		font-size: var(--type-caption);
		color: var(--text-muted);
	}

	[role='gridcell'] {
		min-width: 0;
	}

	.cell {
		position: relative;
		isolation: isolate;
		width: 100%;
		height: 100%;
		min-height: 30px;
		min-width: 0;
		border: 0;
		border-radius: var(--radius-md);
		padding: var(--space-1) var(--cell-pad);
		display: flex;
		align-items: center;
		gap: var(--space-1);
		background: transparent;
		color: var(--text-primary);
		font-size: var(--type-caption);
		text-align: left;
		cursor: pointer;
	}

	/* why: marks and label flow as one line of text, so a long label wraps under its marks rather than truncating, and the row grows (two-line cells at 1024) */
	.flow {
		min-width: 0;
		line-height: 1.25;
	}

	.marks {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		margin-right: var(--space-1);
		vertical-align: -1px;
	}

	.label {
		letter-spacing: -0.04em;
	}

	.lead {
		white-space: nowrap;
	}

	.cell::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		background: var(--bg-glass);
		opacity: 0;
		transition: opacity 100ms ease;
	}

	.n {
		width: 18px;
		text-align: right;
	}

	.week.home .n {
		color: var(--accent);
	}

	.week .muted {
		white-space: nowrap;
	}

	.cell.selected {
		box-shadow: inset 0 0 0 1px var(--text-primary);
	}

	.day.today.selected {
		box-shadow: inset 0 0 0 2px var(--accent);
	}

	.muted {
		color: var(--text-muted);
	}

	.trunc {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	aside {
		border-left: 1px solid var(--border-glass);
		position: relative;
		padding: 24px 0 0 var(--pane-gap);
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.today-link {
		position: absolute;
		top: var(--space-3);
		right: calc(-1 * var(--space-2));
	}

	.pane {
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}

	@media (hover: hover) and (pointer: fine) {
		.cell:hover::before {
			opacity: 1;
		}

	}
</style>
