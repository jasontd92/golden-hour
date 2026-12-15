import { v7 } from 'uuid';
import { LogEntry, SessionLog } from '#lib/domain/log.ts';
import { Away } from '#lib/domain/away.ts';
import { Activity, TimeOff } from '#lib/domain/time-off.ts';

export type LoggedSet = Omit<LogEntry, 'id' | 'loggedAt' | 'deviceId'>;

export function newLogEntry(set: LoggedSet, deviceId: string, now = new Date()): LogEntry {
	return LogEntry.parse({ ...set, id: v7({ msecs: now.getTime() }), loggedAt: now.toISOString(), deviceId });
}

export type LoggedSession = Omit<SessionLog, 'kind' | 'id' | 'loggedAt' | 'deviceId'>;

export function newSessionLog(session: LoggedSession, deviceId: string, now = new Date()): SessionLog {
	return SessionLog.parse({ kind: 'session', ...session, id: v7({ msecs: now.getTime() }), loggedAt: now.toISOString(), deviceId });
}

const stamped = (deviceId: string, now: Date) => ({ id: v7({ msecs: now.getTime() }), loggedAt: now.toISOString(), deviceId });

export function newTimeOff(timeOff: Pick<TimeOff, 'from' | 'to' | 'reason'>, deviceId: string, now = new Date()): TimeOff {
	return TimeOff.parse({ kind: 'timeOff', ...timeOff, ...stamped(deviceId, now) });
}

export function newActivity(activity: Pick<Activity, 'date' | 'name' | 'minutes' | 'rpe'>, deviceId: string, now = new Date()): Activity {
	return Activity.parse({ kind: 'activity', ...activity, ...stamped(deviceId, now) });
}

export function newAway(away: Pick<Away, 'from' | 'to' | 'place'>, deviceId: string, now = new Date()): Away {
	return Away.parse({ kind: 'away', ...away, ...stamped(deviceId, now) });
}
