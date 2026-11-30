import type {Db} from './db.js';
import {nowIso, parseJson} from './util.js';

/**
 * Alerts of the autopilot: every agent error, failed production, refused publication, spent budget or reached
 * limit raises one line here (never a silent failure). They are listed on the dashboard and in the morning summary
 * until someone acknowledges them; the same message is not repeated while an identical one is still open.
 */

export type AlertLevel = 'erreur' | 'attention' | 'info';

export function raiseAlert(db: Db, a: {level: AlertLevel; source: string; message: string; ref?: string | null; data?: unknown}): number | null {
  try {
    const open = db.get<{id: number}>('SELECT id FROM alerts WHERE acknowledged_at IS NULL AND source = ? AND message = ? AND COALESCE(ref, \'\') = ?', a.source, a.message, a.ref ?? '');
    if (open) return open.id;
    const r = db.run('INSERT INTO alerts (at, level, source, message, ref, data_json) VALUES (?, ?, ?, ?, ?, ?)', nowIso(), a.level, a.source, a.message.slice(0, 1000), a.ref ?? null, a.data === undefined ? null : JSON.stringify(a.data));
    return Number(r.lastInsertRowid);
  } catch {
    // Database from before the alerts table: the error stays in the journal.
    return null;
  }
}

export function openAlerts(db: Db, limit = 50) {
  try {
    return db.all('SELECT * FROM alerts WHERE acknowledged_at IS NULL ORDER BY id DESC LIMIT ?', limit).map((r) => ({...r, data: parseJson(r.data_json, null)}));
  } catch {
    return [];
  }
}

export function allAlerts(db: Db, limit = 200) {
  return db.all('SELECT * FROM alerts ORDER BY id DESC LIMIT ?', limit).map((r) => ({...r, data: parseJson(r.data_json, null)}));
}

export function ackAlerts(db: Db, which: number | 'all'): number {
  return which === 'all' ? db.run('UPDATE alerts SET acknowledged_at = ? WHERE acknowledged_at IS NULL', nowIso()).changes : db.run('UPDATE alerts SET acknowledged_at = ? WHERE id = ? AND acknowledged_at IS NULL', nowIso(), which).changes;
}
