import {z} from 'zod';
import type {Db} from './db.js';
import {nowIso} from './util.js';

/**
 * Global controls of the machine: the STOP button and the AUTOPILOT settings.
 * STOP is checked by every producer and publisher before it starts something new (factory jobs, hand-overs to
 * Zernio, the daily task, the central brain). It never deletes a video: it only stops new work and suspends
 * what can technically be suspended.
 */

export interface StopState {
  active: boolean;
  at?: string;
  reason?: string;
  by?: string;
}

export function stopState(db: Db): StopState {
  return db.setting<StopState>('global.stop', {active: false});
}

export function isStopped(db: Db): boolean {
  return stopState(db).active === true;
}

/** Throws when the global stop is on: used at the start of any new production or publication. */
export function assertRunning(db: Db, what: string): void {
  const s = stopState(db);
  if (s.active) throw new Error(`STOP GLOBAL actif depuis ${s.at ?? '?'}${s.reason ? ` (${s.reason})` : ''} : ${what} refusé. « control:resume » pour reprendre.`);
}

export function setStop(db: Db, active: boolean, reason?: string, by = 'cli'): StopState {
  const state: StopState = active ? {active: true, at: nowIso(), reason, by} : {active: false, at: nowIso(), by};
  db.setSetting('global.stop', state);
  db.event('control', active ? `STOP GLOBAL activé${reason ? ` : ${reason}` : ''}` : 'Reprise : STOP GLOBAL levé', {level: active ? 'warn' : 'info', data: state});
  return state;
}

export const AutopilotSchema = z.object({
  enabled: z.boolean().default(false),
  /** Accounts the autopilot works for (empty: every active account that publishes videos automatically). */
  accounts: z.array(z.string()).default([]),
  /** Videos to produce per account and per day, at most (the calendar and the account's caps still apply). */
  videosPerDay: z.number().int().min(0).max(20).default(1),
  perAccount: z.record(z.string(), z.number().int().min(0).max(20)).default({}),
  niches: z.array(z.string()).default([]),
  languages: z.array(z.string()).default(['fr']),
  formats: z.array(z.string()).default([]),
  durations: z.array(z.number()).default([]),
  /** Spending caps in euros (paid voices, AI video engines): production stops when reached. 0 = free providers only. */
  budgetDailyEur: z.number().min(0).default(0),
  budgetMonthlyEur: z.number().min(0).default(0),
  /** Publication window override (HH:MM–HH:MM); empty keeps each account's own window. */
  window: z.tuple([z.string(), z.string()]).optional(),
  objective: z.enum(['ventes', 'clics', 'vues', 'abonnes']).default('ventes'),
  abTests: z.boolean().default(true),
  winners: z.boolean().default(true),
  /** Global caps of the engine, on top of each account's own caps. */
  maxGenerationsPerDay: z.number().int().min(0).max(250).default(6),
  maxGenerationsPerMonth: z.number().int().min(0).max(5000).default(120),
  maxPublicationsPerDay: z.number().int().min(0).max(50).default(8),
  /** Every new video waits for a human « approve » before it can be scheduled (manual validation). */
  requireValidation: z.boolean().default(false),
  /** New concepts reuse the winners' mechanisms (never their words). */
  replicateWinners: z.boolean().default(true),
  updatedAt: z.string().optional(),
});
export type Autopilot = z.infer<typeof AutopilotSchema>;

export function autopilot(db: Db): Autopilot {
  return AutopilotSchema.parse(db.setting<unknown>('autopilot', {}));
}

export function setAutopilot(db: Db, patch: Partial<Autopilot>): Autopilot {
  const next = AutopilotSchema.parse({...autopilot(db), ...patch, updatedAt: nowIso()});
  db.setSetting('autopilot', next);
  db.event('control', `Autopilote ${next.enabled ? 'activé' : 'désactivé'}`, {data: next});
  return next;
}

/** Money already spent on paid providers today and this month (recorded provider calls, never estimated). */
export function spent(db: Db, now = new Date()): {day: number; month: number} {
  const day = now.toISOString().slice(0, 10);
  const month = now.toISOString().slice(0, 7);
  const q = (prefix: string) => db.get<{s: number | null}>('SELECT SUM(cost_eur) AS s FROM provider_calls WHERE substr(at, 1, ?) = ?', prefix.length, prefix)?.s ?? 0;
  return {day: q(day), month: q(month)};
}

/** Videos created by the machine today and this month (any status but rejected), for the generation caps. */
export function generations(db: Db, now = new Date()): {day: number; month: number} {
  const day = now.toISOString().slice(0, 10);
  const month = now.toISOString().slice(0, 7);
  const q = (prefix: string) => db.get<{n: number}>("SELECT COUNT(*) AS n FROM slideshows WHERE kind = 'video' AND status != 'rejected' AND substr(created_at, 1, ?) = ?", prefix.length, prefix)?.n ?? 0;
  return {day: q(day), month: q(month)};
}

/** Room left under the generation caps. */
export function generationRoom(db: Db, ap = autopilot(db), now = new Date()): number {
  const g = generations(db, now);
  return Math.max(0, Math.min(ap.maxGenerationsPerDay - g.day, ap.maxGenerationsPerMonth - g.month));
}

/** Room left in the autopilot budget; production with a paid provider is refused when it is spent. */
export function budgetLeft(db: Db, ap = autopilot(db), now = new Date()): {day: number; month: number; ok: boolean} {
  const s = spent(db, now);
  const day = ap.budgetDailyEur - s.day;
  const month = ap.budgetMonthlyEur - s.month;
  return {day, month, ok: day >= 0 && month >= 0};
}
