import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {BookOpen, Edit2, Plus, Search, Trash2} from 'lucide-react';
import {ConfirmDialog} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {useToast} from '@/src/components/common/ToastProvider';
import {calculateAttendanceStats} from '@/src/services/calculations/attendance';
import {cn} from '@/src/utils/cn';
import type {AppSettings, Assignment, ClassSession, Course} from '@/src/types/domain';

interface CoursesPageProps {
  courses: Course[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  settings: AppSettings;
  onAddCourse: () => void;
  onEditCourse: (course: Course) => void;
}

export function CoursesPage({
  courses,
  classSessions,
  assignments,
  settings,
  onAddCourse,
  onEditCourse,
}: CoursesPageProps) {
  const {notify} = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        (c.instructorName ?? '').toLowerCase().includes(q) ||
        c.semesterName.toLowerCase().includes(q)
      );
    });
  }, [courses, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Courses
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage enrolled courses, credit hours, weekly schedules, and course workspaces.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddCourse}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Course
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by code, title, instructor, semester..."
            aria-label="Search courses"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start">
          {(['all', 'active', 'completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap',
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100',
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={courses.length === 0 ? 'No courses yet' : 'No matching courses'}
          description={
            courses.length === 0
              ? 'Add your current semester courses to unlock attendance tracking, schedules, and course-linked assignments.'
              : 'Try clearing your search or status filter.'
          }
          actionLabel={courses.length === 0 ? 'Add Your First Course' : undefined}
          onAction={courses.length === 0 ? onAddCourse : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((course) => {
            const sessions = classSessions.filter((s) => s.courseId === course.id);
            const target = course.targetAttendancePercent ?? settings.defaultAttendanceTarget;
            const att = calculateAttendanceStats(sessions, settings.excusedAttendancePolicy, target);
            const pendingTasks = assignments.filter(
              (a) => a.courseId === course.id && a.status !== 'completed' && a.status !== 'submitted',
            ).length;

            return (
              <article
                key={course.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{backgroundColor: course.color}}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 truncate">
                        {course.code}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 capitalize shrink-0">
                      {course.status} · {course.creditHours} cr
                    </span>
                  </div>

                  <Link
                    to={`/courses/${course.id}`}
                    className="block mt-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    {course.title}
                  </Link>

                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {course.semesterName}
                    {course.instructorName ? ` · ${course.instructorName}` : ''}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3 tabular-nums text-slate-600 dark:text-slate-400">
                    <span>
                      Attendance:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {att.percentage !== null ? `${att.percentage}%` : '—'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pendingTasks} pending</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditCourse(course)}
                      aria-label={`Edit ${course.code}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCourseToDelete(course)}
                      aria-label={`Delete ${course.code}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(courseToDelete)}
        onOpenChange={(o) => !o && setCourseToDelete(null)}
        title={`Delete ${courseToDelete?.code ?? 'course'}?`}
        description="This deletes the course, its attendance sessions, exams, and scheduled calendar events. Assignments, notes, grades, and study sessions will remain in your library detached from the course."
        confirmLabel="Delete Course"
        destructive
        onConfirm={async () => {
          if (!courseToDelete) return;
          await campusflowRepository.deleteCourse(courseToDelete.id);
          notify('Course deleted', {description: courseToDelete.title});
        }}
      />
    </div>
  );
}
