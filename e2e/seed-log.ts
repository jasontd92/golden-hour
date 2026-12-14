import type { Page } from '@playwright/test';

// why: writes records straight into the on-device log (IndexedDB) the way the app stores them, so a spec can start from "already logged" without driving the logging flow
export async function seedLog(page: Page, seeded: Record<string, unknown>[]): Promise<void> {
	await page.evaluate(
		(rows) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => {
					open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				};
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					for (const record of rows) tx.objectStore('records').put({ id: record['id'], pending: 0, record: { revision: 1, ...record } });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
					tx.onerror = () => fail(tx.error);
				};
			}),
		seeded
	);
}

let serial = 0;
const nextId = () => `01938a5e-0000-7000-8000-${String(700 + ++serial).padStart(12, '0')}`;

// why: Fran is block 2, prescription 0 on the served Feb 12 session (evo5-w11-fri); a cap stores a reps score in its place
export const franSession = (score: { type: 'time' | 'reps'; value: number }) => ({
	kind: 'session',
	id: nextId(),
	sessionId: 'evo5-w11-fri',
	sessionDate: '2027-02-12',
	rpe: 9,
	score: { blockIndex: 2, prescriptionIndex: 0, ...score },
	loggedAt: '2027-02-12T18:00:00.000-07:00',
	deviceId: 'e2e'
});

// why: the served Feb 15 session (evo5-w12-mon): block 1 holds the CrossFit Total ramps, prescription indexes as served; block 2, 0 is the pull-up max
const totalSet = (movement: string, prescriptionIndex: number, reps: number, load?: number, blockIndex = 1) => ({
	id: nextId(),
	sessionId: 'evo5-w12-mon',
	sessionDate: '2027-02-15',
	blockIndex,
	prescriptionIndex,
	setIndex: 0,
	movement,
	...(load === undefined ? {} : { load }),
	reps,
	loggedAt: `2027-02-15T17:${String(10 + serial).padStart(2, '0')}:00.000-07:00`,
	deviceId: 'e2e'
});

export const crossfitTotalDay = () => [
	totalSet('back_squat', 2, 5, 100),
	totalSet('back_squat', 4, 1, 190),
	totalSet('back_squat', 5, 1, 210),
	totalSet('back_squat', 7, 1, 230),
	totalSet('back_squat', 9, 1, 245),
	totalSet('back_squat', 11, 1, 260),
	totalSet('shoulder_press', 16, 1, 120),
	totalSet('shoulder_press', 19, 1, 145),
	totalSet('shoulder_press', 21, 1, 155),
	totalSet('shoulder_press', 23, 1, 165),
	totalSet('deadlift', 28, 1, 250),
	totalSet('deadlift', 31, 1, 300),
	totalSet('deadlift', 33, 1, 325),
	totalSet('deadlift', 35, 1, 340),
	totalSet('pull_up', 0, 21, undefined, 2)
];
