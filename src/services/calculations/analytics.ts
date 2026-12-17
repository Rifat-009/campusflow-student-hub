import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  parseISO,
  startOfDay,
  startOfWeek,
  subDays,
} from 'date-fns';
import type {
  AppSettings,
  Assignment,
  ClassSession,
  Course,
  Exam,
  GradeRecord,
  StudySession,
} from '@/src/types/domain';
import {calculateAttendanceStats} from './attendance';
import {calculateCumulativeCgpa} from './gpa';

export interface PriorityItem {
  id: string;
  title: string;
  type: 'assignment' | 'exam' | 'attendance' | 'study_goal';
  urgencyScore: number;
  severity: 'danger' | 'warning' | 'info';
  reason: string;
  actionRoute: string;
  courseCode?: string;
}

export interface HealthScoreBreakdown {
  overallScore: number | null;
  availableComponents: number;
  components: {
    key: 'attendance' | 'assignments' | 'studyConsistency' | 'academics';
    label: string;
    score: number | null;
    weight: number;
    detail: string;
  }[];
  formulaSummary: string;
}

export interface StudentInsight {
  id: string;
  severity: 'positive' | 'warning' | 'neutral';
  title: string;
  description: string;
  route: string;
}

export function isAssignmentOverdue(assignment: Assignment, referenceDate = new Date()): boolean {
  if (assignment.status === 'completed' || assignment.status === 'submitted') return false;
  const due = parseISO(assignment.dueDate);
  if (Number.isNaN(due.getTime())) return false;
  // If dueDate has no time (YYYY-MM-DD), treat end of that day as deadline
  if (assignment.dueDate.length === 10) {
    return isBefore(due, startOfDay(referenceDate));
  }
  return isBefore(due, referenceDate);
}

export function getRemainingDaysLabel(dueDateStr: string, referenceDate = new Date()): string {
  const due = parseISO(dueDateStr);
  if (Number.isNaN(due.getTime())) return 'Invalid date';
  const diff = differenceInCalendarDays(due, startOfDay(referenceDate));
  if (diff < 0) {
    const overdueDays = Math.abs(diff);
    return `${overdueDays}d overdue`;
  }
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  return `${diff}d remaining`;
}

export function aggregateStudyMinutesByDay(
  sessions: StudySession[],
  days = 7,
  referenceDate = new Date(),
): {date: string; label: string; minutes: number}[] {
  const end = startOfDay(referenceDate);
  const start = subDays(end, days - 1);
  const intervalDays = eachDayOfInterval({start, end});

  return intervalDays.map((day) => {
    const dateKey = format(day, 'yyyy-MM-dd');
    const totalSeconds = sessions
      .filter((s) => s.mode !== 'short_break' && s.mode !== 'long_break')
      .filter((s) => {
        const started = parseISO(s.startedAt);
        return !Number.isNaN(started.getTime()) && isSameDay(started, day);
      })
      .reduce((acc, s) => acc + s.durationSeconds, 0);

    return {
      date: dateKey,
      label: format(day, days <= 7 ? 'EEE' : 'MMM d'),
      minutes: Math.round(totalSeconds / 60),
    };
  });
}

export function getWeeklyStudyHours(sessions: StudySession[], referenceDate = new Date()): number {
  const weekStart = startOfWeek(referenceDate, {weekStartsOn: 1});
  const weekEnd = endOfWeek(referenceDate, {weekStartsOn: 1});

  const totalSeconds = sessions
    .filter((s) => s.mode !== 'short_break' && s.mode !== 'long_break')
    .filter((s) => {
      const started = parseISO(s.startedAt);
      if (Number.isNaN(started.getTime())) return false;
      return !isBefore(started, weekStart) && !isAfter(started, weekEnd);
    })
    .reduce((acc, s) => acc + s.durationSeconds, 0);

  return Number((totalSeconds / 3600).toFixed(1));
}

export function getTodayStudyMinutes(sessions: StudySession[], referenceDate = new Date()): number {
  const totalSeconds = sessions
    .filter((s) => s.mode !== 'short_break' && s.mode !== 'long_break')
    .filter((s) => {
      const started = parseISO(s.startedAt);
      return !Number.isNaN(started.getTime()) && isSameDay(started, referenceDate);
    })
    .reduce((acc, s) => acc + s.durationSeconds, 0);

  return Math.round(totalSeconds / 60);
}

export function computeDailyPriorities(params: {
  assignments: Assignment[];
  exams: Exam[];
  courses: Course[];
  classSessions: ClassSession[];
  studySessions: StudySession[];
  settings: AppSettings;
  referenceDate?: Date;
}): PriorityItem[] {
  const ref = params.referenceDate ?? new Date();
  const courseMap = new Map(params.courses.map((c) => [c.id, c]));
  const items: PriorityItem[] = [];

  for (const a of params.assignments) {
    if (a.status === 'completed' || a.status === 'submitted') continue;
    const due = parseISO(a.dueDate);
    if (Number.isNaN(due.getTime())) continue;
    const daysLeft = differenceInCalendarDays(due, startOfDay(ref));
    const course = a.courseId ? courseMap.get(a.courseId) : undefined;

    if (daysLeft < 0) {
      items.push({
        id: `assign_${a.id}`,
        title: a.title,
        type: 'assignment',
        urgencyScore: 100 + Math.min(20, Math.abs(daysLeft)),
        severity: 'danger',
        reason: `Overdue by ${Math.abs(daysLeft)} ${Math.abs(daysLeft) === 1 ? 'day' : 'days'} (${a.priority} priority).`,
        actionRoute: '/tasks',
        courseCode: course?.code,
      });
    } else if (daysLeft <= 3) {
      const priorityBoost = a.priority === 'urgent' ? 15 : a.priority === 'high' ? 10 : 0;
      items.push({
        id: `assign_${a.id}`,
        title: a.title,
        type: 'assignment',
        urgencyScore: 80 + (3 - daysLeft) * 5 + priorityBoost,
        severity: daysLeft <= 1 ? 'danger' : 'warning',
        reason:
          daysLeft === 0
            ? `Due today with ${a.priority} priority.`
            : `Due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} (${a.priority} priority).`,
        actionRoute: '/tasks',
        courseCode: course?.code,
      });
    }
  }

  for (const exam of params.exams) {
    const examDate = parseISO(exam.date);
    if (Number.isNaN(examDate.getTime())) continue;
    const daysLeft = differenceInCalendarDays(examDate, startOfDay(ref));
    if (daysLeft >= 0 && daysLeft <= 7) {
      const course = exam.courseId ? courseMap.get(exam.courseId) : undefined;
      items.push({
        id: `exam_${exam.id}`,
        title: exam.title,
        type: 'exam',
        urgencyScore: 85 + (7 - daysLeft) * 3,
        severity: daysLeft <= 2 ? 'danger' : 'warning',
        reason:
          daysLeft === 0
            ? `Exam scheduled today at ${exam.startTime}.`
            : `Exam in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}${exam.weightPercent ? ` (${exam.weightPercent}% weight)` : ''}.`,
        actionRoute: '/planner',
        courseCode: course?.code,
      });
    }
  }

  for (const course of params.courses.filter((c) => c.status === 'active')) {
    const sessions = params.classSessions.filter((s) => s.courseId === course.id);
    if (sessions.length === 0) continue;
    const target = course.targetAttendancePercent ?? params.settings.defaultAttendanceTarget;
    const stats = calculateAttendanceStats(sessions, params.settings.excusedAttendancePolicy, target);
    if (stats.percentage !== null && stats.percentage < target) {
      items.push({
        id: `att_${course.id}`,
        title: `${course.code} attendance recovery`,
        type: 'attendance',
        urgencyScore: 70 + Math.round(target - stats.percentage),
        severity: stats.percentage < target - 10 ? 'danger' : 'warning',
        reason: `Current attendance is ${stats.percentage}%, which is ${(target - stats.percentage).toFixed(1)}% below your ${target}% target.`,
        actionRoute: '/attendance',
        courseCode: course.code,
      });
    }
  }

  const todayMinutes = getTodayStudyMinutes(params.studySessions, ref);
  const goalMinutes = params.settings.dailyStudyGoalMinutes;
  if (goalMinutes > 0 && todayMinutes < goalMinutes) {
    const remaining = goalMinutes - todayMinutes;
    items.push({
      id: 'study_daily_goal',
      title: 'Complete daily focus target',
      type: 'study_goal',
      urgencyScore: 45,
      severity: 'info',
      reason: `${todayMinutes} of ${goalMinutes} study minutes logged today (${remaining}m remaining).`,
      actionRoute: '/focus',
    });
  }

  return items.sort((a, b) => b.urgencyScore - a.urgencyScore).slice(0, 6);
}

export function calculateSemesterHealthScore(params: {
  courses: Course[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  studySessions: StudySession[];
  grades: GradeRecord[];
  settings: AppSettings;
  referenceDate?: Date;
}): HealthScoreBreakdown {
  const ref = params.referenceDate ?? new Date();
  const weights = params.settings.healthScoreWeights;

  // 1. Attendance component
  const attStats = calculateAttendanceStats(
    params.classSessions,
    params.settings.excusedAttendancePolicy,
    params.settings.defaultAttendanceTarget,
  );
  const attendanceScore =
    attStats.percentage !== null
      ? Math.min(100, Math.round((attStats.percentage / Math.max(1, params.settings.defaultAttendanceTarget)) * 90 + (attStats.percentage >= params.settings.defaultAttendanceTarget ? 10 : 0)))
      : null;

  // 2. Assignment completion component
  const totalAssignments = params.assignments.length;
  const completedCount = params.assignments.filter(
    (a) => a.status === 'completed' || a.status === 'submitted',
  ).length;
  const overdueCount = params.assignments.filter((a) => isAssignmentOverdue(a, ref)).length;
  const assignmentScore =
    totalAssignments > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((completedCount / totalAssignments) * 100 - overdueCount * 10)),
        )
      : null;

  // 3. Study consistency (active study days in last 7 days + meeting daily goal)
  const last7Days = aggregateStudyMinutesByDay(params.studySessions, 7, ref);
  const total7DayMins = last7Days.reduce((acc, d) => acc + d.minutes, 0);
  const activeDays = last7Days.filter((d) => d.minutes >= 15).length;
  const studyScore =
    params.studySessions.length > 0
      ? Math.min(
          100,
          Math.round(
            (activeDays / 7) * 50 +
              Math.min(1, total7DayMins / Math.max(1, params.settings.dailyStudyGoalMinutes * 5)) * 50,
          ),
        )
      : null;

  // 4. Academic performance (CGPA normalized to active scale max)
  const activeScale =
    params.settings.gradingScales.find((s) => s.id === params.settings.activeGradingScaleId) ??
    params.settings.gradingScales[0];
  const cgpaSummary = calculateCumulativeCgpa(params.grades, params.settings.retakePolicy);
  const academicScore =
    cgpaSummary.totalCredits > 0 && activeScale
      ? Math.min(100, Math.round((cgpaSummary.gpa / activeScale.maxPoints) * 100))
      : null;

  const components: HealthScoreBreakdown['components'] = [
    {
      key: 'attendance',
      label: 'Attendance Standing',
      score: attendanceScore,
      weight: weights.attendance,
      detail:
        attStats.percentage !== null
          ? `${attStats.percentage}% vs ${params.settings.defaultAttendanceTarget}% target`
          : 'No attendance records yet',
    },
    {
      key: 'assignments',
      label: 'Assignment Completion',
      score: assignmentScore,
      weight: weights.assignments,
      detail:
        totalAssignments > 0
          ? `${completedCount}/${totalAssignments} done${overdueCount > 0 ? `, ${overdueCount} overdue` : ''}`
          : 'No assignments recorded yet',
    },
    {
      key: 'studyConsistency',
      label: 'Study Consistency',
      score: studyScore,
      weight: weights.studyConsistency,
      detail:
        params.studySessions.length > 0
          ? `${activeDays}/7 active days · ${total7DayMins}m this week`
          : 'No focus sessions logged yet',
    },
    {
      key: 'academics',
      label: 'Academic Standing',
      score: academicScore,
      weight: weights.academics,
      detail:
        cgpaSummary.totalCredits > 0 && activeScale
          ? `CGPA ${cgpaSummary.gpa.toFixed(2)} / ${activeScale.maxPoints.toFixed(2)}`
          : 'No grade records yet',
    },
  ];

  const activeComps = components.filter((c) => c.score !== null);
  const totalActiveWeight = activeComps.reduce((acc, c) => acc + c.weight, 0);
  const overallScore =
    activeComps.length > 0 && totalActiveWeight > 0
      ? Math.round(
          activeComps.reduce((acc, c) => acc + (c.score ?? 0) * c.weight, 0) / totalActiveWeight,
        )
      : null;

  return {
    overallScore,
    availableComponents: activeComps.length,
    components,
    formulaSummary: `Weighted average across available metrics (Attendance ${weights.attendance}%, Assignments ${weights.assignments}%, Study Consistency ${weights.studyConsistency}%, Academics ${weights.academics}%). Self-tracking indicator only, not an institutional assessment.`,
  };
}

export function generateRealInsights(params: {
  courses: Course[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  studySessions: StudySession[];
  settings: AppSettings;
  referenceDate?: Date;
}): StudentInsight[] {
  const ref = params.referenceDate ?? new Date();
  const insights: StudentInsight[] = [];

  // Study week-over-week comparison (real data only)
  const last14 = aggregateStudyMinutesByDay(params.studySessions, 14, ref);
  const prev7Mins = last14.slice(0, 7).reduce((a, d) => a + d.minutes, 0);
  const curr7Mins = last14.slice(7, 14).reduce((a, d) => a + d.minutes, 0);

  if (curr7Mins > 0 && prev7Mins > 0) {
    const pctChange = Math.round(((curr7Mins - prev7Mins) / prev7Mins) * 100);
    if (pctChange >= 15) {
      insights.push({
        id: 'study-up',
        severity: 'positive',
        title: `Study time increased by ${pctChange}% over the past 7 days`,
        description: `You logged ${(curr7Mins / 60).toFixed(1)} hours in the last 7 days compared to ${(prev7Mins / 60).toFixed(1)} hours in the prior 7 days.`,
        route: '/focus',
      });
    } else if (pctChange <= -20) {
      insights.push({
        id: 'study-down',
        severity: 'warning',
        title: `Study time dropped by ${Math.abs(pctChange)}% compared to last week`,
        description: `You logged ${(curr7Mins / 60).toFixed(1)} hours this week vs ${(prev7Mins / 60).toFixed(1)} hours previously.`,
        route: '/focus',
      });
    }
  } else if (curr7Mins > 0) {
    const activeDays = last14.slice(7, 14).filter((d) => d.minutes > 0).length;
    if (activeDays <= 2) {
      insights.push({
        id: 'study-inconsistent',
        severity: 'neutral',
        title: 'Study activity is concentrated on few days',
        description: `You studied on ${activeDays} of the last 7 days (${curr7Mins}m total). Shorter daily sessions can steady retention.`,
        route: '/focus',
      });
    }
  }

  // Courses below attendance target
  for (const course of params.courses.filter((c) => c.status === 'active')) {
    const sessions = params.classSessions.filter((s) => s.courseId === course.id);
    if (sessions.length === 0) continue;
    const target = course.targetAttendancePercent ?? params.settings.defaultAttendanceTarget;
    const stats = calculateAttendanceStats(sessions, params.settings.excusedAttendancePolicy, target);
    if (stats.percentage !== null && stats.percentage < target) {
      insights.push({
        id: `att-low-${course.id}`,
        severity: 'warning',
        title: `${course.code} is below your ${target}% attendance target`,
        description: `Currently at ${stats.percentage}% (${stats.effectivePresent}/${stats.countedClasses} counted classes). Use the Risk Simulator to plan recovery.`,
        route: '/attendance',
      });
    }
  }

  // Assignments due in next 72 hours
  const upcomingSoon = params.assignments.filter((a) => {
    if (a.status === 'completed' || a.status === 'submitted') return false;
    const d = differenceInCalendarDays(parseISO(a.dueDate), startOfDay(ref));
    return d >= 0 && d <= 3;
  });
  if (upcomingSoon.length >= 2) {
    insights.push({
      id: 'due-soon-cluster',
      severity: 'warning',
      title: `${upcomingSoon.length} assignments are due within 3 days`,
      description: `Prioritize ${upcomingSoon.slice(0, 2).map((a) => a.title).join(' and ')} to avoid last-minute overlap.`,
      route: '/tasks',
    });
  }

  // Overdue warning
  const overdue = params.assignments.filter((a) => isAssignmentOverdue(a, ref));
  if (overdue.length > 0) {
    insights.push({
      id: 'overdue-tasks',
      severity: 'warning',
      title: `${overdue.length} overdue ${overdue.length === 1 ? 'assignment' : 'assignments'} need attention`,
      description: `Review your task list to submit or reschedule ${overdue[0].title}.`,
      route: '/tasks',
    });
  }

  return insights;
}
