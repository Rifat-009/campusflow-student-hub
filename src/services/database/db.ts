import Dexie, {type Table} from 'dexie';
import type {
  AppSettings,
  Assignment,
  CalendarEvent,
  ClassSession,
  Course,
  Exam,
  GradeRecord,
  LearningResource,
  Note,
  Semester,
  StudentProfile,
  StudySession,
} from '@/src/types/domain';
import {DEFAULT_GRADING_SCALES} from '@/src/services/calculations/gpa';
import {nowIso} from '@/src/utils/id';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  theme: 'system',
  excusedAttendancePolicy: 'exclude',
  defaultAttendanceTarget: 75,
  dailyStudyGoalMinutes: 120,
  pomodoroMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  retakePolicy: 'replace_lowest',
  activeGradingScaleId: 'us-4.0',
  gradingScales: DEFAULT_GRADING_SCALES,
  notifications: {
    dueSoonHours: 48,
    enableDueReminders: true,
    enableAttendanceAlerts: true,
    enableStudyGoalAlerts: true,
    browserNotificationsEnabled: false,
  },
  healthScoreWeights: {
    attendance: 25,
    assignments: 25,
    studyConsistency: 25,
    academics: 25,
  },
  updatedAt: nowIso(),
};

export class CampusFlowDatabase extends Dexie {
  studentProfile!: Table<StudentProfile, string>;
  semesters!: Table<Semester, string>;
  courses!: Table<Course, string>;
  classSessions!: Table<ClassSession, string>;
  assignments!: Table<Assignment, string>;
  exams!: Table<Exam, string>;
  grades!: Table<GradeRecord, string>;
  studySessions!: Table<StudySession, string>;
  notes!: Table<Note, string>;
  calendarEvents!: Table<CalendarEvent, string>;
  learningResources!: Table<LearningResource, string>;
  settings!: Table<AppSettings, string>;

  constructor(name = 'CampusFlowDB') {
    super(name);
    this.version(1).stores({
      studentProfile: 'id, updatedAt',
      semesters: 'id, name, isCurrent, startDate',
      courses: 'id, code, semesterId, status, createdAt',
      classSessions: 'id, courseId, date, status',
      assignments: 'id, courseId, dueDate, priority, status, updatedAt',
      exams: 'id, courseId, date',
      grades: 'id, semesterId, courseId, courseCode, createdAt',
      studySessions: 'id, courseId, mode, startedAt, completed',
      notes: 'id, courseId, isFavorite, updatedAt, *tags',
      calendarEvents: 'id, category, courseId, date, recurrenceKey, sourceRefId',
      learningResources: 'id, source, externalId, courseId, savedAt',
      settings: 'id',
    });
  }
}

export const db = new CampusFlowDatabase();

let initPromise: Promise<void> | null = null;

export async function initializeDatabase(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const existingSettings = await db.settings.get('default');
        if (!existingSettings) {
          await db.settings.put({...DEFAULT_SETTINGS, updatedAt: nowIso()});
        }
      } catch (error) {
        initPromise = null;
        throw error;
      }
    })();
  }
  return initPromise;
}

export function resetDbInitFlag(): void {
  initPromise = null;
}
