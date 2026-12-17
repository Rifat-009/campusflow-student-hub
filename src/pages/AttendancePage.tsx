import {useEffect, useMemo, useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {format} from 'date-fns';
import {Edit2, Plus, Trash2, UserCheck} from 'lucide-react';
import {ConfirmDialog, Modal} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {EChartBox} from '@/src/components/common/EChartBox';
import {classSessionSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {calculateAttendanceStats, simulateAttendance} from '@/src/services/calculations/attendance';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {AppSettings, AttendanceStatus, ClassSession, Course, ExcusedPolicy} from '@/src/types/domain';

type SessionFormValues = z.infer<typeof classSessionSchema>;

interface AttendancePageProps {
  courses: Course[];
  classSessions: ClassSession[];
  settings: AppSettings;
  isDark: boolean;
  onAddCourse: () => void;
}

export function AttendancePage({
  courses,
  classSessions,
  settings,
  isDark,
  onAddCourse,
}: AttendancePageProps) {
  const {notify} = useToast();
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [simCourseId, setSimCourseId] = useState<string>(courses[0]?.id ?? '');
  const [simPresent, setSimPresent] = useState<number>(0);
  const [simAbsent, setSimAbsent] = useState<number>(0);
  const [simTarget, setSimTarget] = useState<number>(settings.defaultAttendanceTarget);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ClassSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassSession | null>(null);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const form = useForm<SessionFormValues>({
    resolver: zodResolver(classSessionSchema) as never,
    defaultValues: {
      courseId: courses[0]?.id ?? '',
      date: format(new Date(), 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '10:00',
      topic: '',
      status: 'present',
      notes: '',
    },
  });

  const overallStats = useMemo(
    () =>
      calculateAttendanceStats(
        classSessions,
        settings.excusedAttendancePolicy,
        settings.defaultAttendanceTarget,
      ),
    [classSessions, settings],
  );

  const courseBreakdowns = useMemo(() => {
    return courses.map((course) => {
      const sessions = classSessions.filter((s) => s.courseId === course.id);
      const target = course.targetAttendancePercent ?? settings.defaultAttendanceTarget;
      const stats = calculateAttendanceStats(sessions, settings.excusedAttendancePolicy, target);
      return {course, sessions, stats};
    });
  }, [courses, classSessions, settings]);

  const belowTargetCourses = courseBreakdowns.filter(
    (b) => b.stats.percentage !== null && !b.stats.meetsTarget,
  );
  const meetingTargetCourses = courseBreakdowns.filter(
    (b) => b.stats.percentage !== null && b.stats.meetsTarget,
  );

  const filteredHistory = useMemo(() => {
    return classSessions
      .filter((s) => selectedCourseId === 'all' || s.courseId === selectedCourseId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [classSessions, selectedCourseId]);

  const effectiveSimCourseId =
    courses.some((c) => c.id === simCourseId) ? simCourseId : courses[0]?.id ?? '';

  useEffect(() => {
    if (!simCourseId && courses[0]) {
      setSimCourseId(courses[0].id);
      setSimTarget(courses[0].targetAttendancePercent ?? settings.defaultAttendanceTarget);
    }
  }, [courses, simCourseId, settings.defaultAttendanceTarget]);

  const simCourseBreakdown = courseBreakdowns.find((b) => b.course.id === effectiveSimCourseId);
  const simulationResult = useMemo(() => {
    if (!simCourseBreakdown) return null;
    return simulateAttendance(simCourseBreakdown.stats, simPresent, simAbsent, simTarget);
  }, [simCourseBreakdown, simPresent, simAbsent, simTarget]);

  // Attendance trend across recorded dates (cumulative running %)
  const trendData = useMemo(() => {
    const scope =
      selectedCourseId === 'all'
        ? classSessions
        : classSessions.filter((s) => s.courseId === selectedCourseId);
    const sorted = [...scope].sort((a, b) => a.date.localeCompare(b.date));
    const points: {date: string; pct: number}[] = [];
    let running: ClassSession[] = [];

    for (const s of sorted) {
      running = [...running, s];
      const st = calculateAttendanceStats(
        running,
        settings.excusedAttendancePolicy,
        settings.defaultAttendanceTarget,
      );
      if (st.percentage !== null) {
        points.push({date: s.date, pct: st.percentage});
      }
    }
    return points;
  }, [classSessions, selectedCourseId, settings]);

  const quickMark = async (courseId: string, status: AttendanceStatus) => {
    await campusflowRepository.saveClassSession({
      courseId,
      date: format(new Date(), 'yyyy-MM-dd'),
      status,
      topic: 'Class session',
    });
    const code = courseMap.get(courseId)?.code ?? 'Course';
    notify(`Logged ${status}`, {description: `${code} session recorded for today.`});
  };

  const openNewSession = () => {
    setEditingSession(null);
    form.reset({
      courseId: selectedCourseId !== 'all' ? selectedCourseId : courses[0]?.id ?? '',
      date: format(new Date(), 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '10:00',
      topic: '',
      status: 'present',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditSession = (session: ClassSession) => {
    setEditingSession(session);
    form.reset({
      courseId: session.courseId,
      date: session.date,
      startTime: session.startTime ?? '',
      endTime: session.endTime ?? '',
      topic: session.topic ?? '',
      status: session.status,
      notes: session.notes ?? '',
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Attendance Tracker & Risk Simulator
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Present / Counted × 100 · Excused policy:{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {settings.excusedAttendancePolicy.replace(/_/g, ' ')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Excused class policy"
            value={settings.excusedAttendancePolicy}
            onChange={async (e) => {
              await campusflowRepository.updateSettings({
                excusedAttendancePolicy: e.target.value as ExcusedPolicy,
              });
              notify('Excused policy updated');
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <option value="exclude">Excused: Excluded from count</option>
            <option value="count_as_present">Excused: Count as Present</option>
            <option value="count_as_absent">Excused: Count as Absent</option>
          </select>

          <button
            type="button"
            disabled={courses.length === 0}
            onClick={openNewSession}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Log Class Session
          </button>
        </div>
      </div>

      {courses.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="Add a course to start tracking attendance"
          description="Attendance sessions are linked to your courses so each course tracks its own target and risk simulation."
          actionLabel="Add Course"
          onAction={onAddCourse}
        />
      ) : (
        <>
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Overall Attendance</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {overallStats.percentage !== null ? `${overallStats.percentage}%` : '—'}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {overallStats.effectivePresent} / {overallStats.countedClasses} counted
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Meeting Target</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {meetingTargetCourses.length}
              </p>
              <p className="text-xs text-slate-500 mt-1">Courses at or above target</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Below Target</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
                {belowTargetCourses.length}
              </p>
              <p className="text-xs text-slate-500 mt-1">Need recovery classes</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">Excused Sessions</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {overallStats.excusedCount}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {overallStats.totalRecorded} total logged
              </p>
            </div>
          </div>

          {/* Course-wise Quick Attendance Cards */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {courseBreakdowns.map(({course, stats}) => (
              <div
                key={course.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-semibold text-slate-500">{course.code}</p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {course.title}
                    </h3>
                  </div>
                  <span
                    className={cn(
                      'text-sm font-bold tabular-nums shrink-0',
                      stats.percentage === null
                        ? 'text-slate-400'
                        : stats.meetsTarget
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400',
                    )}
                  >
                    {stats.percentage !== null ? `${stats.percentage}%` : '—'}
                  </span>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between tabular-nums">
                  <span>
                    {stats.presentCount}P · {stats.absentCount}A · {stats.excusedCount}E
                  </span>
                  <span>Target: {stats.targetPercent}%</span>
                </div>

                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all',
                      stats.percentage === null
                        ? 'bg-slate-300'
                        : stats.meetsTarget
                          ? 'bg-emerald-500'
                          : 'bg-red-500',
                    )}
                    style={{width: `${Math.min(100, stats.percentage ?? 0)}%`}}
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => quickMark(course.id, 'present')}
                    className="flex-1 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Present
                  </button>
                  <button
                    type="button"
                    onClick={() => quickMark(course.id, 'absent')}
                    className="flex-1 py-1.5 rounded-md text-xs font-medium bg-red-600 text-white hover:bg-red-700"
                  >
                    Absent
                  </button>
                  <button
                    type="button"
                    onClick={() => quickMark(course.id, 'excused')}
                    className="flex-1 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Excused
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* Attendance Risk Simulator + Trend Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold">Attendance Risk Simulator</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Test how upcoming absences or consecutive attended classes affect your target.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="sim-crs" className="block text-xs font-medium mb-1">
                    Course
                  </label>
                  <select
                    id="sim-crs"
                    value={effectiveSimCourseId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSimCourseId(nextId);
                      const c = courseMap.get(nextId);
                      setSimTarget(c?.targetAttendancePercent ?? settings.defaultAttendanceTarget);
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="sim-target" className="block text-xs font-medium mb-1">
                    Target (%)
                  </label>
                  <input
                    id="sim-target"
                    type="number"
                    min={0}
                    max={100}
                    value={simTarget}
                    onChange={(e) => setSimTarget(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="sim-present" className="block text-xs font-medium mb-1">
                    Future Present Classes
                  </label>
                  <input
                    id="sim-present"
                    type="number"
                    min={0}
                    max={100}
                    value={simPresent}
                    onChange={(e) => setSimPresent(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="sim-absent" className="block text-xs font-medium mb-1">
                    Future Absent Classes
                  </label>
                  <input
                    id="sim-absent"
                    type="number"
                    min={0}
                    max={100}
                    value={simAbsent}
                    onChange={(e) => setSimAbsent(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              {simulationResult && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div>
                      <p className="text-[11px] text-slate-500">Current</p>
                      <p className="text-base font-bold tabular-nums">
                        {simulationResult.currentPercentage !== null
                          ? `${simulationResult.currentPercentage}%`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Projected</p>
                      <p className="text-base font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {simulationResult.projectedPercentage !== null
                          ? `${simulationResult.projectedPercentage}%`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Classes Needed</p>
                      <p className="text-base font-bold tabular-nums">
                        {simulationResult.isTargetImpossible
                          ? 'N/A'
                          : simulationResult.classesNeededToReachTarget ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Safe Absences</p>
                      <p className="text-base font-bold tabular-nums">
                        {simulationResult.maxAllowableFutureAbsences}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    {simulationResult.statusMessage}
                  </p>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="font-display text-base font-semibold mb-1">Attendance Trend</h3>
              <p className="text-xs text-slate-500 mb-3">
                Cumulative percentage progression over logged class dates
              </p>
              {trendData.length === 0 ? (
                <EmptyState
                  icon={UserCheck}
                  title="No attendance trend yet"
                  description="Log class sessions to view your attendance percentage trajectory."
                />
              ) : (
                <EChartBox
                  isDark={isDark}
                  height={240}
                  ariaLabel="Attendance cumulative percentage trend"
                  option={{
                    tooltip: {trigger: 'axis'},
                    grid: {left: 40, right: 16, top: 16, bottom: 28},
                    xAxis: {type: 'category', data: trendData.map((p) => p.date)},
                    yAxis: {type: 'value', min: 0, max: 100},
                    series: [
                      {
                        name: 'Attendance %',
                        type: 'line',
                        smooth: true,
                        data: trendData.map((p) => p.pct),
                        itemStyle: {color: '#10B981'},
                      },
                    ],
                  }}
                />
              )}
            </section>
          </div>

          {/* Attendance History Table */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold">Attendance History</h3>
              <select
                aria-label="Filter history by course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="all">All courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No class sessions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950/40 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Date</th>
                      <th className="px-4 py-2.5 font-medium">Course</th>
                      <th className="px-4 py-2.5 font-medium">Topic / Notes</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredHistory.map((session) => {
                      const course = courseMap.get(session.courseId);
                      return (
                        <tr key={session.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">{session.date}</td>
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold">
                            {course?.code ?? 'Unknown'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                            {session.topic || session.notes || '—'}
                          </td>
                          <td className="px-4 py-2.5 capitalize font-medium">
                            <span
                              className={cn(
                                session.status === 'present'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : session.status === 'absent'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400',
                              )}
                            >
                              {session.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditSession(session)}
                              aria-label="Edit session"
                              className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(session)}
                              aria-label="Delete session"
                              className="p-1.5 text-slate-500 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Add/Edit Session Modal */}
      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingSession ? 'Edit Class Session' : 'Log Class Session'}
      >
        <form
          onSubmit={form.handleSubmit(async (vals) => {
            await campusflowRepository.saveClassSession({
              id: editingSession?.id,
              courseId: vals.courseId,
              date: vals.date,
              startTime: vals.startTime || undefined,
              endTime: vals.endTime || undefined,
              topic: vals.topic || undefined,
              status: vals.status,
              notes: vals.notes || undefined,
            });
            notify(editingSession ? 'Session updated' : 'Class session logged');
            setModalOpen(false);
          })}
          className="space-y-4"
        >
          <div>
            <label htmlFor="att-crs" className="block text-sm font-medium mb-1">
              Course *
            </label>
            <select
              id="att-crs"
              {...form.register('courseId')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="att-date" className="block text-sm font-medium mb-1">
                Date *
              </label>
              <input
                id="att-date"
                type="date"
                {...form.register('date')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {form.formState.errors.date && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.date.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="att-stat" className="block text-sm font-medium mb-1">
                Status *
              </label>
              <select
                id="att-stat"
                {...form.register('status')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="excused">Excused</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="att-topic" className="block text-sm font-medium mb-1">
              Topic (optional)
            </label>
            <input
              id="att-topic"
              {...form.register('topic')}
              placeholder="e.g. Lecture 6: Dynamic Programming"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="att-notes" className="block text-sm font-medium mb-1">
              Notes (optional)
            </label>
            <textarea
              id="att-notes"
              rows={2}
              {...form.register('notes')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Save Session
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete attendance record?"
        description={`Remove the ${deleteTarget?.status ?? ''} record on ${deleteTarget?.date ?? ''}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          await campusflowRepository.deleteClassSession(deleteTarget.id);
          notify('Attendance record deleted');
        }}
      />
    </div>
  );
}
