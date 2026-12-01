import { coaches, type Coach } from '#lib/domain/plan.ts';
import { weekdays, type Weekday } from '#lib/domain/evolution.ts';

export interface Field {
	label: string;
	text: string;
}

export interface Piece {
	heading: string;
	coach: Coach;
	fields: Field[];
}

export interface Day {
	day: Weekday;
	hard: boolean;
	rec: boolean;
	pieces: Piece[];
	signedBy: Coach[];
}

const coachFrom = (name: string): Coach => {
	const found = coaches.find((coach) => coach === name);
	if (!found) throw new Error(`unknown coach ${name}`);
	return found;
};

const inlineLabel = /(?:^|(?<=\s))(?:\*\*([^*]+?):\*\*|(Purpose|Scaling|Scale|Minutes|Fallback|Checkpoint W\d+):)\s*/g;
const keepsBullets = new Set(['Report', 'Attempts (rest 2-3 min)', 'Checkpoint W4']);

function fieldsOf(body: string): Field[] {
	const fields: Field[] = [];
	for (const line of body.split('\n').map((l) => l.trim()).filter(Boolean)) {
		const previous = fields.at(-1);
		if (/^(?:- |\d\. )/.test(line) && previous && keepsBullets.has(previous.label)) {
			previous.text += ` ${line.replace(/^(?:- |\d\. )/, '')}`;
			continue;
		}
		const listed = /^(?:- |\d\. )/.test(line);
		const marks = listed ? [] : [...line.matchAll(inlineLabel)];
		const lead = line.slice(0, marks[0]?.index ?? line.length).trim();
		if (lead) fields.push({ label: listed ? 'step' : '', text: lead.replace(/^(?:- |\d\. )/, '') });
		for (const [i, mark] of marks.entries()) {
			const text = line.slice(mark.index + mark[0].length, marks[i + 1]?.index ?? line.length).trim();
			const label = (mark[1] ?? mark[2] ?? '').replace(/^Scale$/, 'Scaling');
			if (text || keepsBullets.has(label)) fields.push({ label, text });
		}
	}
	return fields;
}

export function parseWeek(markdown: string): Day[] {
	return markdown
		.split(/^## /m)
		.slice(1)
		.flatMap((section): Day[] => {
			const [header = '', ...lines] = section.split('\n');
			const day = weekdays.find((name) => header.toLowerCase().startsWith(name));
			if (!day) return [];
			const body = lines.join('\n');
			const signed = /^Signed: (.+)$/m.exec(body)?.[1] ?? '';
			const pieces = body
				.replace(/^Signed:.*$/m, '')
				.split(/^### /m)
				.slice(1)
				.map((piece): Piece => {
					const [title = '', ...rest] = piece.split('\n');
					const match = /^(.*?)\s*\[(\w+)\]\s*$/.exec(title);
					if (!match) throw new Error(`no coach in "${title}"`);
					return { heading: match[1] ?? '', coach: coachFrom(match[2] ?? ''), fields: fieldsOf(rest.join('\n')) };
				});
			const signedBy = signed ? signed.split(', ').map(coachFrom) : [];
			return [{ day, hard: header.includes('HARD'), rec: header.includes('rec center'), pieces, signedBy }];
		});
}

const wording: [RegExp, string][] = [
	[/ An indoor track with another lap length is fine: run the nearest measured d and use [^.]*\./g, ' An indoor track with another lap length is fine: keep the same pace.'],
	[/; another lap length is fine, with [^.]*\./g, '; another lap length is fine at the same pace.'],
	[/ Pacing is \[INFERENCE\]: no 10k plan in my sources \(§8\)\./g, ''],
	[/log as `?T10k_re`?; [^;]*is the next block's P10k/gi, "log the time; it sets the next block's 10k pace"],
	[/there is no retest FF_s/g, 'there is no retest fatigue factor'],
	[/\bFF_s at the retest: [^,]*,/g, 'The fatigue factor at the retest, worked out from both times,'],
	[/\bFF_s = [^.]*\. The bands/g, 'Work out the fatigue factor from the two times. The bands'],
	[/\b0\.(\d)0? CJ\b/g, '$10% of your Week 1 clean and jerk'],
	[/\bM-G-W\b/g, 'weights, gymnastics and bike'],
	[/ Ending early \[INFERENCE\]\./g, ''],
	[/\s*\[INFERENCE[^\]]*\]/g, ''],
	[/\s*\((?:shape |§)[^)]*\)/g, ''],
	[/\s*\((?:glassman|wendler|hinshaw|seiler|first|bare)(?:, (?:glassman|wendler|hinshaw|seiler|first|bare))*(?:, \d+)?\)/g, ''],
	[/\s*\(agree-[a-z]+\.md\)/g, ''],
	[/\s*\(signed table[^)]*\)/g, ''],
	[/, SECONDARY\b/g, ''],
	[/\*\*|`/g, ''],
	[/\s*TM_\w+_c3 = [^.]*\./g, ''],
	[/ and record reps7_\w+ as 0/g, ' and log it as 0'],
	[/TM_c3 = TM_c2 for that lift/g, 'the training max holds for that lift'],
	[/holds TM_c(\d) at TM_c\d/g, 'keeps the training max where it is'],
	[/TM then holds/g, 'the training max then holds'],
	[/; TM_\w+_c2 = TM_\w+_c1/g, '; the training max then holds'],
	[/\bFSL (?:is|stays) (\d) sets/g, 'Back-off work is $1 sets'],
	[/\bFSL drops to\b/g, 'back-off work drops to'],
	[/\bfull FSL\b(?: dose)?/g, 'full back-off dose'],
	[/the 5 of agree-lifting/g, 'the usual 5'],
	[/sets the first longest_30d of the block/g, "sets the block's first long-run mark"],
	[/\b(?:the )?(estimated|provisional) Tmile\b/g, 'the $1 mile time'],
	[/\b(vest|row|floor press) your last/g, '$1 at your last'],
	[/(your last (?:vest|row|floor press) weight) lb\b/g, '$1'],
	[/\bFSL (\d) sets?\b/g, '$1 back-off sets'],
	[/\bFSL\b/g, 'back-off sets'],
	[/\b5's PRO\b/g, 'sets of 5'],
	[/\bHeaviest Leader 1\b/g, "Weeks 1-3's heaviest"],
	[/\bHeaviest Leader 2\b/g, "Weeks 4-6's heaviest"],
	[/\bFirst week of Leader 2\b/g, 'First of weeks 4-6,'],
	[/\b([Ss])econd wave of Leader 2\b/g, '$1econd wave of weeks 4-6'],
	[/\b(?:any|Any) missed or ugly Leader 2 rep\b/g, 'Any missed or ugly rep in weeks 4-6'],
	[/\bif any Leader 2 rep was missed or ugly\b/g, 'if any rep in weeks 4-6 was missed or ugly'],
	[/\bthe Leader dose\b/g, 'the dose for weeks 1 to 6'],
	[/\bbefore the Anchor\b/g, 'before weeks 8-10'],
	[/\bFirst Anchor week\b/g, 'First of weeks 8-10'],
	[/\bFirst Anchor (press|deadlift)\b/g, 'First $1 of weeks 8-10'],
	[/\b5\/3\/1 week\b/g, 'heaviest week (5, 3, then 1 or more reps)'],
	[/\bTM(s?)\b/g, 'training max'],
	[/\bCFT\b/g, 'CrossFit Total'],
	[/\bFGB\b(?!_)/g, 'Fight Gone Bad'],
	[/\bMI #3\b/g, 'Most Improved WOD #3'],
	[/; e1RM = [^.]*0\.0333 \+ w/g, ''],
	[/\bC&J\b/g, 'clean and jerk'],
	[/\bno-CJ rule\b/g, 'rule for a skipped single'],
	[/\bleave CJ blank\b/g, 'log nothing for it'],
	[/Log it as CJ\./g, 'Log it.'],
	[/\bROW_W\d+ and FP_W\d+ are\b/g, 'Your row and floor press weights are'],
	[/\bROW_W\d+ and FP_W\d+ follow\b/g, 'Row and floor press weights follow'],
	[/\bROW_W\d+ and FP_W\d+/g, 'row and floor press weights'],
	[/\bROWH_W\d+/g, 'row weight'],
	[/\bVPU_W\d+/g, 'vest weight'],
	[/\b(?:the W\d+ )?longest_30d\b/g, 'longest run in 30 days'],
	[/ as (?:\w+_re|GRACE_W9|reps7_\w+)\b/g, ''],
	[/\b(?:MI3|ROW5K|DIANE|FRAN) = time\b/g, 'log the time'],
	[/= FRAN\b/g, ''],
	[/, beside FRAN\b/g, ', beside Week 2'],
	[/\bGRACE_W9\b/g, "Week 9's Grace"],
	[/; GRACE stays November's/g, ''],
	[/\bT10k stays 3183\b/g, "the 10k pace stays November's"],
	[/\bT10k_re\b/g, 'the time'],
	[/T10k and P10k keep November's value/g, "the 10k pace keeps November's value"],
	[/ Set hold2_\w+ to 1 if/g, ' Say so in the log if'],
	[/ Leave reps7_\w+ blank if the session was skipped\./g, ''],
	[/\bRM_\w+/g, 'your max'],
	[/\bFF_s\b/g, 'the fatigue factor'],
	[/\bFF_0\b/g, "November's fatigue factor"],
	[/\bTmile(?:_re)?\b/g, 'the mile time'],
	[/\bT400(?:_re)?\b/g, 'the 400 time'],
	[/\bP10k\b/g, '10k pace'],
	[/\b(?:HSPU|DIP|LSIT)_re\b/g, 'log it'],
	[/\bDIP is under\b/g, 'your ring dip max is under'],
	[/\s*\((?:DIP|LSIT|LSIT, floor)\)/g, ''],
	[/; (?:DIP|LSIT) = 0 if/g, '; log 0 if'],
	[/\((?:DIP|LSIT) = 0 if/g, '(log 0 if'],
	[/(?:shape )?(?:§10|section 10) trigger/g, 'fatigue rule'],
	[/\s*\(§[^)]*\)|\s*§[\d.]+/g, ''],
	[/\b(?:agree-[a-z]+\.md)/g, 'the running agreement'],
	[/\bW(\d+)\b/g, 'Week $1'],
	[/\bwk\b/g, 'week'],
	[/\bglassman\b/g, 'Glassman'],
	[/\bwendler\b/g, 'Wendler'],
	[/\bhinshaw\b/g, 'Hinshaw'],
	[/\bseiler\b/g, 'Seiler'],
	[/\bbare\b/g, 'Bare'],
	[/\b(?:m2-first|m3-first) /g, ''],
	[/\bfirst's\b/g, "FIRST's"],
	[/\s+([.,;])/g, '$1'],
	[/ {2,}/g, ' ']
];

const sentenceStart = /(?<!\b[A-Z]|e\.g|i\.e)([.!?] )([a-z])/g;

export const plainWords = (text: string): string =>
	wording
		.reduce((out, [pattern, to]) => out.replaceAll(pattern, to), text)
		.replaceAll(sentenceStart, (_, stop: string, letter: string) => stop + letter.toUpperCase())
		.trim();

const shorthand = /\{\{|§|INFERENCE|\bCJ\b|\bmy sources\b|\bFSL\b|\bTM\b|\bTM_|\b[A-Z]+\d*_\w+|\be1RM\b|\blongest_30d\b|\bP10k\b|\bT400\b|\bTmile\b|\bPRO\b|\bIF\(|\w+_x\b|reps7|hold2/;

export function assertPlain(text: string, where: string): string {
	const found = shorthand.exec(text);
	if (found) throw new Error(`${where}: coach shorthand "${found[0]}" in "${text}"`);
	return text;
}
