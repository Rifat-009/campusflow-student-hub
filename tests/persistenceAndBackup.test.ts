import {beforeEach, describe, expect, it} from 'vitest';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {
  exportBackupData,
  importBackupData,
  validateAndPreviewBackup,
} from '@/src/services/backup/backupService';

describe('IndexedDB Persistence & Backup/Restore', () => {
  beforeEach(async () => {
    await campusflowRepository.init();
    await campusflowRepository.clearAllData();
  });

  it('persists courses, prevents duplicate recurring events, and handles JSON backup export/import', async () => {
    const sem = await campusflowRepository.createSemester({
      name: 'Fall 2026',
      startDate: '2026-09-01',
      endDate: '2026-09-14',
      isCurrent: true,
    });

    const course = await campusflowRepository.saveCourse({
      code: 'CS201',
      title: 'Algorithms',
      creditHours: 4,
      semesterId: sem.id,
      semesterName: sem.name,
      color: '#4F46E5',
      gradingScaleId: 'us-4.0',
      status: 'active',
      weeklySchedule: [
        {id: 'slot1', dayOfWeek: 2, startTime: '10:00', endTime: '11:30', location: 'Room 101'},
      ],
    });

    // First sync creates recurring events; second sync must add 0 duplicates
    const firstAdded = await campusflowRepository.syncCourseScheduleToCalendar(
      course,
      '2026-09-01',
      '2026-09-14',
    );
    const secondAdded = await campusflowRepository.syncCourseScheduleToCalendar(
      course,
      '2026-09-01',
      '2026-09-14',
    );
    expect(firstAdded).toBe(2);
    expect(secondAdded).toBe(0);

    // Export backup
    const exported = await exportBackupData();
    expect(exported.data.courses).toHaveLength(1);
    expect(exported.data.calendarEvents).toHaveLength(2);

    const rawJson = JSON.stringify(exported);
    await campusflowRepository.clearAllData();
    expect(await campusflowRepository.listCourses()).toHaveLength(0);

    // Validate & import back
    const {parsed, preview} = await validateAndPreviewBackup(rawJson);
    expect(preview.counts.courses).toBe(1);
    expect(preview.counts.calendarEvents).toBe(2);

    await importBackupData(parsed, 'replace_all');
    const restoredCourses = await campusflowRepository.listCourses();
    expect(restoredCourses).toHaveLength(1);
    expect(restoredCourses[0].code).toBe('CS201');
  });

  it('rejects malformed or invalid backup JSON', async () => {
    await expect(validateAndPreviewBackup('not-json')).rejects.toThrow(/not valid JSON/i);
    await expect(validateAndPreviewBackup('{"schemaVersion": 1}')).rejects.toThrow(
      /Invalid CampusFlow backup schema/i,
    );
  });
});
