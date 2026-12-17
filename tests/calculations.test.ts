import {describe, expect, it} from 'vitest';
import {
  calculateCumulativeCgpa,
  calculateSemesterGpa,
  simulateGrades,
} from '@/src/services/calculations/gpa';
import {
  calculateAttendanceStats,
  simulateAttendance,
} from '@/src/services/calculations/attendance';
import {
  aggregateStudyMinutesByDay,
  calculateSemesterHealthScore,
  isAssignmentOverdue,
} from '@/src/services/calculations/analytics';
import {DEFAULT_SETTINGS} from '@/src/services/database/db';
import type {Assignment, ClassSession, Course, GradeRecord, StudySession} from '@/src/types/domain';

describe('GPA and CGPA Calculations', () => {
  const sampleGrades: GradeRecord[] = [
    {
      id: 'g1',
      semesterId: 's1',
      courseCode: 'CS101',
      courseTitle: 'Intro to CS',
      credits: 4,
      letterGrade: 'A',
      gradePoints: 4.0,
      isRetake: false,
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'g2',
      semesterId: 's1',
      courseCode: 'MATH101',
      courseTitle: 'Calculus I',
      credits: 3,
      letterGrade: 'C',
      gradePoints: 2.0,
      isRetake: false,
      createdAt: '2026-01-11T10:00:00.000Z',
      updatedAt: '2026-01-11T10:00:00.000Z',
    },
    {
      id: 'g3',
      semesterId: 's2',
      courseCode: 'MATH101',
      courseTitle: 'Calculus I',
      credits: 3,
      letterGrade: 'A',
      gradePoints: 4.0,
      isRetake: true,
      createdAt: '2026-06-11T10:00:00.000Z',
      updatedAt: '2026-06-11T10:00:00.000Z',
    },
  ];

  it('computes weighted Semester GPA accurately', () => {
    const sem1 = calculateSemesterGpa(sampleGrades.slice(0, 2));
    // (4*4.0 + 3*2.0) / 7 = 22 / 7 = 3.143
    expect(sem1.totalCredits).toBe(7);
    expect(sem1.gpa).toBe(3.143);
  });

  it('handles retake policies for Cumulative CGPA', () => {
    const replaceLowest = calculateCumulativeCgpa(sampleGrades, 'replace_lowest');
    expect(replaceLowest.totalCredits).toBe(7);
    expect(replaceLowest.gpa).toBe(4.0);
    expect(replaceLowest.excludedRecords).toHaveLength(1);

    const includeAll = calculateCumulativeCgpa(sampleGrades, 'include_all');
    expect(includeAll.totalCredits).toBe(10);
    expect(includeAll.gpa).toBe(3.4);
  });

  it('simulates hypothetical grade improvements without mutating saved records', () => {
    const base = sampleGrades.slice(0, 2);
    const sim = simulateGrades(
      base,
      [{recordId: 'g2', simulatedLetter: 'A', simulatedPoints: 4.0}],
      'replace_lowest',
    );
    expect(sim.actual.gpa).toBe(3.143);
    expect(sim.simulated.gpa).toBe(4.0);
    expect(sim.delta).toBe(0.857);
  });
});

describe('Attendance Percentages & Risk Simulator', () => {
  const makeSession = (id: string, status: ClassSession['status']): ClassSession => ({
    id,
    courseId: 'c1',
    date: '2026-10-01',
    status,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
  });

  it('handles zero classes cleanly without NaN', () => {
    const stats = calculateAttendanceStats([], 'exclude', 75);
    expect(stats.percentage).toBeNull();
    expect(stats.countedClasses).toBe(0);
    const sim = simulateAttendance(stats, 0, 0, 75);
    expect(sim.projectedPercentage).toBeNull();
    expect(sim.classesNeededToReachTarget).toBe(1);
  });

  it('applies excused class policies accurately', () => {
    const sessions = [
      makeSession('1', 'present'),
      makeSession('2', 'present'),
      makeSession('3', 'absent'),
      makeSession('4', 'excused'),
    ];
    expect(calculateAttendanceStats(sessions, 'exclude', 75).percentage).toBe(66.67);
    expect(calculateAttendanceStats(sessions, 'count_as_present', 75).percentage).toBe(75);
    expect(calculateAttendanceStats(sessions, 'count_as_absent', 75).percentage).toBe(50);
  });

  it('calculates classes needed to recover and detects impossible 100% targets', () => {
    const sessions = [
      makeSession('1', 'present'),
      makeSession('2', 'present'),
      makeSession('3', 'absent'),
    ];
    const stats = calculateAttendanceStats(sessions, 'exclude', 75);
    expect(stats.percentage).toBe(66.67);
    const sim75 = simulateAttendance(stats, 0, 0, 75);
    // (2 + x) / (3 + x) >= 0.75 => x = 1 => 3/4 = 75%
    expect(sim75.classesNeededToReachTarget).toBe(1);
    expect(sim75.isTargetImpossible).toBe(false);

    const sim100 = simulateAttendance(stats, 0, 0, 100);
    expect(sim100.isTargetImpossible).toBe(true);
    expect(sim100.classesNeededToReachTarget).toBeNull();
  });

  it('calculates max allowable future absences when above target', () => {
    const sessions = [
      makeSession('1', 'present'),
      makeSession('2', 'present'),
      makeSession('3', 'present'),
      makeSession('4', 'present'),
    ];
    const stats = calculateAttendanceStats(sessions, 'exclude', 75);
    expect(stats.percentage).toBe(100);
    const sim = simulateAttendance(stats, 0, 0, 75);
    // 4 / (4 + 1) = 80% >= 75%, 4 / (4 + 2) = 66.67% < 75% -> max 1
    expect(sim.maxAllowableFutureAbsences).toBe(1);
  });
});

describe('Study Time, Tasks & Health Score', () => {
  it('detects overdue assignments unless completed or submitted', () => {
    const ref = new Date('2026-12-17T12:00:00Z');
    const overdueTask: Assignment = {
      id: 'a1',
      title: 'Lab 1',
      dueDate: '2026-12-10',
      priority: 'high',
      status: 'todo',
      resourceLinks: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    };
    expect(isAssignmentOverdue(overdueTask, ref)).toBe(true);
    expect(isAssignmentOverdue({...overdueTask, status: 'completed'}, ref)).toBe(false);
    expect(isAssignmentOverdue({...overdueTask, status: 'submitted'}, ref)).toBe(false);
  });

  it('aggregates daily study minutes excluding breaks', () => {
    const ref = new Date('2026-12-17T12:00:00');
    const sessions: StudySession[] = [
      {
        id: 's1',
        mode: 'pomodoro',
        durationSeconds: 1500,
        startedAt: '2026-12-17T09:00:00',
        endedAt: '2026-12-17T09:25:00',
        completed: true,
        createdAt: '2026-12-17T09:25:00',
        updatedAt: '2026-12-17T09:25:00',
      },
      {
        id: 's2',
        mode: 'short_break',
        durationSeconds: 300,
        startedAt: '2026-12-17T09:25:00',
        endedAt: '2026-12-17T09:30:00',
        completed: true,
        createdAt: '2026-12-17T09:30:00',
        updatedAt: '2026-12-17T09:30:00',
      },
    ];
    const agg = aggregateStudyMinutesByDay(sessions, 7, ref);
    expect(agg[agg.length - 1].minutes).toBe(25);
  });

  it('computes Semester Health Score transparently from available records', () => {
    const courses: Course[] = [];
    const health = calculateSemesterHealthScore({
      courses,
      classSessions: [],
      assignments: [],
      studySessions: [],
      grades: [],
      settings: DEFAULT_SETTINGS,
    });
    expect(health.overallScore).toBeNull();
    expect(health.availableComponents).toBe(0);
  });
});
