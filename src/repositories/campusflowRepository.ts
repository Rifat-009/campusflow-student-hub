import {addDays, format, parseISO} from 'date-fns';
import {db, DEFAULT_SETTINGS, initializeDatabase} from '@/src/services/database/db';
import type {
  AppSettings,
  Assignment,
  AssignmentStatus,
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
import {createId, nowIso} from '@/src/utils/id';

export const campusflowRepository = {
  async init(): Promise<void> {
    await initializeDatabase();
  },

  // --- Profile ---
  async getProfile(): Promise<StudentProfile | undefined> {
    const list = await db.studentProfile.toArray();
    return list[0];
  },

  async saveProfile(
    input: Omit<StudentProfile, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<StudentProfile> {
    const existing = input.id ? await db.studentProfile.get(input.id) : await this.getProfile();
    const ts = nowIso();
    const record: StudentProfile = {
      ...input,
      id: existing?.id ?? input.id ?? 'primary_student',
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.transaction('rw', [db.studentProfile, db.semesters, db.settings], async () => {
      await db.studentProfile.put(record);
      // Ensure the student's current semester exists in semesters table
      const allSems = await db.semesters.toArray();
      const matching = allSems.find(
        (s) => s.name.trim().toLowerCase() === record.currentSemester.trim().toLowerCase(),
      );
      if (!matching) {
        const yearMatch = record.academicYear.match(/\d{4}/);
        const year = yearMatch ? Number(yearMatch[0]) : new Date().getFullYear();
        await db.semesters.put({
          id: createId('sem'),
          name: record.currentSemester,
          startDate: `${year}-01-15`,
          endDate: `${year}-05-15`,
          isCurrent: true,
          createdAt: ts,
          updatedAt: ts,
        });
      }
      const settings = (await db.settings.get('default')) ?? DEFAULT_SETTINGS;
      await db.settings.put({
        ...settings,
        defaultAttendanceTarget: record.targetAttendancePercent,
        activeGradingScaleId: record.gradingScaleId,
        updatedAt: ts,
      });
    });
    return record;
  },

  // --- Settings ---
  async getSettings(): Promise<AppSettings> {
    await initializeDatabase();
    return (await db.settings.get('default')) ?? DEFAULT_SETTINGS;
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
    const updated: AppSettings = {
      ...current,
      ...patch,
      id: 'default',
      notifications: {
        ...current.notifications,
        ...(patch.notifications ?? {}),
      },
      healthScoreWeights: {
        ...current.healthScoreWeights,
        ...(patch.healthScoreWeights ?? {}),
      },
      updatedAt: nowIso(),
    };
    await db.settings.put(updated);
    return updated;
  },

  // --- Semesters ---
  async listSemesters(): Promise<Semester[]> {
    return db.semesters.orderBy('startDate').toArray();
  },

  async createSemester(
    input: Omit<Semester, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Semester> {
    const ts = nowIso();
    const record: Semester = {
      ...input,
      id: createId('sem'),
      createdAt: ts,
      updatedAt: ts,
    };
    await db.transaction('rw', db.semesters, async () => {
      if (record.isCurrent) {
        const all = await db.semesters.toArray();
        for (const sem of all) {
          if (sem.isCurrent) {
            await db.semesters.update(sem.id, {isCurrent: false, updatedAt: ts});
          }
        }
      }
      await db.semesters.put(record);
    });
    return record;
  },

  async updateSemester(id: string, patch: Partial<Semester>): Promise<void> {
    const ts = nowIso();
    await db.transaction('rw', db.semesters, async () => {
      if (patch.isCurrent) {
        const all = await db.semesters.toArray();
        for (const sem of all) {
          if (sem.id !== id && sem.isCurrent) {
            await db.semesters.update(sem.id, {isCurrent: false, updatedAt: ts});
          }
        }
      }
      await db.semesters.update(id, {...patch, updatedAt: ts});
    });
  },

  async deleteSemester(id: string): Promise<void> {
    await db.transaction('rw', [db.semesters, db.grades], async () => {
      await db.grades.where('semesterId').equals(id).delete();
      await db.semesters.delete(id);
    });
  },

  // --- Courses ---
  async listCourses(): Promise<Course[]> {
    return db.courses.orderBy('createdAt').toArray();
  },

  async getCourse(id: string): Promise<Course | undefined> {
    return db.courses.get(id);
  },

  async saveCourse(
    input: Omit<Course, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<Course> {
    const ts = nowIso();
    const existing = input.id ? await db.courses.get(input.id) : undefined;
    const record: Course = {
      ...input,
      id: existing?.id ?? input.id ?? createId('crs'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.courses.put(record);
    return record;
  },

  async deleteCourse(courseId: string): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.courses,
        db.classSessions,
        db.assignments,
        db.exams,
        db.notes,
        db.calendarEvents,
        db.studySessions,
        db.grades,
      ],
      async () => {
        await db.classSessions.where('courseId').equals(courseId).delete();
        await db.calendarEvents.where('courseId').equals(courseId).delete();
        await db.exams.where('courseId').equals(courseId).delete();
        // Detach assignments, notes, studySessions, grades instead of erasing student work silently
        await db.assignments.where('courseId').equals(courseId).modify({courseId: undefined});
        await db.notes.where('courseId').equals(courseId).modify({courseId: undefined});
        await db.studySessions.where('courseId').equals(courseId).modify({courseId: undefined});
        await db.grades.where('courseId').equals(courseId).modify({courseId: undefined});
        await db.courses.delete(courseId);
      },
    );
  },

  // --- Class Sessions (Attendance) ---
  async listClassSessions(courseId?: string): Promise<ClassSession[]> {
    if (courseId) {
      return db.classSessions.where('courseId').equals(courseId).toArray();
    }
    return db.classSessions.toArray();
  },

  async saveClassSession(
    input: Omit<ClassSession, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<ClassSession> {
    const ts = nowIso();
    const existing = input.id ? await db.classSessions.get(input.id) : undefined;
    const record: ClassSession = {
      ...input,
      id: existing?.id ?? input.id ?? createId('att'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.classSessions.put(record);
    return record;
  },

  async deleteClassSession(id: string): Promise<void> {
    await db.classSessions.delete(id);
  },

  // --- Assignments ---
  async listAssignments(): Promise<Assignment[]> {
    return db.assignments.orderBy('dueDate').toArray();
  },

  async saveAssignment(
    input: Omit<Assignment, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<Assignment> {
    const ts = nowIso();
    const existing = input.id ? await db.assignments.get(input.id) : undefined;
    const completedAt =
      input.status === 'completed' || input.status === 'submitted'
        ? existing?.completedAt ?? ts
        : undefined;
    const record: Assignment = {
      ...input,
      id: existing?.id ?? input.id ?? createId('tsk'),
      completedAt,
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.assignments.put(record);
    return record;
  },

  async updateAssignmentStatus(id: string, status: AssignmentStatus): Promise<void> {
    const ts = nowIso();
    const completedAt = status === 'completed' || status === 'submitted' ? ts : undefined;
    await db.assignments.update(id, {status, completedAt, updatedAt: ts});
  },

  async deleteAssignment(id: string): Promise<void> {
    await db.assignments.delete(id);
  },

  // --- Exams ---
  async listExams(): Promise<Exam[]> {
    return db.exams.orderBy('date').toArray();
  },

  async saveExam(input: Omit<Exam, 'id' | 'createdAt' | 'updatedAt'> & {id?: string}): Promise<Exam> {
    const ts = nowIso();
    const existing = input.id ? await db.exams.get(input.id) : undefined;
    const record: Exam = {
      ...input,
      id: existing?.id ?? input.id ?? createId('exm'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.exams.put(record);
    return record;
  },

  async deleteExam(id: string): Promise<void> {
    await db.exams.delete(id);
  },

  // --- Grades ---
  async listGrades(): Promise<GradeRecord[]> {
    return db.grades.orderBy('createdAt').toArray();
  },

  async saveGrade(
    input: Omit<GradeRecord, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<GradeRecord> {
    const ts = nowIso();
    const existing = input.id ? await db.grades.get(input.id) : undefined;
    const record: GradeRecord = {
      ...input,
      id: existing?.id ?? input.id ?? createId('grd'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.grades.put(record);
    return record;
  },

  async deleteGrade(id: string): Promise<void> {
    await db.grades.delete(id);
  },

  // --- Study Sessions ---
  async listStudySessions(): Promise<StudySession[]> {
    return db.studySessions.orderBy('startedAt').reverse().toArray();
  },

  async saveStudySession(
    input: Omit<StudySession, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<StudySession> {
    const ts = nowIso();
    const record: StudySession = {
      ...input,
      id: input.id ?? createId('stu'),
      createdAt: ts,
      updatedAt: ts,
    };
    await db.studySessions.put(record);
    return record;
  },

  async deleteStudySession(id: string): Promise<void> {
    await db.studySessions.delete(id);
  },

  // --- Notes ---
  async listNotes(): Promise<Note[]> {
    return db.notes.orderBy('updatedAt').reverse().toArray();
  },

  async saveNote(
    input: Omit<Note, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<Note> {
    const ts = nowIso();
    const existing = input.id ? await db.notes.get(input.id) : undefined;
    const record: Note = {
      ...input,
      id: existing?.id ?? input.id ?? createId('nte'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.notes.put(record);
    return record;
  },

  async deleteNote(id: string): Promise<void> {
    await db.notes.delete(id);
  },

  // --- Calendar Events ---
  async listCalendarEvents(): Promise<CalendarEvent[]> {
    return db.calendarEvents.orderBy('date').toArray();
  },

  async saveCalendarEvent(
    input: Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<CalendarEvent> {
    const ts = nowIso();
    const existing = input.id ? await db.calendarEvents.get(input.id) : undefined;
    const record: CalendarEvent = {
      ...input,
      id: existing?.id ?? input.id ?? createId('evt'),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.calendarEvents.put(record);
    return record;
  },

  async deleteCalendarEvent(id: string): Promise<void> {
    await db.calendarEvents.delete(id);
  },

  /**
   * Generates recurring weekly class sessions into calendarEvents for a date window
   * without duplicating existing occurrences (keyed by recurrenceKey).
   */
  async syncCourseScheduleToCalendar(
    course: Course,
    startDateStr: string,
    endDateStr: string,
  ): Promise<number> {
    if (course.weeklySchedule.length === 0) return 0;
    const start = parseISO(startDateStr);
    const end = parseISO(endDateStr);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;

    let addedCount = 0;
    const ts = nowIso();

    await db.transaction('rw', db.calendarEvents, async () => {
      const existingEvents = await db.calendarEvents.where('courseId').equals(course.id).toArray();
      const existingKeys = new Set(
        existingEvents.map((e) => e.recurrenceKey).filter((k): k is string => Boolean(k)),
      );

      let cursor = start;
      while (cursor <= end) {
        const dow = cursor.getDay();
        const dateKey = format(cursor, 'yyyy-MM-dd');
        for (const slot of course.weeklySchedule) {
          if (slot.dayOfWeek === dow) {
            const recurrenceKey = `course_${course.id}_${slot.id}_${dateKey}`;
            if (!existingKeys.has(recurrenceKey)) {
              await db.calendarEvents.put({
                id: createId('evt'),
                title: `${course.code}: ${course.title}`,
                category: 'class',
                courseId: course.id,
                date: dateKey,
                startTime: slot.startTime,
                endTime: slot.endTime,
                location: slot.location,
                recurrenceKey,
                sourceRefId: course.id,
                createdAt: ts,
                updatedAt: ts,
              });
              existingKeys.add(recurrenceKey);
              addedCount += 1;
            }
          }
        }
        cursor = addDays(cursor, 1);
      }
    });

    return addedCount;
  },

  // --- Learning Resources ---
  async listLearningResources(): Promise<LearningResource[]> {
    return db.learningResources.orderBy('savedAt').reverse().toArray();
  },

  async saveLearningResource(
    input: Omit<LearningResource, 'id' | 'savedAt' | 'createdAt' | 'updatedAt'> & {id?: string},
  ): Promise<LearningResource> {
    const ts = nowIso();
    const existing = await db.learningResources
      .where('externalId')
      .equals(input.externalId)
      .first();
    const record: LearningResource = {
      ...input,
      id: existing?.id ?? input.id ?? createId('res'),
      savedAt: existing?.savedAt ?? ts,
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    };
    await db.learningResources.put(record);
    return record;
  },

  async deleteLearningResource(id: string): Promise<void> {
    await db.learningResources.delete(id);
  },

  // --- Clear All Data ---
  async clearAllData(): Promise<void> {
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
        await db.settings.put({...DEFAULT_SETTINGS, updatedAt: nowIso()});
      },
    );
  },
};
