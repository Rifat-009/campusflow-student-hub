import {useMemo} from 'react';
import {Link, useParams} from 'react-router-dom';
import {ArrowLeft, Edit2} from 'lucide-react';
import {EmptyState} from '@/src/components/common/StateViews';
import {calculateAttendanceStats} from '@/src/services/calculations/attendance';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {useToast} from '@/src/components/common/ToastProvider';
import type {
  AppSettings,
  Assignment,
  ClassSession,
  Course,
  GradeRecord,
  Note,
  StudySession,
} from '@/src/types/domain';

interface CourseDetailPageProps {
  courses: Course[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  grades: GradeRecord[];
  studySessions: StudySession[];
  notes: Note[];
  settings: AppSettings;
  onEditCourse: (course: Course) => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CourseDetailPage({
  courses,
  classSessions,
  assignments,
  grades,
  studySessions,
  notes,
  settings,
  onEditCourse,
}: CourseDetailPageProps) {
  const {courseId} = useParams<{courseId: string}>();
  const {notify} = useToast();
  const course = courses.find((c) => c.id === courseId);

  const courseAttendance = useMemo(() => {
    if (!course) return [];
    return classSessions
      .filter((s) => s.courseId === course.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [classSessions, course]);

  const attStats = useMemo(() => {
    if (!course) return null;
    return calculateAttendanceStats(
      courseAttendance,
      settings.excusedAttendancePolicy,
      course.targetAttendancePercent ?? settings.defaultAttendanceTarget,
    );
  }, [course, courseAttendance, settings]);

  const courseAssignments = useMemo(
    () => assignments.filter((a) => a.courseId === courseId),
    [assignments, courseId],
  );
  const courseGrades = useMemo(
    () => grades.filter((g) => g.courseId === courseId || g.courseCode === course?.code),
    [grades, courseId, course?.code],
  );
  const courseStudy = useMemo(
    () => studySessions.filter((s) => s.courseId === courseId),
    [studySessions, courseId],
  );
  const courseNotes = useMemo(
    () => notes.filter((n) => n.courseId === courseId),
    [notes, courseId],
  );

  if (!course) {
    return (
      <div className="space-y-4">
        <Link to="/courses" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline">
          <ArrowLeft className="w-4 h-4" />
          Back to Courses
        </Link>
        <EmptyState
          icon={ArrowLeft}
          title="Course not found"
          description="This course may have been deleted or the URL is incorrect."
        />
      </div>
    );
  }

  const totalStudyMinutes = Math.round(
    courseStudy.reduce((acc, s) => acc + s.durationSeconds, 0) / 60,
  );

  const quickMarkAttendance = async (status: 'present' | 'absent' | 'excused') => {
    await campusflowRepository.saveClassSession({
      courseId: course.id,
      date: new Date().toISOString().slice(0, 10),
      status,
      topic: 'Class session',
    });
    notify(`Marked ${status}`, {description: `${course.code} attendance updated.`});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <Link
            to="/courses"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Courses
          </Link>
          <div className="flex items-center gap-3">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{backgroundColor: course.color}}
            />
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {course.code} — {course.title}
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {course.semesterName} · {course.creditHours} credit hours
            {course.instructorName ? ` · ${course.instructorName}` : ''}
            {` · ${course.status}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onEditCourse(course)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 self-start"
        >
          <Edit2 className="w-4 h-4" />
          Edit Course
        </button>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Attendance</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {attStats?.percentage !== null && attStats ? `${attStats.percentage}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Target: {attStats?.targetPercent}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Assignments</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{courseAssignments.length}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {courseAssignments.filter((a) => a.status === 'completed' || a.status === 'submitted').length} done
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Study Logged</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{totalStudyMinutes}m</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">{courseStudy.length} sessions</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Notes</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{courseNotes.length}</p>
          <p className="text-xs text-slate-500 mt-1">Linked notes</p>
        </div>
      </div>

      {/* Weekly Schedule + Quick Attendance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="font-display text-base font-semibold">Weekly Schedule</h3>
          {course.weeklySchedule.length === 0 ? (
            <p className="text-sm text-slate-500">No recurring weekly slots configured.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {course.weeklySchedule.map((slot) => (
                <li key={slot.id} className="py-2 flex items-center justify-between">
                  <span className="font-medium">{DAY_NAMES[slot.dayOfWeek]}</span>
                  <span className="tabular-nums text-slate-600 dark:text-slate-400">
                    {slot.startTime} – {slot.endTime}
                    {slot.location ? ` · ${slot.location}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold">Quick Log Today&apos;s Class</h3>
            <Link to="/attendance" className="text-xs text-indigo-600 hover:underline">
              Full Attendance
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => quickMarkAttendance('present')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Mark Present
            </button>
            <button
              type="button"
              onClick={() => quickMarkAttendance('absent')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700"
            >
              Mark Absent
            </button>
            <button
              type="button"
              onClick={() => quickMarkAttendance('excused')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Mark Excused
            </button>
          </div>
          {courseAttendance.length > 0 && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs pt-2">
              {courseAttendance.slice(0, 4).map((s) => (
                <li key={s.id} className="py-2 flex items-center justify-between">
                  <span className="tabular-nums">{s.date}</span>
                  <span className="capitalize font-medium">{s.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Related Assignments, Grades, Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold">Assignments</h3>
            <Link to="/tasks" className="text-xs text-indigo-600 hover:underline">Manage</Link>
          </div>
          {courseAssignments.length === 0 ? (
            <p className="text-sm text-slate-500">No assignments linked to this course.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {courseAssignments.map((a) => (
                <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate">{a.title}</span>
                  <span className="text-xs text-slate-500 tabular-nums shrink-0">{a.dueDate.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold">Grades</h3>
            <Link to="/grades" className="text-xs text-indigo-600 hover:underline">Manage</Link>
          </div>
          {courseGrades.length === 0 ? (
            <p className="text-sm text-slate-500">No grades recorded for this course.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {courseGrades.map((g) => (
                <li key={g.id} className="py-2 flex items-center justify-between">
                  <span>{g.courseTitle}</span>
                  <span className="font-mono font-semibold">
                    {g.letterGrade} ({g.gradePoints.toFixed(2)})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-semibold">Notes</h3>
            <Link to="/notes" className="text-xs text-indigo-600 hover:underline">Open Notes</Link>
          </div>
          {courseNotes.length === 0 ? (
            <p className="text-sm text-slate-500">No notes linked to this course.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {courseNotes.map((n) => (
                <li key={n.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate">{n.title || 'Untitled note'}</span>
                  <span className="text-xs text-slate-500 shrink-0">{n.updatedAt.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
