import { createHash, timingSafeEqual } from 'node:crypto';
import { isActivityRecord, isAwayRecord, isSessionRecord, isSetRecord, isTimeOffRecord, SyncRequest, type PullResponse, type SyncResponse } from '#lib/domain/log.ts';
import type { Database } from './db/ready.ts';
import type { UrlScheme } from './db/url.ts';
import { allActivities, allAway, allTimeOff, dayRecordsReadable, upsertActivities, upsertAway, upsertTimeOff } from './db/day-records.ts';
import { allLogRecords, logEntriesReadable, upsertLogRecords } from './db/log-entries.ts';
import { allSessionRecords, sessionLogsReadable, upsertSessionRecords } from './db/session-logs.ts';

export interface SyncDeps {
	token: string | undefined;
	database: () => Promise<Database>;
	urlScheme?: UrlScheme;
	commit?: string;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

export function bearerMatches(header: string | null, token: string): boolean {
	const presented = header?.match(/^Bearer (.+)$/)?.[1];
	return presented !== undefined && timingSafeEqual(digest(presented), digest(token));
}

const failure = (status: number, error: string) => Response.json({ error }, { status });

const notReady = {
	unconfigured: 'TURSO_DATABASE_URL is not set on this deployment.',
	unmigrated: 'The log database could not be migrated; nothing was stored.'
};

function refusal(request: Request, deps: SyncDeps): Response | undefined {
	if (!deps.token) return failure(503, 'SYNC_TOKEN is not set on this deployment.');
	if (!bearerMatches(request.headers.get('authorization'), deps.token)) {
		return failure(401, 'Wrong or missing sync token.');
	}
	return undefined;
}

export async function handleSync(request: Request, deps: SyncDeps): Promise<Response> {
	const refused = refusal(request, deps);
	if (refused) return refused;
	const database = await deps.database();
	if (database.status !== 'ready') return failure(503, notReady[database.status]);
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return failure(400, 'Body must be JSON.');
	}
	const parsed = SyncRequest.safeParse(body);
	if (!parsed.success) return failure(400, parsed.error.message);
	const receivedAt = new Date().toISOString();
	const { records } = parsed.data;
	await upsertLogRecords(database.db, records.filter(isSetRecord), receivedAt);
	await upsertSessionRecords(database.db, records.filter(isSessionRecord), receivedAt);
	await upsertTimeOff(database.db, records.filter(isTimeOffRecord), receivedAt);
	await upsertActivities(database.db, records.filter(isActivityRecord), receivedAt);
	await upsertAway(database.db, records.filter(isAwayRecord), receivedAt);
	const response: SyncResponse = { accepted: parsed.data.records.map((record) => record.id) };
	return Response.json(response);
}

export async function handlePull(request: Request, deps: SyncDeps): Promise<Response> {
	const refused = refusal(request, deps);
	if (refused) return refused;
	const database = await deps.database();
	if (database.status !== 'ready') return failure(503, notReady[database.status]);
	const { db } = database;
	const found = await Promise.all([allTimeOff(db), allActivities(db), allAway(db), allSessionRecords(db), allLogRecords(db)]);
	const response: PullResponse = { records: found.flat() };
	return Response.json(response);
}

export async function syncHealth(deps: SyncDeps): Promise<Response> {
	const database = await deps.database();
	const readable = database.status !== 'ready' || ((await logEntriesReadable(database.db)) && (await sessionLogsReadable(database.db)) && (await dayRecordsReadable(database.db)));
	const status = readable ? database.status : 'unmigrated';
	const token = Boolean(deps.token);
	const reason = database.status === 'unmigrated' ? { reason: database.reason } : {};
	const scheme = status === 'unmigrated' && deps.urlScheme ? { urlScheme: deps.urlScheme } : {};
	const commit = deps.commit ? { commit: deps.commit } : {};
	return Response.json({ token, database: status, ...commit, ...reason, ...scheme }, { status: token && status === 'ready' ? 200 : 503 });
}
