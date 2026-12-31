import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const logEntries = sqliteTable('log_entries', {
	id: text('id').primaryKey(),
	sessionId: text('session_id'),
	sessionDate: text('session_date').notNull(),
	blockIndex: integer('block_index').notNull(),
	prescriptionIndex: integer('prescription_index').notNull(),
	setIndex: integer('set_index').notNull(),
	movement: text('movement').notNull(),
	load: real('load'),
	reps: integer('reps').notNull(),
	seconds: integer('seconds'),
	rpe: real('rpe'),
	note: text('note'),
	loggedAt: text('logged_at').notNull(),
	deviceId: text('device_id').notNull(),
	revision: integer('revision').notNull(),
	deletedAt: text('deleted_at'),
	receivedAt: text('received_at').notNull()
});

export type LogEntryRow = typeof logEntries.$inferSelect;

export const sessionLogs = sqliteTable('session_logs', {
	id: text('id').primaryKey(),
	sessionId: text('session_id'),
	sessionDate: text('session_date').notNull(),
	rpe: integer('rpe').notNull(),
	scoreBlockIndex: integer('score_block_index'),
	scorePrescriptionIndex: integer('score_prescription_index'),
	scoreType: text('score_type'),
	scoreValue: real('score_value'),
	otherScores: text('other_scores'),
	runDistanceMi: real('run_distance_mi'),
	runSeconds: integer('run_seconds'),
	splits: text('splits'),
	roundTimes: text('round_times'),
	stationReps: text('station_reps'),
	intervalTimes: text('interval_times'),
	note: text('note'),
	loggedAt: text('logged_at').notNull(),
	deviceId: text('device_id').notNull(),
	revision: integer('revision').notNull(),
	deletedAt: text('deleted_at'),
	receivedAt: text('received_at').notNull()
});

export type SessionLogRow = typeof sessionLogs.$inferSelect;

export const timeOff = sqliteTable('time_off', {
	id: text('id').primaryKey(),
	fromDate: text('from_date').notNull(),
	toDate: text('to_date'),
	reason: text('reason').notNull(),
	gear: text('gear'),
	note: text('note'),
	loggedAt: text('logged_at').notNull(),
	deviceId: text('device_id').notNull(),
	revision: integer('revision').notNull(),
	deletedAt: text('deleted_at'),
	receivedAt: text('received_at').notNull()
});

export const activities = sqliteTable('activities', {
	id: text('id').primaryKey(),
	date: text('date').notNull(),
	name: text('name').notNull(),
	minutes: integer('minutes').notNull(),
	rpe: integer('rpe').notNull(),
	note: text('note'),
	loggedAt: text('logged_at').notNull(),
	deviceId: text('device_id').notNull(),
	revision: integer('revision').notNull(),
	deletedAt: text('deleted_at'),
	receivedAt: text('received_at').notNull()
});

export const away = sqliteTable('away', {
	id: text('id').primaryKey(),
	fromDate: text('from_date').notNull(),
	toDate: text('to_date').notNull(),
	place: text('place').notNull(),
	loggedAt: text('logged_at').notNull(),
	deviceId: text('device_id').notNull(),
	revision: integer('revision').notNull(),
	deletedAt: text('deleted_at'),
	receivedAt: text('received_at').notNull()
});
