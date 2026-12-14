import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { franSession, seedLog } from './seed-log.ts';

test('desktop: Fran 4:30 logged on Feb 12 is Fran\'s best in the Results list, and the Fran pane\'s history leads with "Golden Hour · Best" (rules out the logged result on phone only)', async ({ page }, testInfo) => {
	await openOn(page, '2027-02-16', '/progress');
	await seedLog(page, [franSession({ type: 'time', value: 270 })]);
	await page.reload();

	const list = page.getByRole('region', { name: 'Results' }).getByRole('list', { name: 'Benchmarks' });
	const fran = list.getByRole('listitem').filter({ hasText: /^Fran/ });
	await expect(fran).toContainText('4:30');
	await expect(fran).not.toContainText('4:43');

	await fran.getByRole('button').or(fran.getByRole('link')).first().click();
	const pane = page.getByRole('article', { name: 'Fran' });
	const rows = pane.getByRole('list', { name: 'Fran history' }).getByRole('listitem');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toHaveText(/^Feb 12, 2027\s*4:30\smin\s*Golden Hour\s·\sBest\s*$/);
	await captureEvidence(page, testInfo, 'progress-logged-desk');
});
