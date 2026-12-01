import { evolutionWeeks, type PlanInputs } from '#lib/domain/evolution.ts';

export type Variables = (name: string) => number | undefined;
type Value = number | undefined;

const floorTo = (value: number, step: number) => Math.floor(value / step + 1e-9) * step;
const roundTo = (value: number, step: number) => Math.round(value / step + 1e-9) * step;

function raisedMax(current: number, step: number, held: boolean) {
	return held ? current : current + step;
}

const milesMeasuredIn = 4;
const sprintMeasuredIn = 8;

export function planVariables(inputs: PlanInputs, week = evolutionWeeks): Variables {
	const steps = { squat: 10, press: 5, dl: 10 } as const;
	const values = new Map<string, Value>([
		['T400', (week > sprintMeasuredIn ? inputs.run400Week8Seconds : null) ?? inputs.run400Seconds],
		['T10k', inputs.run10kSeconds],
		['P10k', inputs.run10kSeconds / 6.2137],
		['PU', inputs.pullUps],
		['GRACE', inputs.graceSeconds],
		['FGB', inputs.fightGoneBad],
		['BIKE2', inputs.bike2MileSeconds],
		['CJ', inputs.cleanAndJerk ?? undefined],
		['HSPU', inputs.handstandPushUps ?? undefined],
		['DIP', inputs.ringDips ?? undefined],
		['LSIT', inputs.lSitSeconds ?? undefined]
	]);
	const fatigue = Math.log(inputs.run10kSeconds / inputs.run400Seconds) / Math.log(10000 / 400) - 1;
	values.set('Tmile', (week > milesMeasuredIn ? inputs.mileSeconds : null) ?? inputs.run400Seconds * (1609.34 / 400) ** (1 + fatigue));
	for (const lift of ['squat', 'press', 'dl'] as const) {
		const cut = inputs.returnTrainingMax[lift];
		const orCut = (cycle: number, value: number) => (cut?.cycle === cycle ? cut.pounds : value);
		const c1 = orCut(1, floorTo(0.85 * inputs.maxes[lift], 5));
		const c2 = orCut(2, raisedMax(c1, steps[lift], inputs.missedRepInCycle1[lift]));
		const tested = inputs.testReps[lift];
		const reps = tested === 'skipped' ? null : tested;
		const c3 = orCut(3, tested === 'skipped' ? c2 : reps !== null && reps < 3 ? floorTo(0.9 * c2, 5) : raisedMax(c2, steps[lift], inputs.missedRepInCycle2[lift]));
		const failed = reps !== null && reps < 3;
		const best = inputs.bestPrSet[lift];
		const bestMax = best === null ? undefined : best.load * best.reps * 0.0333 + best.load;
		values.set(`E_${lift}`, failed ? (bestMax ?? c3 / 0.85) : Math.max(bestMax ?? 0, inputs.maxes[lift]));
		values.set(`RM_${lift}`, inputs.maxes[lift]);
		for (const [cycle, value] of [c1, c2, c3].entries()) values.set(`TM_${lift}_c${cycle + 1}`, value);
	}
	return (name) => values.get(name);
}

const functions: Record<string, (args: number[]) => number> = {
	MROUND: ([x = 0, step = 1]) => roundTo(x, step),
	FLOOR: ([x = 0, step = 1]) => floorTo(x, step),
	ROUND: ([x = 0, digits = 0]) => roundTo(x, 10 ** -digits),
	ROUNDUP: ([x = 0, digits = 0]) => Math.ceil(x * 10 ** digits - 1e-9) / 10 ** digits,
	MIN: (args) => Math.min(...args),
	MAX: (args) => Math.max(...args),
	ln: ([x = 1]) => Math.log(x)
};

export function evaluate(formula: string, variables: Variables): Value {
	const tokens = formula.match(/[\d.]+|[A-Za-z_]\w*|[-+*/(),]/g) ?? [];
	if (tokens.join('') !== formula.replaceAll(/\s/g, '')) return undefined;
	let at = 0;
	const combine = (a: Value, b: Value, apply: (a: number, b: number) => number) =>
		a === undefined || b === undefined ? undefined : apply(a, b);

	function atom(): Value {
		const token = tokens[at++] ?? '';
		if (token === '-') return combine(0, atom(), (a, b) => a - b);
		if (token === '(') {
			const inner = sum();
			at++;
			return inner;
		}
		if (/^[\d.]/.test(token)) return Number(token);
		if (tokens[at] !== '(') return variables(token);
		at++;
		const args = [sum()];
		while (tokens[at] === ',') {
			at++;
			args.push(sum());
		}
		at++;
		const known = args.filter((a) => a !== undefined);
		return known.length === args.length ? functions[token]?.(known) : undefined;
	}

	function product(): Value {
		let left = atom();
		while (tokens[at] === '*' || tokens[at] === '/') {
			const operator = tokens[at++];
			left = combine(left, atom(), (a, b) => (operator === '*' ? a * b : a / b));
		}
		return left;
	}

	function sum(): Value {
		let left = product();
		while (tokens[at] === '+' || tokens[at] === '-') {
			const operator = tokens[at++];
			left = combine(left, product(), (a, b) => (operator === '+' ? a + b : a - b));
		}
		return left;
	}

	return sum();
}

const names: Record<string, string> = {
	CJ: 'your Week 1 clean and jerk',
	DIP: 'your ring dip max',
	HSPU: 'your handstand push-up max',
	LSIT: 'your L-sit max'
};
const accessory: Record<string, string> = { ROW: 'row', FP: 'floor press', ROWH: 'row', VPU: 'vest' };
const percent = (share: string) => `${Math.round(Number(share) * 100)}%`;

function inWords(formula: string): string {
	const share = /^(?:MAX\((\d+),)?(MROUND|FLOOR)\(([\d.]+)\*(\w+),[\d.]+\)\)?$/.exec(formula);
	if (share?.[3] && share[4] && names[share[4]]) {
		const least = share[1] ? `, at least ${share[1]}` : '';
		return `${percent(share[3])} of ${names[share[4]]}${least}`;
	}
	const last = /^(ROWH|ROW|FP|VPU)_W(\d+)$/.exec(formula);
	if (last?.[1]) return `your last ${accessory[last[1]]} weight`;
	const lighter = /^MROUND\(([\d.]+)\*(ROWH|VPU)_W\d+,[\d.]+\)$/.exec(formula);
	if (lighter?.[1] && lighter[2]) return `${percent(lighter[1])} of your last ${accessory[lighter[2]]} weight`;
	if (formula.includes('rep1_pace')) return '5% over your first rep';
	return 'the number you log';
}

const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

export function resolveText(text: string, variables: Variables): string {
	const paces = text.replaceAll('`', '').replaceAll(/\{\{((?:[\d.]+\*)?P10k)\}\}( s\/mi)?/g, (whole, formula: string) => {
		const share = Number(/^[\d.]+/.exec(formula)?.[0] ?? 1);
		const value = share >= 0.9 ? evaluate(formula, variables) : undefined;
		return value === undefined ? whole : `${clock(value)}/mi`;
	});
	return paces.replaceAll(/\{\{([^}]+)\}\}/g, (_, formula: string) => {
		const longRun = /^MIN\(([\d.]+), ?1\.10\*longest_30d\)$/.exec(formula);
		if (longRun?.[1]) return longRun[1];
		const value = formula.startsWith('ln(') ? undefined : evaluate(formula, variables);
		if (value === undefined) return inWords(formula);
		const digits = formula.startsWith('ROUND(') ? 2 : 1;
		return String(roundTo(value, 10 ** -digits).toFixed(digits)).replace(/\.?0+$/, (zeros) => (zeros.startsWith('.') ? '' : zeros));
	});
}
