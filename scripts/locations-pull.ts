import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { calendarDates, withAway } from '#lib/domain/away.ts';
import { calendarProblems, LocationCalendar } from '#lib/domain/locations.ts';
import { isAwayRecord, PullResponse } from '#lib/domain/log.ts';

export const appUrl = 'https://golden-hour-iota-three.vercel.app';
export const envFile = '.env.local';

export const formatCalendar = (calendar: LocationCalendar): string => {
	const lines = Object.entries(calendar).map(([date, choice]) => `\t${JSON.stringify(date)}: ${JSON.stringify(choice).replaceAll(',', ', ')}`);
	return lines.length === 0 ? '{}\n' : `{\n${lines.join(',\n')}\n}\n`;
};

export async function pullRecords(url: string, token: string, fetcher: typeof fetch = fetch) {
	const response = await fetcher(`${url}/api/sync/records`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
	if (!response.ok) throw new Error(`pull failed: ${response.status} ${await response.text()}`);
	return PullResponse.parse(await response.json()).records;
}

export async function pullAway(url: string, token: string, fetcher: typeof fetch = fetch) {
	return (await pullRecords(url, token, fetcher)).filter(isAwayRecord);
}

// why: where the athlete set themselves to be in the app reaches the coach's calendar without anyone copying it by hand
export async function syncCalendar(file: string, env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): Promise<{ written: boolean; reason?: string; covered?: string[] }> {
	const token = env.SYNC_TOKEN;
	if (!token) return { written: false, reason: `SYNC_TOKEN is not set (put it in ${envFile}); the calendar is the committed ${file}` };
	const records = await pullAway(env.GOLDEN_HOUR_URL ?? appUrl, token, fetcher);
	const current = existsSync(file) ? LocationCalendar.parse(JSON.parse(readFileSync(file, 'utf8'))) : {};
	writeFileSync(file, formatCalendar(withAway(current, records)));
	return { written: true, covered: calendarDates(records) };
}

export function loadEnv(): void {
	if (existsSync(envFile)) process.loadEnvFile(envFile);
}

if (import.meta.main) {
	const { calendarFile, readWeek } = await import('./head-coach.ts');
	loadEnv();
	const result = await syncCalendar(calendarFile);
	if (!result.written) {
		console.error(`locations: ${result.reason}`);
		process.exit(1);
	}
	const sessions = readdirSync('plan')
		.filter((name) => /^week-\d+\.json$/.test(name))
		.flatMap((name) => readWeek(`plan/${name}`));
	const calendar = LocationCalendar.parse(JSON.parse(readFileSync(calendarFile, 'utf8')));
	const today = new Date().toISOString().slice(0, 10);
	// why: only days set in the app wait on the coach; a day the coach chose to plan elsewhere (a rec-center session) is not waiting
	const covered = result.covered ?? [];
	const waiting = calendarProblems(sessions.filter((s) => s.date >= today && covered.includes(s.date)), calendar);
	console.log(readFileSync(calendarFile, 'utf8'));
	// why: these are the days the app shows as still planned elsewhere; the coach's revise run for their weeks clears them
	if (waiting.length > 0) console.log(`Waiting on the coach (pnpm head-coach revise --week N):\n${waiting.join('\n')}`);
}
