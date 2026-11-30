import Database from 'better-sqlite3'
import { app } from 'electron'
import path from 'node:path'
import type { Job, Preset, Plugin } from '../shared/types'
import { defaultPresets } from '../shared/catalog'
let db: Database.Database
export function initDb(): void {
  db = new Database(path.join(app.getPath('userData'), 'genie.db'))
  db.pragma('journal_mode = WAL')
  db.exec('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, data TEXT NOT NULL);')
  for (const job of getJobs()) if (job.status === 'running' || job.status === 'queued') saveJob({ ...job, status: 'failed', error: 'Genie closed before this job finished. You can retry it.', finishedAt: Date.now() })
}
export function saveJob(job: Job): void { db.prepare('INSERT OR REPLACE INTO jobs (id, created, data) VALUES (?, ?, ?)').run(job.id, job.createdAt, JSON.stringify(job)) }
export function getJobs(): Job[] { return (db.prepare('SELECT data FROM jobs ORDER BY created DESC LIMIT 500').all() as { data: string }[]).map(row => JSON.parse(row.data)) }
export function clearHistory(): void { db.prepare("DELETE FROM jobs WHERE json_extract(data, '$.status') IN ('completed', 'failed', 'cancelled')").run() }
function getConfig<T>(key: string, fallback: T): T { const row = db.prepare('SELECT data FROM config WHERE key = ?').get(key) as { data: string } | undefined; return row ? JSON.parse(row.data) : fallback }
function setConfig(key: string, data: unknown): void { db.prepare('INSERT OR REPLACE INTO config (key, data) VALUES (?, ?)').run(key, JSON.stringify(data)) }
export const getPresets = (): Preset[] => getConfig('presets', defaultPresets)
export const savePresets = (presets: Preset[]): void => setConfig('presets', presets)
export const getPlugins = (): Plugin[] => getConfig('plugins', [])
export const savePlugins = (plugins: Plugin[]): void => setConfig('plugins', plugins)
export function closeDb(): void { db?.close() }
