// why: the guard hook reaches this through ledger.ts and must work in a checkout with nothing installed, so it imports no package
export const escapesDir = 'verification/escapes';

export interface Escape {
	at: string;
	what: string;
	found_by: string;
	should_have_caught: string;
	introduced_in?: number;
	// why: the unattended path the defect is on (a name in verification/unattended.json) or 'none'; left out, nobody has said, so it holds every path
	on?: string;
	closed?: { at: string; fixed_by: string } | { at: string; accepted: string };
}

// why: anything but a stated fix or acceptance is still open, so a half-written record never lets a path go
export const openEscapes = (escapes: readonly Escape[]): Escape[] =>
	escapes.filter(({ closed }) => !closed || !('fixed_by' in closed ? closed.fixed_by : closed.accepted));

// why: the coach tick once failed the day after its defect was recorded here, because recording it stopped nothing. An escape holds a path unless it is known to be elsewhere, so a missing or misspelled name holds them all
export const holding = (escapes: readonly Escape[], name: string, paths: readonly string[]): Escape[] =>
	openEscapes(escapes).filter(({ on }) => on === name || !(on === 'none' || (on !== undefined && paths.includes(on))));
