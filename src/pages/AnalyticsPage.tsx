import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  addDays,
  eachDayOfInterval,
  eachWeekOfInterval,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  parseISO,
  startOfDay,
  startOfWeek,
  subDays,
} from 'date-fns';
import {BarChart3, Info, Sliders} from 'lucide-react';
import {EChartBox} from '@/src/components/common/EChartBox';
import {EmptyState} from '@/src/components/common/StateViews';
import {Modal} from '@/src/components/common/Modal';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {calculateAttendanceStats} from '@/src/services/calculations/attendance';
import {calculateGpaProgression} from '@/src/services/calculations/gpa';
import {
  aggregateStudyMinutesByDay,
  calculateSemesterHealthScore,
  generateRealInsights,
} from '@/src/services/calculations/analytics';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {
  AppSettings,
  Assignment,
  ClassSession,
  Course,
  GradeRecord,
  Semester,
  StudySession,
} from '@/src/types/domain';

interface AnalyticsPageProps {
  courses: Course[];
  semesters: Semester[];
  classSessions: ClassSession[];
  assignments: Assignment[];
  grades: GradeRecord[];
  studySessions: StudySession[];
  settings: AppSettings;
  isDark: boolean;
}

export function AnalyticsPage({
  courses,
  semesters,
  classSessions,
  assignments,
  grades,
  studySessions,
  settings,
  isDark,
}: AnalyticsPageProps) {
  const {notify} = useToast();
  const [rangeDays, setRangeDays] = useState<'7' | '30' | '90' | 'all'>('30');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [weightsModalOpen, setWeightsModalOpen] = useState(false);
  const [draftWeights, setDraftWeights] = useState(settings.healthScoreWeights);

  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const today = useMemo(() => new Date(), [todayKey]);
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const cutoffDate = useMemo(() => {
    if (rangeDays === 'all') return null;
    return startOfDay(subDays(today, Number(rangeDays) - 1));
  }, [rangeDays, today]);

  const scopedStudy = useMemo(() => {
    return studySessions.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (s.mode === 'short_break' || s.mode === 'long_break') return false;
      if (!cutoffDate) return true;
      const d = parseISO(s.startedAt);
      return !Number.isNaN(d.getTime()) && !isBefore(d, cutoffDate);
    });
  }, [studySessions, courseFilter, cutoffDate]);

  const scopedAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
      if (!cutoffDate) return true;
      const d = parseISO(a.dueDate);
      return !Number.isNaN(d.getTime()) && !isBefore(d, cutoffDate);
    });
  }, [assignments, courseFilter, cutoffDate]);

  const scopedAttendance = useMemo(() => {
    return classSessions.filter((s) => {
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (!cutoffDate) return true;
      const d = parseISO(s.date);
      return !Number.isNaN(d.getTime()) && !isBefore(d, cutoffDate);
    });
  }, [classSessions, courseFilter, cutoffDate]);

  // 1. Weekly study hours (last 6 weeks)
  const weeklyStudySeries = useMemo(() => {
    const start = startOfWeek(subDays(today, 35), {weekStartsOn: 1});
    const weeks = eachWeekOfInterval({start, end: today}, {weekStartsOn: 1});
    return weeks.map((wStart) => {
      const wEnd = endOfWeek(wStart, {weekStartsOn: 1});
      const secs = scopedStudy
        .filter((s) => {
          const d = parseISO(s.startedAt);
          return !Number.isNaN(d.getTime()) && !isBefore(d, wStart) && !isAfter(d, wEnd);
        })
        .reduce((acc, s) => acc + s.durationSeconds, 0);
      return {
        label: format(wStart, 'MMM d'),
        hours: Number((secs / 3600).toFixed(2)),
      };
    });
  }, [scopedStudy, today]);

  // 2. Monthly / Daily study hours (last 30 days)
  const monthlyDailySeries = useMemo(
    () => aggregateStudyMinutesByDay(scopedStudy, 30, today),
    [scopedStudy, today],
  );

  // 3. Course-wise study distribution
  const courseStudyDist = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of scopedStudy) {
      const label = s.courseId ? courseMap.get(s.courseId)?.code ?? 'Other' : 'General';
      map.set(label, (map.get(label) ?? 0) + Math.round(s.durationSeconds / 60));
    }
    return Array.from(map.entries()).map(([name, value]) => ({name, value}));
  }, [scopedStudy, courseMap]);

  // 4. Assignment completion breakdown
  const assignmentStatusCounts = useMemo(() => {
    const counts = {todo: 0, in_progress: 0, submitted: 0, completed: 0};
    for (const a of scopedAssignments) {
      counts[a.status] += 1;
    }
    return [
      {name: 'To Do', value: counts.todo},
      {name: 'In Progress', value: counts.in_progress},
      {name: 'Submitted', value: counts.submitted},
      {name: 'Completed', value: counts.completed},
    ].filter((x) => x.value > 0);
  }, [scopedAssignments]);

  // 5. Attendance by course
  const attendanceByCourse = useMemo(() => {
    const relevantCourses =
      courseFilter === 'all' ? courses : courses.filter((c) => c.id === courseFilter);
    return relevantCourses
      .map((c) => {
        const sess = scopedAttendance.filter((s) => s.courseId === c.id);
        const st = calculateAttendanceStats(
          sess,
          settings.excusedAttendancePolicy,
          c.targetAttendancePercent ?? settings.defaultAttendanceTarget,
        );
        return {code: c.code, pct: st.percentage};
      })
      .filter((x) => x.pct !== null);
  }, [courses, courseFilter, scopedAttendance, settings]);

  // 6. CGPA progression
  const gpaSeries = useMemo(
    () => calculateGpaProgression(semesters, grades, settings.retakePolicy),
    [semesters, grades, settings.retakePolicy],
  );

  // 7 & 8. Weekly task completion & combined productivity trends (last 6 weeks)
  const weeklyProductivitySeries = useMemo(() => {
    const start = startOfWeek(subDays(today, 35), {weekStartsOn: 1});
    const weeks = eachWeekOfInterval({start, end: today}, {weekStartsOn: 1});
    return weeks.map((wStart) => {
      const wEnd = endOfWeek(wStart, {weekStartsOn: 1});
      const completedTasks = scopedAssignments.filter((a) => {
        if (a.status !== 'completed' && a.status !== 'submitted') return false;
        const d = parseISO(a.completedAt ?? a.updatedAt);
        return !Number.isNaN(d.getTime()) && !isBefore(d, wStart) && !isAfter(d, wEnd);
      }).length;
      const studyHours = Number(
        (
          scopedStudy
            .filter((s) => {
              const d = parseISO(s.startedAt);
              return !Number.isNaN(d.getTime()) && !isBefore(d, wStart) && !isAfter(d, wEnd);
            })
            .reduce((acc, s) => acc + s.durationSeconds, 0) / 3600
        ).toFixed(1),
      );
      return {
        label: format(wStart, 'MMM d'),
        completedTasks,
        studyHours,
      };
    });
  }, [scopedAssignments, scopedStudy, today]);

  // Semester Health Score & Data-Driven Insights
  const healthScore = useMemo(
    () =>
      calculateSemesterHealthScore({
        courses,
        classSessions,
        assignments,
        studySessions,
        grades,
        settings,
        referenceDate: today,
      }),
    [courses, classSessions, assignments, studySessions, grades, settings, today],
  );

  const insights = useMemo(
    () =>
      generateRealInsights({
        courses,
        classSessions,
        assignments,
        studySessions,
        settings,
        referenceDate: today,
      }),
    [courses, classSessions, assignments, studySessions, settings, today],
  );

  const totalStudyHours = Number(
    (scopedStudy.reduce((acc, s) => acc + s.durationSeconds, 0) / 3600).toFixed(1),
  );

  // Also ensure eachDayOfInterval/addDays stay clean if needed
  void eachDayOfInterval;
  void addDays;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Student Analytics & Insights
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Visualizations computed exclusively from your saved IndexedDB study, task, attendance, and grade records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Date range filter"
            value={rangeDays}
            onChange={(e) => setRangeDays(e.target.value as '7' | '30' | '90' | 'all')}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="all">All time</option>
          </select>

          <select
            aria-label="Course filter"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <option value="all">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Semester Health Score & Actionable Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold">Semester Health Indicator</h3>
              <p className="text-xs text-slate-500">Transparent self-tracking composite</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftWeights(settings.healthScoreWeights);
                setWeightsModalOpen(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <Sliders className="w-3.5 h-3.5" />
              Weights
            </button>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-display text-4xl font-bold tabular-nums">
              {healthScore.overallScore !== null ? healthScore.overallScore : '—'}
            </span>
            <span className="text-sm text-slate-500">/ 100</span>
          </div>

          <div className="space-y-2.5">
            {healthScore.components.map((comp) => (
              <div key={comp.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {comp.label} ({comp.weight}%)
                  </span>
                  <span className="tabular-nums text-slate-600 dark:text-slate-400">
                    {comp.score !== null ? `${comp.score}/100` : 'No data'} · {comp.detail}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full"
                    style={{width: `${comp.score ?? 0}%`}}
                  />
                </div>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{healthScore.formulaSummary}</span>
          </p>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold">Data-Driven Insights</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {totalStudyHours}h study · {scopedAssignments.length} tasks in range
            </span>
          </div>
          {insights.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No trends detected yet"
              description="As you log study sessions, class attendance, and assignment progress, factual insights from your history will appear here."
              className="py-8"
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {insights.map((ins) => (
                <li key={ins.id} className="py-3 first:pt-0 last:pb-0">
                  <Link to={ins.route} className="block group">
                    <p
                      className={cn(
                        'text-sm font-semibold group-hover:underline',
                        ins.severity === 'positive'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ins.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-slate-100',
                      )}
                    >
                      {ins.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {ins.description}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 8 ECharts Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Weekly study hours */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">1. Weekly Study Hours</h3>
          {scopedStudy.length === 0 ? (
            <EmptyState icon={BarChart3} title="No study data" description="Log sessions in Focus Room." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Weekly study hours chart"
              option={{
                tooltip: {trigger: 'axis'},
                grid: {left: 40, right: 16, top: 16, bottom: 28},
                xAxis: {type: 'category', data: weeklyStudySeries.map((w) => w.label)},
                yAxis: {type: 'value', name: 'hrs'},
                series: [
                  {
                    name: 'Hours',
                    type: 'bar',
                    data: weeklyStudySeries.map((w) => w.hours),
                    itemStyle: {color: '#4F46E5', borderRadius: [4, 4, 0, 0]},
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 2. Monthly daily study minutes */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">2. 30-Day Study Activity (Minutes/Day)</h3>
          {scopedStudy.length === 0 ? (
            <EmptyState icon={BarChart3} title="No study data" description="Log sessions in Focus Room." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="30-day daily study minutes chart"
              option={{
                tooltip: {trigger: 'axis'},
                grid: {left: 40, right: 16, top: 16, bottom: 28},
                xAxis: {type: 'category', data: monthlyDailySeries.map((d) => d.label)},
                yAxis: {type: 'value', name: 'min'},
                series: [
                  {
                    name: 'Minutes',
                    type: 'line',
                    smooth: true,
                    areaStyle: {opacity: 0.15},
                    data: monthlyDailySeries.map((d) => d.minutes),
                    itemStyle: {color: '#0EA5E9'},
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 3. Course-wise study distribution */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">3. Course-Wise Study Distribution (min)</h3>
          {courseStudyDist.length === 0 ? (
            <EmptyState icon={BarChart3} title="No course study data" description="Tag focus sessions with courses." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Course-wise study distribution donut chart"
              option={{
                tooltip: {trigger: 'item'},
                legend: {bottom: 0},
                series: [
                  {
                    type: 'pie',
                    radius: ['42%', '68%'],
                    center: ['50%', '44%'],
                    data: courseStudyDist,
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 4. Assignment completion rate */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">4. Assignment Status Breakdown</h3>
          {assignmentStatusCounts.length === 0 ? (
            <EmptyState icon={BarChart3} title="No assignments yet" description="Create tasks in Tasks." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Assignment completion breakdown chart"
              option={{
                tooltip: {trigger: 'item'},
                legend: {bottom: 0},
                series: [
                  {
                    type: 'pie',
                    radius: ['42%', '68%'],
                    center: ['50%', '44%'],
                    data: assignmentStatusCounts,
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 5. Attendance by course */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">5. Attendance by Course (%)</h3>
          {attendanceByCourse.length === 0 ? (
            <EmptyState icon={BarChart3} title="No attendance logged" description="Record classes in Attendance." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Attendance percentage by course bar chart"
              option={{
                tooltip: {trigger: 'axis'},
                grid: {left: 40, right: 16, top: 16, bottom: 28},
                xAxis: {type: 'category', data: attendanceByCourse.map((a) => a.code)},
                yAxis: {type: 'value', min: 0, max: 100},
                series: [
                  {
                    name: 'Attendance %',
                    type: 'bar',
                    data: attendanceByCourse.map((a) => a.pct),
                    itemStyle: {color: '#10B981', borderRadius: [4, 4, 0, 0]},
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 6. CGPA progression */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">6. CGPA Progression</h3>
          {gpaSeries.length === 0 ? (
            <EmptyState icon={BarChart3} title="No grade records" description="Add semester grades in Grades." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="CGPA progression line chart"
              option={{
                tooltip: {trigger: 'axis'},
                legend: {bottom: 0},
                grid: {left: 40, right: 16, top: 16, bottom: 36},
                xAxis: {type: 'category', data: gpaSeries.map((g) => g.semester.name)},
                yAxis: {type: 'value', min: 0},
                series: [
                  {
                    name: 'Semester GPA',
                    type: 'line',
                    data: gpaSeries.map((g) => g.semesterGpa),
                    itemStyle: {color: '#818CF8'},
                  },
                  {
                    name: 'Cumulative CGPA',
                    type: 'line',
                    smooth: true,
                    data: gpaSeries.map((g) => g.cumulativeCgpa),
                    itemStyle: {color: '#4F46E5'},
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 7. Weekly task completion */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">7. Weekly Task Completion</h3>
          {scopedAssignments.length === 0 ? (
            <EmptyState icon={BarChart3} title="No completed tasks" description="Complete tasks to view weekly throughput." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Weekly completed tasks bar chart"
              option={{
                tooltip: {trigger: 'axis'},
                grid: {left: 36, right: 16, top: 16, bottom: 28},
                xAxis: {type: 'category', data: weeklyProductivitySeries.map((w) => w.label)},
                yAxis: {type: 'value', minInterval: 1},
                series: [
                  {
                    name: 'Completed Tasks',
                    type: 'bar',
                    data: weeklyProductivitySeries.map((w) => w.completedTasks),
                    itemStyle: {color: '#F59E0B', borderRadius: [4, 4, 0, 0]},
                  },
                ],
              }}
            />
          )}
        </section>

        {/* 8. Productivity trends */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="font-display text-sm font-semibold mb-3">8. Productivity Trends (Hours & Tasks)</h3>
          {scopedStudy.length === 0 && scopedAssignments.length === 0 ? (
            <EmptyState icon={BarChart3} title="No activity yet" description="Study hours and completed tasks combine here." />
          ) : (
            <EChartBox
              isDark={isDark}
              height={240}
              ariaLabel="Combined weekly study hours and completed tasks trend"
              option={{
                tooltip: {trigger: 'axis'},
                legend: {bottom: 0},
                grid: {left: 40, right: 40, top: 16, bottom: 36},
                xAxis: {type: 'category', data: weeklyProductivitySeries.map((w) => w.label)},
                yAxis: [
                  {type: 'value', name: 'hrs'},
                  {type: 'value', name: 'tasks', minInterval: 1},
                ],
                series: [
                  {
                    name: 'Study Hours',
                    type: 'line',
                    smooth: true,
                    data: weeklyProductivitySeries.map((w) => w.studyHours),
                    itemStyle: {color: '#4F46E5'},
                  },
                  {
                    name: 'Completed Tasks',
                    type: 'bar',
                    yAxisIndex: 1,
                    data: weeklyProductivitySeries.map((w) => w.completedTasks),
                    itemStyle: {color: '#10B981', borderRadius: [4, 4, 0, 0]},
                  },
                ],
              }}
            />
          )}
        </section>
      </div>

      {/* Configure Health Weights Modal */}
      <Modal
        open={weightsModalOpen}
        onOpenChange={setWeightsModalOpen}
        title="Configure Health Score Weights"
        description="Adjust how heavily each metric contributes to your self-tracking composite."
      >
        <div className="space-y-3">
          {(
            [
              ['attendance', 'Attendance Standing'],
              ['assignments', 'Assignment Completion'],
              ['studyConsistency', 'Study Consistency'],
              ['academics', 'Academic Standing (CGPA)'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <label htmlFor={`w-${key}`} className="text-sm font-medium">
                {label}
              </label>
              <input
                id={`w-${key}`}
                type="number"
                min={0}
                max={100}
                value={draftWeights[key]}
                onChange={(e) =>
                  setDraftWeights((prev) => ({
                    ...prev,
                    [key]: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm tabular-nums"
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setWeightsModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await campusflowRepository.updateSettings({healthScoreWeights: draftWeights});
                notify('Health score weights updated');
                setWeightsModalOpen(false);
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Save Weights
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
