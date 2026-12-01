import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPlanFile, missingWeeks } from './plan-check.ts';

const writePlan = (sessions: unknown, name = 'week-01.json') => {
	const file = path.join(mkdtempSync(path.join(tmpdir(), 'plan-check-')), name);
	writeFileSync(file, JSON.stringify(sessions));
	return file;
};
const [tuesday] = JSON.parse(readFileSync('plan/week-01.json', 'utf8')) as Record<string, unknown>[];

describe('checkPlanFile', () => {
	it('passes every committed week, and flags only the coaches’ own words', () => {
		for (let week = 1; week <= 13; week++) expect(checkPlanFile(`plan/week-${String(week).padStart(2, '0')}.json`).problems).toStrictEqual([]);
		const { freeText } = checkPlanFile('plan/week-01.json');
		expect(freeText.length).toBeGreaterThan(0);
		expect(freeText.filter((line) => /Warm-up|Cool-down/.test(line))).toStrictEqual([]);
	});

	it('names the path of each schema problem', () => {
		const { problems } = checkPlanFile(writePlan([{ ...tuesday, week: 14 }]));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toMatch(/week-01\.json: 0\.week: /);
	});

	it('flags a file named for a different week', () => {
		expect(checkPlanFile(writePlan([tuesday], 'week-02.json')).problems).toStrictEqual([
			expect.stringMatching(/week-02\.json: holds week 1, so it should be named week-01\.json$/)
		]);
	});

	it('flags freeText in a work block', () => {
		const blocks = [{ name: 'Metcon', kind: 'metcon', minutes: 10, hard: true, prescriptions: [{ kind: 'freeText', text: 'Something hard' }] }];
		const { freeText } = checkPlanFile(writePlan([{ ...tuesday, blocks }]));
		expect(freeText).toStrictEqual([expect.stringMatching(/2026-12-01 Metcon: freeText "Something hard"$/)]);
	});
});

describe('missingWeeks', () => {
	it('names every week of the evolution that has no file', () => {
		const names = Array.from({ length: 13 }, (_, i) => `week-${String(i + 1).padStart(2, '0')}.json`);
		expect(missingWeeks(names)).toStrictEqual([]);
		expect(missingWeeks(names.filter((n) => n !== 'week-09.json' && n !== 'week-13.json'))).toStrictEqual([
			'plan/week-09.json: missing',
			'plan/week-13.json: missing'
		]);
	});
});
