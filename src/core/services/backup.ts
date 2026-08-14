// src/core/services/backup.ts
//
// Getting the shop's data OFF the tablet, and back on.
//
// WHY THIS EXISTS
// ---------------
// One tablet, no cloud, no automatic backup (`allowBackup="false"`), and every
// bill the business has ever issued. A cracked screen, a lost tablet or one
// mistaken uninstall loses all of it — that was true of the old app too. An
// update preserves the data; nothing else does.
//
// So: a backup is a single JSON file the shop can send to themselves on WhatsApp,
// and a restore reads it back. Plain JSON on purpose — it is readable, it can be
// inspected years later without this app, and it does not depend on the SQLite
// schema staying the same.
//
// RESTORE IS ADDITIVE, NEVER DESTRUCTIVE. It merges into whatever is already
// there, matching on stable ids, so restoring the wrong file cannot wipe a day's
// billing. Rows already present are left alone.

import RNFS from 'react-native-fs';

import { getDb } from '../db';
import { SCHEMA_VERSION } from '../db/schema';
import type { Scalar } from '@op-engineering/op-sqlite';

/** Bumped only if the FILE shape changes, independently of the database schema. */
export const BACKUP_FORMAT = 1;

/** Tables carried in a backup, in an order that satisfies the foreign keys on restore. */
const TABLES = [
  'customers',
  'bills',
  'bill_items',
  'payments',
  'vehicle_trips',
  'vehicle_expenses',
  'settings',
] as const;

type TableName = (typeof TABLES)[number];
type Row = Record<string, Scalar>;

export type BackupFile = {
  format: number;
  schemaVersion: number;
  /** ISO timestamp, for the filename and the restore confirmation. */
  createdAt: string;
  app: string;
  tables: Record<string, Row[]>;
};

export type BackupSummary = {
  filePath: string;
  fileName: string;
  /** Row counts per table, for the confirmation message. */
  counts: Record<string, number>;
  bytes: number;
};

function stamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}${pad(date.getMinutes())}`
  );
}

/** Where backups are written — the app's own external directory, no permission needed. */
export function backupDirectory(): string {
  return `${RNFS.ExternalDirectoryPath}/Backups`;
}

/**
 * Write every table to a JSON file and return where it landed.
 *
 * The caller shares it; this only produces the file, so a failed share never
 * loses the backup.
 */
export async function createBackup(): Promise<BackupSummary> {
  const db = getDb();
  const tables: Record<string, Row[]> = {};
  const counts: Record<string, number> = {};

  for (const table of TABLES) {
    const result = await db.execute(`SELECT * FROM ${table}`);
    const rows = result.rows as Row[];
    tables[table] = rows;
    counts[table] = rows.length;
  }

  const payload: BackupFile = {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    app: 'Moira TMT Billing',
    tables,
  };

  const dir = backupDirectory();
  await RNFS.mkdir(dir);

  const fileName = `Billing_backup_${stamp(new Date())}.json`;
  const filePath = `${dir}/${fileName}`;
  const contents = JSON.stringify(payload);

  await RNFS.writeFile(filePath, contents, 'utf8');

  return { filePath, fileName, counts, bytes: contents.length };
}

/** Backups already on this device, newest first. */
export async function listBackups(): Promise<Array<{ name: string; path: string; mtime: number }>> {
  const dir = backupDirectory();
  try {
    if (!(await RNFS.exists(dir))) return [];
    const files = await RNFS.readDir(dir);
    return files
      .filter(file => file.isFile() && file.name.endsWith('.json'))
      .map(file => ({ name: file.name, path: file.path, mtime: file.mtime?.getTime() ?? 0 }))
      .sort((a, b) => b.mtime - a.mtime);
  } catch (err) {
    console.warn('[backup] could not list backups:', err);
    return [];
  }
}

export type RestoreSummary = {
  /** Rows actually inserted, per table. */
  inserted: Record<string, number>;
  /** Rows skipped because that id was already present. */
  skipped: number;
  createdAt: string;
};

function parseBackup(contents: string): BackupFile {
  const parsed: unknown = JSON.parse(contents);
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error('That file is not a backup.');
  }

  const file = parsed as Partial<BackupFile>;
  if (typeof file.format !== 'number' || file.tables === undefined) {
    throw new Error('That file is not a backup of this app.');
  }
  if (file.format > BACKUP_FORMAT) {
    throw new Error('That backup was made by a newer version of the app.');
  }
  return file as BackupFile;
}

/**
 * Merge a backup into the current database.
 *
 * `INSERT OR IGNORE` on the primary key, inside one transaction: existing rows
 * win, missing rows are added, and nothing is ever deleted or overwritten. That
 * makes restoring safe to attempt even when you are not sure the file is the
 * right one — the worst case is that nothing changes.
 */
export async function restoreBackup(filePath: string): Promise<RestoreSummary> {
  const contents = await RNFS.readFile(filePath, 'utf8');
  const file = parseBackup(contents);

  const db = getDb();
  const inserted: Record<string, number> = {};
  let skipped = 0;

  await db.transaction(async tx => {
    for (const table of TABLES) {
      const rows = file.tables[table];
      if (!Array.isArray(rows) || rows.length === 0) {
        inserted[table] = 0;
        continue;
      }

      let count = 0;
      for (const row of rows) {
        const columns = Object.keys(row);
        if (columns.length === 0) continue;

        const placeholders = columns.map(() => '?').join(', ');
        const values = columns.map(column => row[column]);

        const result = await tx.execute(
          `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
          values,
        );

        if (result.rowsAffected > 0) count++;
        else skipped++;
      }
      inserted[table] = count;
    }
  });

  return { inserted, skipped, createdAt: file.createdAt ?? 'unknown' };
}
