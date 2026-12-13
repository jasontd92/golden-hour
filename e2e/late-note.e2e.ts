import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

// why: Dec 2 (week 1 Wednesday, 4 x 4 min) has no sets to log, so /log/<date> opens straight on the Session step
const dec2 = '2026-12-02';
const dec3 = '2026-12-03';

interface StoredSession {
	id: string;
	pending: 0 | 1;
	record: { kind?: string; sessionDate: string; rpe?: number; note?: string; loggedAt: string; revision: number; deletedAt?: string };
}

async function sessionsOn(page: Page, date: string): Promise<StoredSession[]> {
	const all = await page.evaluate(
		() =>
			new Promise<StoredSession[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const req = open.result.transaction('records').objectStore('records').getAll();
					req.onerror = () => reject(req.error);
					req.onsuccess = () => {
						open.result.close();
						resolve(req.result as StoredSession[]);
					};
				};
			})
	);
	return all.filter((s) => s.record.kind === 'session' && s.record.sessionDate === date && !s.record.deletedAt);
}

const noteToggle = (page: Page, name: 'Add a note' | 'Edit note' | 'Hide note') => page.getByRole('button', { name, exact: true });
const noteBox = (page: Page) => page.getByRole('textbox', { name: 'Note' });

async function saveSession(page: Page): Promise<void> {
	await openOn(page, dec3, `/log/${dec2}`);
	await expect(page.locator('header .title')).toHaveText('Session');
	// why: re-prescribed for session phases: the Session step asks "Whole-day RPE" and saves with Save
	await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: /^6(, planned)?$/ }).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
}

test.describe('claim: a note can be added to a session after it is saved', () => {
	test('the saved session screen offers "Add a note"; the note saves on change into the same record and survives a reload as "Edit note" (rules out locking the note once saved, a second session record, or a note kept only on screen)', async ({ page }) => {
		await saveSession(page);
		const [before] = await sessionsOn(page, dec2);
		expect(before?.record.note).toBeUndefined();

		await expect(noteBox(page)).toHaveCount(0);
		await noteToggle(page, 'Add a note').click();
		await noteBox(page).fill('  Legs heavy on the third  ');
		await noteBox(page).blur();
		await expect.poll(async () => (await sessionsOn(page, dec2)).map((s) => s.record.note)).toEqual(['Legs heavy on the third']);
		const [after] = await sessionsOn(page, dec2);
		expect(after).toMatchObject({ id: before!.id, pending: 1, record: { rpe: 6, loggedAt: before!.record.loggedAt, revision: before!.record.revision + 1 } });

		await page.reload();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(noteToggle(page, 'Edit note')).toBeVisible();
		await noteToggle(page, 'Edit note').click();
		await expect(noteBox(page)).toHaveValue('Legs heavy on the third');
	});

	test('emptying the note removes it from the record and the toggle reads "Add a note" again after reload (rules out storing an empty note, or undoing the session)', async ({ page }) => {
		await saveSession(page);
		await noteToggle(page, 'Add a note').click();
		await noteBox(page).fill('Windy');
		await noteBox(page).blur();
		await expect.poll(async () => (await sessionsOn(page, dec2)).map((s) => s.record.note)).toEqual(['Windy']);
		await noteBox(page).fill('');
		await noteBox(page).blur();
		await expect.poll(async () => (await sessionsOn(page, dec2)).map((s) => s.record.note ?? null)).toEqual([null]);
		await page.reload();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(noteToggle(page, 'Add a note')).toBeVisible();
	});

	test('a saved past day shows "Review" (not "Continue") to /log/<date>, which opens the saved session with its note toggle (rules out no way back to add a note)', async ({ page }) => {
		await saveSession(page);
		await page.goto(`/day/${dec2}`);
		await expect(page.getByRole('link', { name: 'Continue', exact: true })).toHaveCount(0);
		const review = page.getByRole('link', { name: 'Review', exact: true });
		await expect(review).toHaveAttribute('href', `/log/${dec2}`);
		await review.click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(noteToggle(page, 'Add a note')).toBeVisible();
	});

	// why: Dec 1 (week 1 Tuesday) has set blocks; one set logged then Finish early leaves sets unlogged on a saved session
	test('a past day saved with sets unlogged: Review opens the saved session, not the next set, and its note saves into that record (rules out resume landing on the first unlogged set)', async ({ page }) => {
		const dec1 = '2026-12-01';
		await openOn(page, dec2, `/log/${dec1}`);
		await page.getByRole('button', { name: 'Done', exact: true }).click();
		await page.getByRole('button', { name: 'Next', exact: true }).click();
		await page.locator('header').getByRole('button', { name: 'Finish', exact: true }).click();
		await expect(page.locator('header .title')).toHaveText('Session');
		await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: /^7(, planned)?$/ }).click();
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		const [saved] = await sessionsOn(page, dec1);
		expect(saved?.record.rpe).toBe(7);

		await page.goto(`/day/${dec1}`);
		const review = page.getByRole('link', { name: 'Review', exact: true });
		await expect(review).toHaveAttribute('href', `/log/${dec1}`);
		await review.click();
		await expect(page.locator('header .title')).toHaveText('Session');
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);

		await noteToggle(page, 'Add a note').click();
		await noteBox(page).fill('Ran out of time after the first set');
		await noteBox(page).blur();
		await expect.poll(async () => (await sessionsOn(page, dec1)).map((s) => [s.id, s.record.note])).toEqual([[saved!.id, 'Ran out of time after the first set']]);
	});
});
