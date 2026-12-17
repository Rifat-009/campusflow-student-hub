import {backupFileSchema} from '@/src/schemas/validation';
import {db, DEFAULT_SETTINGS} from '@/src/services/database/db';
import type {BackupData} from '@/src/types/domain';
import {nowIso} from '@/src/utils/id';

export const BACKUP_SCHEMA_VERSION = 1;

export type ImportConflictStrategy = 'replace_all' | 'skip_duplicates' | 'overwrite_duplicates';

export interface BackupPreviewSummary {
  schemaVersion: number;
  exportedAt: string;
  counts: {
    profiles: number;
    semesters: number;
    courses: number;
    classSessions: number;
    assignments: number;
    exams: number;
    grades: number;
    studySessions: number;
    notes: number;
    calendarEvents: number;
    learningResources: number;
  };
  duplicateIdsCount: number;
}

export async function exportBackupData(): Promise<BackupData> {
  const [
    studentProfile,
    semesters,
    courses,
    classSessions,
    assignments,
    exams,
    grades,
    studySessions,
    notes,
    calendarEvents,
    learningResources,
    settings,
  ] = await Promise.all([
    db.studentProfile.toArray(),
    db.semesters.toArray(),
    db.courses.toArray(),
    db.classSessions.toArray(),
    db.assignments.toArray(),
    db.exams.toArray(),
    db.grades.toArray(),
    db.studySessions.toArray(),
    db.notes.toArray(),
    db.calendarEvents.toArray(),
    db.learningResources.toArray(),
    db.settings.toArray(),
  ]);

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: nowIso(),
    appName: 'CampusFlow',
    data: {
      studentProfile,
      semesters,
      courses,
      classSessions,
      assignments,
      exams,
      grades,
      studySessions,
      notes,
      calendarEvents,
      learningResources,
      settings,
    },
  };
}

export async function validateAndPreviewBackup(rawJson: string): Promise<{
  parsed: BackupData;
  preview: BackupPreviewSummary;
}> {
  let rawObj: unknown;
  try {
    rawObj = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const result = backupFileSchema.safeParse(rawObj);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new Error(
      `Invalid CampusFlow backup schema${firstIssue ? `: ${firstIssue.path.join('.')} (${firstIssue.message})` : '.'}`,
    );
  }

  const parsed = result.data as unknown as BackupData;

  if (parsed.schemaVersion > BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Backup schema version ${parsed.schemaVersion} is newer than this app version (${BACKUP_SCHEMA_VERSION}).`,
    );
  }

  // Check duplicate IDs against existing database
  const [existingCourses, existingAssignments, existingNotes, existingGrades] = await Promise.all([
    db.courses.toCollection().primaryKeys(),
    db.assignments.toCollection().primaryKeys(),
    db.notes.toCollection().primaryKeys(),
    db.grades.toCollection().primaryKeys(),
  ]);

  const existingIdSet = new Set([
    ...existingCourses,
    ...existingAssignments,
    ...existingNotes,
    ...existingGrades,
  ]);

  let duplicateIdsCount = 0;
  for (const item of [
    ...parsed.data.courses,
    ...parsed.data.assignments,
    ...parsed.data.notes,
    ...parsed.data.grades,
  ]) {
    if (existingIdSet.has(item.id)) duplicateIdsCount += 1;
  }

  return {
    parsed,
    preview: {
      schemaVersion: parsed.schemaVersion,
      exportedAt: parsed.exportedAt,
      counts: {
        profiles: parsed.data.studentProfile.length,
        semesters: parsed.data.semesters.length,
        courses: parsed.data.courses.length,
        classSessions: parsed.data.classSessions.length,
        assignments: parsed.data.assignments.length,
        exams: parsed.data.exams.length,
        grades: parsed.data.grades.length,
        studySessions: parsed.data.studySessions.length,
        notes: parsed.data.notes.length,
        calendarEvents: parsed.data.calendarEvents.length,
        learningResources: parsed.data.learningResources.length,
      },
      duplicateIdsCount,
    },
  };
}

export async function importBackupData(
  parsed: BackupData,
  strategy: ImportConflictStrategy = 'overwrite_duplicates',
): Promise<{importedCount: number}> {
  const {data} = parsed;
  let importedCount = 0;

  await db.transaction(
    'rw',
    [
      db.studentProfile,
      db.semesters,
      db.courses,
      db.classSessions,
      db.assignments,
      db.exams,
      db.grades,
      db.studySessions,
      db.notes,
      db.calendarEvents,
      db.learningResources,
      db.settings,
    ],
    async () => {
      if (strategy === 'replace_all') {
        await Promise.all([
          db.studentProfile.clear(),
          db.semesters.clear(),
          db.courses.clear(),
          db.classSessions.clear(),
          db.assignments.clear(),
          db.exams.clear(),
          db.grades.clear(),
          db.studySessions.clear(),
          db.notes.clear(),
          db.calendarEvents.clear(),
          db.learningResources.clear(),
          db.settings.clear(),
        ]);
      }

      const upsertTable = async <T extends {id: string}>(
        table: import('dexie').Table<T, string>,
        items: T[],
      ) => {
        if (!items || items.length === 0) return;
        if (strategy === 'skip_duplicates') {
          const existingKeys = new Set(await table.toCollection().primaryKeys());
          const filtered = items.filter((item) => item.id && !existingKeys.has(item.id));
          if (filtered.length > 0) {
            await table.bulkPut(filtered);
            importedCount += filtered.length;
          }
        } else {
          await table.bulkPut(items);
          importedCount += items.length;
        }
      };

      await upsertTable(db.studentProfile, data.studentProfile);
      await upsertTable(db.semesters, data.semesters);
      await upsertTable(db.courses, data.courses);
      await upsertTable(db.classSessions, data.classSessions);
      await upsertTable(db.assignments, data.assignments);
      await upsertTable(db.exams, data.exams);
      await upsertTable(db.grades, data.grades);
      await upsertTable(db.studySessions, data.studySessions);
      await upsertTable(db.notes, data.notes);
      await upsertTable(db.calendarEvents, data.calendarEvents);
      await upsertTable(db.learningResources, data.learningResources ?? []);

      if (data.settings.length > 0) {
        await db.settings.put({...DEFAULT_SETTINGS, ...data.settings[0], id: 'default'});
      } else {
        const current = await db.settings.get('default');
        if (!current) {
          await db.settings.put({...DEFAULT_SETTINGS, updatedAt: nowIso()});
        }
      }
    },
  );

  return {importedCount};
}
