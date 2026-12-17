import {differenceInCalendarDays, differenceInHours, parseISO, startOfDay} from 'date-fns';
import type {
  AppSettings,
  Assignment,
  ClassSession,
  Course,
  Exam,
  StudySession,
} from '@/src/types/domain';
import {calculateAttendanceStats} from '@/src/services/calculations/attendance';
import {getTodayStudyMinutes, isAssignmentOverdue} from '@/src/services/calculations/analytics';

export interface AppNotificationItem {
  id: string;
  title: string;
  detail: string;
  severity: 'danger' | 'warning' | 'info';
  route: string;
}

export function deriveInAppNotifications(params: {
  assignments: Assignment[];
  exams: Exam[];
  courses: Course[];
  classSessions: ClassSession[];
  studySessions: StudySession[];
  settings: AppSettings;
  referenceDate?: Date;
}): AppNotificationItem[] {
  const ref = params.referenceDate ?? new Date();
  const prefs = params.settings.notifications;
  const items: AppNotificationItem[] = [];

  if (prefs.enableDueReminders) {
    for (const a of params.assignments) {
      if (a.status === 'completed' || a.status === 'submitted') continue;
      if (isAssignmentOverdue(a, ref)) {
        items.push({
          id: `notif_overdue_${a.id}`,
          title: `Overdue: ${a.title}`,
          detail: `Due date (${a.dueDate}) has passed.`,
          severity: 'danger',
          route: '/tasks',
        });
        continue;
      }
      const due = parseISO(a.dueDate);
      if (!Number.isNaN(due.getTime())) {
        const hoursLeft = differenceInHours(due, ref);
        if (hoursLeft >= 0 && hoursLeft <= prefs.dueSoonHours) {
          items.push({
            id: `notif_due_${a.id}`,
            title: `Due soon: ${a.title}`,
            detail: hoursLeft <= 24 ? `Due within ${Math.max(1, hoursLeft)}h` : `Due on ${a.dueDate.slice(0, 10)}`,
            severity: 'warning',
            route: '/tasks',
          });
        }
      }
    }

    for (const exam of params.exams) {
      const d = parseISO(exam.date);
      if (Number.isNaN(d.getTime())) continue;
      const daysLeft = differenceInCalendarDays(d, startOfDay(ref));
      if (daysLeft >= 0 && daysLeft <= 3) {
        items.push({
          id: `notif_exam_${exam.id}`,
          title: `Upcoming exam: ${exam.title}`,
          detail: daysLeft === 0 ? `Today at ${exam.startTime}` : `In ${daysLeft} day(s) on ${exam.date}`,
          severity: daysLeft === 0 ? 'danger' : 'warning',
          route: '/planner',
        });
      }
    }
  }

  if (prefs.enableAttendanceAlerts) {
    for (const c of params.courses.filter((course) => course.status === 'active')) {
      const sessions = params.classSessions.filter((s) => s.courseId === c.id);
      if (sessions.length === 0) continue;
      const target = c.targetAttendancePercent ?? params.settings.defaultAttendanceTarget;
      const stats = calculateAttendanceStats(sessions, params.settings.excusedAttendancePolicy, target);
      if (stats.percentage !== null && stats.percentage < target) {
        items.push({
          id: `notif_att_${c.id}`,
          title: `Attendance alert: ${c.code}`,
          detail: `${stats.percentage}% is below your ${target}% target.`,
          severity: 'warning',
          route: '/attendance',
        });
      }
    }
  }

  if (prefs.enableStudyGoalAlerts) {
    const todayMins = getTodayStudyMinutes(params.studySessions, ref);
    if (params.settings.dailyStudyGoalMinutes > 0 && todayMins < params.settings.dailyStudyGoalMinutes) {
      items.push({
        id: 'notif_study_goal',
        title: 'Daily study goal in progress',
        detail: `${todayMins}/${params.settings.dailyStudyGoalMinutes} minutes completed today.`,
        severity: 'info',
        route: '/focus',
      });
    }
  }

  return items;
}
