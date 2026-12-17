import {useEffect, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db, DEFAULT_SETTINGS, initializeDatabase} from '@/src/services/database/db';

export function useCampusData() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    initializeDatabase()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err) => {
        if (active) {
          setInitError(err instanceof Error ? err.message : 'Failed to open local database.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const profiles = useLiveQuery(() => db.studentProfile.toArray(), [], []);
  const semesters = useLiveQuery(() => db.semesters.orderBy('startDate').toArray(), [], []);
  const courses = useLiveQuery(() => db.courses.orderBy('createdAt').toArray(), [], []);
  const classSessions = useLiveQuery(() => db.classSessions.toArray(), [], []);
  const assignments = useLiveQuery(() => db.assignments.orderBy('dueDate').toArray(), [], []);
  const exams = useLiveQuery(() => db.exams.orderBy('date').toArray(), [], []);
  const grades = useLiveQuery(() => db.grades.orderBy('createdAt').toArray(), [], []);
  const studySessions = useLiveQuery(() => db.studySessions.orderBy('startedAt').reverse().toArray(), [], []);
  const notes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), [], []);
  const calendarEvents = useLiveQuery(() => db.calendarEvents.orderBy('date').toArray(), [], []);
  const learningResources = useLiveQuery(() => db.learningResources.orderBy('savedAt').reverse().toArray(), [], []);
  const settingsRecord = useLiveQuery(() => db.settings.get('default'), [], DEFAULT_SETTINGS);

  return {
    ready,
    initError,
    profile: profiles[0] ?? null,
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
    settings: settingsRecord ?? DEFAULT_SETTINGS,
  };
}
