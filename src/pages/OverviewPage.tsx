import {useMemo} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {format, parseISO, differenceInCalendarDays, startOfDay} from 'date-fns';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Plus,
  Sparkles,
  Timer,
  UserCheck,
} from 'lucide-react';
import {EChartBox} from '@/src/components/common/EChartBox';
import {EmptyState} from '@/src/components/common/StateViews';
import {calculateAttendanceStats} from '@/src/services/calculations/attendance';
import {calculateCumulativeCgpa, calculateGpaProgression} from '@/src/services/calculations/gpa';
import {
  aggregateStudyMinutesByDay,
  computeDailyPriorities,
  getRemainingDaysLabel,
  getWeeklyStudyHours,
} from '@/src/services/calculations/analytics';
import {cn} from '@/src/utils/cn';
import type {
  AppSettings,
  Assignment,
  CalendarEvent,
  ClassSession,
  Course,
  Exam,
  GradeRecord,
  Semester,
  StudentProfile,
  StudySession,
} from '@/src/types/domain';

interface OverviewPageProps {
  profile: StudentProfile | null;
  semesters: Semester[];
  courses: Course[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  exams: Exam[];
  grades: GradeRecord[];
  studySessions: StudySession[];
  calendarEvents: CalendarEvent[];
  settings: AppSettings;
  isDark: boolean;
  onOpenOnboarding: () => void;
  onOpenNewCourse: () => void;
}

export function OverviewPage({
  profile,
  semesters,
  courses,
  classSessions,
  assignments,
  exams,
  grades,
  studySessions,
  calendarEvents,
  settings,
  isDark,
  onOpenOnboarding,
  onOpenNewCourse,
}: OverviewPageProps) {
  const navigate = useNavigate();
  const todayDateStr = format(new Date(), 'yyyy-MM-dd');
  const today = useMemo(() => new Date(), [todayDateStr]);
  const todayDow = today.getDay();

  const greeting = useMemo(() => {
    const hour = today.getHours();
    const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    return profile?.preferredName ? `${part}, ${profile.preferredName}` : `${part}`;
  }, [profile?.preferredName, today]);

  const activeCourses = useMemo(() => courses.filter((c) => c.status === 'active'), [courses]);
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  // A. Today's Schedule (combining weekly course slots + explicit calendar events for today, deduped)
  const todaysSchedule = useMemo(() => {
    const eventsToday = calendarEvents.filter((e) => e.date === todayDateStr);
    const items: {
      id: string;
      title: string;
      startTime: string;
      endTime: string;
      location?: string;
      category: string;
      color: string;
    }[] = eventsToday.map((ev) => ({
      id: ev.id,
      title: ev.title,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location,
      category: ev.category,
      color: (ev.courseId && courseMap.get(ev.courseId)?.color) || '#4F46E5',
    }));

    for (const c of activeCourses) {
      for (const slot of c.weeklySchedule) {
        if (slot.dayOfWeek === todayDow) {
          const alreadySynced = eventsToday.some(
            (ev) => ev.courseId === c.id && ev.startTime === slot.startTime,
          );
          if (!alreadySynced) {
            items.push({
              id: `${c.id}_${slot.id}`,
              title: `${c.code}: ${c.title}`,
              startTime: slot.startTime,
              endTime: slot.endTime,
              location: slot.location,
              category: 'class',
              color: c.color,
            });
          }
        }
      }
    }

    return items.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [calendarEvents, todayDateStr, activeCourses, todayDow, courseMap]);

  // Summary metrics
  const pendingAssignments = useMemo(
    () => assignments.filter((a) => a.status !== 'completed' && a.status !== 'submitted'),
    [assignments],
  );

  const overallAttendance = useMemo(
    () =>
      calculateAttendanceStats(
        classSessions,
        settings.excusedAttendancePolicy,
        settings.defaultAttendanceTarget,
      ),
    [classSessions, settings],
  );

  const cgpaSummary = useMemo(
    () => calculateCumulativeCgpa(grades, settings.retakePolicy),
    [grades, settings.retakePolicy],
  );

  const weeklyStudyHours = useMemo(() => getWeeklyStudyHours(studySessions, today), [studySessions, today]);

  // B. Upcoming deadlines (assignments + exams)
  const upcomingDeadlines = useMemo(() => {
    const items: {
      id: string;
      title: string;
      kind: 'Assignment' | 'Exam';
      dueStr: string;
      countdown: string;
      priority: string;
      courseCode?: string;
      route: string;
      daysDiff: number;
    }[] = [];

    for (const a of pendingAssignments) {
      const parsed = parseISO(a.dueDate);
      const diff = Number.isNaN(parsed.getTime())
        ? 999
        : differenceInCalendarDays(parsed, startOfDay(today));
      items.push({
        id: a.id,
        title: a.title,
        kind: 'Assignment',
        dueStr: a.dueDate.slice(0, 10),
        countdown: getRemainingDaysLabel(a.dueDate, today),
        priority: a.priority,
        courseCode: a.courseId ? courseMap.get(a.courseId)?.code : undefined,
        route: '/tasks',
        daysDiff: diff,
      });
    }

    for (const ex of exams) {
      const parsed = parseISO(ex.date);
      const diff = Number.isNaN(parsed.getTime())
        ? 999
        : differenceInCalendarDays(parsed, startOfDay(today));
      if (diff >= -1) {
        items.push({
          id: ex.id,
          title: ex.title,
          kind: 'Exam',
          dueStr: ex.date,
          countdown: getRemainingDaysLabel(ex.date, today),
          priority: diff <= 2 ? 'urgent' : 'high',
          courseCode: ex.courseId ? courseMap.get(ex.courseId)?.code : undefined,
          route: '/planner',
          daysDiff: diff,
        });
      }
    }

    return items.sort((a, b) => a.daysDiff - b.daysDiff).slice(0, 6);
  }, [pendingAssignments, exams, courseMap, today]);

  // C. Intelligent Daily Priorities
  const dailyPriorities = useMemo(
    () =>
      computeDailyPriorities({
        assignments,
        exams,
        courses,
        classSessions,
        studySessions,
        settings,
        referenceDate: today,
      }),
    [assignments, exams, courses, classSessions, studySessions, settings, today],
  );

  // D. Grade progression chart
  const gpaProgression = useMemo(
    () => calculateGpaProgression(semesters, grades, settings.retakePolicy),
    [semesters, grades, settings.retakePolicy],
  );

  // E. 7-day Study Activity chart
  const study7Days = useMemo(() => aggregateStudyMinutesByDay(studySessions, 7, today), [studySessions, today]);

  // F. Course-wise Attendance
  const courseAttendanceList = useMemo(() => {
    return activeCourses.map((course) => {
      const sessions = classSessions.filter((s) => s.courseId === course.id);
      const target = course.targetAttendancePercent ?? settings.defaultAttendanceTarget;
      const stats = calculateAttendanceStats(sessions, settings.excusedAttendancePolicy, target);
      return {course, stats};
    });
  }, [activeCourses, classSessions, settings]);

  // G. Weekly productivity summary
  const completedThisWeek = useMemo(() => {
    return assignments.filter((a) => {
      if (a.status !== 'completed' && a.status !== 'submitted') return false;
      const ref = a.completedAt ?? a.updatedAt;
      const d = parseISO(ref);
      return !Number.isNaN(d.getTime()) && differenceInCalendarDays(today, d) <= 7;
    }).length;
  }, [assignments, today]);

  const hasAnyRecords =
    courses.length > 0 ||
    assignments.length > 0 ||
    grades.length > 0 ||
    studySessions.length > 0 ||
    classSessions.length > 0;

  return (
    <div className="space-y-6">
      {/* Top Greeting & Quick Actions */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {format(today, 'EEEE, MMMM d, yyyy')} · {profile?.currentSemester || 'Semester not set'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1 text-balance">
            {greeting}
          </h2>
          {!profile && (
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Set up your student profile to personalize your academic targets and grading scale.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!profile && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              Set Up Profile
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewCourse}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Course
          </button>
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Task
          </button>
          <button
            type="button"
            onClick={() => navigate('/focus')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors whitespace-nowrap"
          >
            <Timer className="w-4 h-4" />
            Start Focus
          </button>
        </div>
      </section>

      {/* Onboarding Banner when fresh workspace */}
      {!hasAnyRecords && (
        <section className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Your CampusFlow workspace is ready
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                All numbers on your dashboard are computed directly from your saved records. Start by personalizing your student profile and adding your semester courses—everything stays saved privately in your browser&apos;s IndexedDB.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
              >
                {profile ? 'Edit Profile' : 'Personalize Profile'}
              </button>
              <button
                type="button"
                onClick={onOpenNewCourse}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Add First Course
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 5 Summary KPI Cards */}
      <section aria-label="Semester summary" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Classes</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {todaysSchedule.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeCourses.length} active {activeCourses.length === 1 ? 'course' : 'courses'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Assignments</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {pendingAssignments.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {assignments.length} total recorded
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Attendance Average</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {overallAttendance.percentage !== null ? `${overallAttendance.percentage}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Target: {settings.defaultAttendanceTarget}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Current CGPA</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {cgpaSummary.totalCredits > 0 ? cgpaSummary.gpa.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {cgpaSummary.totalCredits} counted credits
          </p>
        </div>

        <div className="col-span-2 md:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Weekly Study Hours</p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {weeklyStudyHours}h
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Goal: {Math.round((settings.dailyStudyGoalMinutes * 7) / 60)}h / week
          </p>
        </div>
      </section>

      {/* Main Grid: Today's Schedule, Upcoming Deadlines, Daily Priorities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* A. Today's Schedule */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Today&apos;s Schedule
            </h3>
            <Link
              to="/planner"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              Planner <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {todaysSchedule.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No classes or events today"
              description="Add recurring class times to a course or schedule an event in My Planner."
              actionLabel="Open Planner"
              onAction={() => navigate('/planner')}
              className="flex-1 py-8"
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {todaysSchedule.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                  <span
                    className="w-2 h-2 rounded-full mt-2 shrink-0"
                    style={{backgroundColor: item.color}}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {item.startTime} – {item.endTime}
                      {item.location ? ` · ${item.location}` : ''}
                      {` · ${item.category}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* B. Upcoming Deadlines */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming Deadlines
            </h3>
            <Link
              to="/tasks"
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              All Tasks <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No upcoming deadlines"
              description="Create assignments or record exam dates to track countdowns here."
              actionLabel="Add Assignment"
              onAction={() => navigate('/tasks')}
              className="flex-1 py-8"
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingDeadlines.map((d) => (
                <li key={d.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={d.route}
                      className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 truncate block"
                    >
                      {d.title}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {d.kind}
                      {d.courseCode ? ` · ${d.courseCode}` : ''}
                      {` · ${d.priority} priority`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-medium tabular-nums shrink-0',
                      d.daysDiff < 0
                        ? 'text-red-600 dark:text-red-400'
                        : d.daysDiff <= 2
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400',
                    )}
                  >
                    {d.countdown}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* C. Daily Priorities */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Priorities
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Ranked by urgency</span>
          </div>
          {dailyPriorities.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="All clear for today"
              description="Overdue tasks, upcoming exams, low attendance alerts, and daily study goals appear here automatically."
              className="flex-1 py-8"
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {dailyPriorities.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <Link to={item.actionRoute} className="block group">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                        {item.title}
                      </span>
                      <span
                        className={cn(
                          'text-xs font-semibold shrink-0',
                          item.severity === 'danger'
                            ? 'text-red-600 dark:text-red-400'
                            : item.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-indigo-600 dark:text-indigo-400',
                        )}
                      >
                        {item.severity === 'danger' ? 'Urgent' : item.severity === 'warning' ? 'Attention' : 'Goal'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{item.reason}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* D & E: Academic Performance + Study Activity Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Academic Performance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Semester GPA vs cumulative CGPA progression
              </p>
            </div>
            <Link to="/grades" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Manage Grades
            </Link>
          </div>
          {gpaProgression.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title="No grade records yet"
              description="Add semester grades in Grades to visualize your GPA and CGPA trend."
              actionLabel="Open Grades"
              onAction={() => navigate('/grades')}
            />
          ) : (
            <EChartBox
              isDark={isDark}
              height={250}
              ariaLabel="Academic performance GPA and CGPA trend chart"
              option={{
                tooltip: {trigger: 'axis'},
                legend: {bottom: 0},
                grid: {left: 40, right: 20, top: 20, bottom: 38},
                xAxis: {
                  type: 'category',
                  data: gpaProgression.map((g) => g.semester.name),
                },
                yAxis: {type: 'value', min: 0},
                series: [
                  {
                    name: 'Semester GPA',
                    type: 'bar',
                    data: gpaProgression.map((g) => g.semesterGpa),
                    itemStyle: {color: '#818CF8', borderRadius: [4, 4, 0, 0]},
                  },
                  {
                    name: 'Cumulative CGPA',
                    type: 'line',
                    smooth: true,
                    data: gpaProgression.map((g) => g.cumulativeCgpa),
                    itemStyle: {color: '#4F46E5'},
                  },
                ],
              }}
            />
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Study Activity (Last 7 Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Minutes logged via Focus Room
              </p>
            </div>
            <Link to="/focus" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Open Focus Room
            </Link>
          </div>
          {studySessions.length === 0 ? (
            <EmptyState
              icon={Timer}
              title="No focus sessions logged"
              description="Complete a Pomodoro or custom study session in Focus Room to track your weekly hours."
              actionLabel="Start Timer"
              onAction={() => navigate('/focus')}
            />
          ) : (
            <EChartBox
              isDark={isDark}
              height={250}
              ariaLabel="Last 7 days study minutes bar chart"
              option={{
                tooltip: {trigger: 'axis'},
                grid: {left: 42, right: 16, top: 20, bottom: 28},
                xAxis: {
                  type: 'category',
                  data: study7Days.map((d) => d.label),
                },
                yAxis: {type: 'value', name: 'min'},
                series: [
                  {
                    name: 'Study Minutes',
                    type: 'bar',
                    data: study7Days.map((d) => d.minutes),
                    itemStyle: {color: '#4F46E5', borderRadius: [4, 4, 0, 0]},
                  },
                ],
              }}
            />
          )}
        </section>
      </div>

      {/* F & G: Attendance Overview + Weekly Productivity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Attendance Overview
            </h3>
            <Link to="/attendance" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Track Attendance
            </Link>
          </div>
          {courseAttendanceList.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="No active courses to track"
              description="Add a course first, then log Present, Absent, or Excused sessions."
              actionLabel="Add Course"
              onAction={onOpenNewCourse}
            />
          ) : (
            <div className="space-y-3.5">
              {courseAttendanceList.map(({course, stats}) => (
                <div key={course.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <Link
                      to={`/courses/${course.id}`}
                      className="font-medium text-slate-900 dark:text-slate-100 hover:underline truncate"
                    >
                      {course.code} · {course.title}
                    </Link>
                    <span
                      className={cn(
                        'text-xs font-semibold tabular-nums shrink-0',
                        stats.percentage === null
                          ? 'text-slate-500'
                          : stats.meetsTarget
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400',
                      )}
                    >
                      {stats.percentage !== null
                        ? `${stats.percentage}% (${stats.effectivePresent}/${stats.countedClasses})`
                        : 'No classes logged'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        stats.percentage === null
                          ? 'bg-slate-300 dark:bg-slate-700'
                          : stats.meetsTarget
                            ? 'bg-emerald-500'
                            : 'bg-red-500',
                      )}
                      style={{width: `${Math.min(100, stats.percentage ?? 0)}%`}}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Weekly Productivity
            </h3>
            <Link to="/analytics" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Full Analytics
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tasks Completed (7d)</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">{completedThisWeek}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Study Sessions (Total)</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">{studySessions.length}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Completion Rate</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {assignments.length > 0
                  ? `${Math.round(
                      (assignments.filter((a) => a.status === 'completed' || a.status === 'submitted').length /
                        assignments.length) *
                        100,
                    )}%`
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Courses</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">{activeCourses.length}</p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Manage your course list and weekly schedules
            </span>
            <Link to="/courses" className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              View Courses
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
