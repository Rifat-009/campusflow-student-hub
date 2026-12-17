import {useMemo, useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {Edit2, GraduationCap, Plus, RotateCcw, Sliders, Trash2} from 'lucide-react';
import {ConfirmDialog, Modal} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {gradeRecordSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {
  calculateCumulativeCgpa,
  calculateSemesterGpa,
  simulateGrades,
} from '@/src/services/calculations/gpa';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {
  AppSettings,
  Course,
  GradeRecord,
  RetakePolicy,
  Semester,
} from '@/src/types/domain';

type GradeFormValues = z.infer<typeof gradeRecordSchema>;

interface GradesPageProps {
  semesters: Semester[];
  courses: Course[];
  grades: GradeRecord[];
  settings: AppSettings;
}

export function GradesPage({semesters, courses, grades, settings}: GradesPageProps) {
  const {notify} = useToast();
  const [gradeModalOpen, setGradeModalOpen] = useState(false);
  const [editingGrade, setEditingGrade] = useState<GradeRecord | null>(null);
  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [scaleModalOpen, setScaleModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{type: 'grade' | 'semester'; id: string; label: string} | null>(null);

  // Semester form state
  const [semName, setSemName] = useState('');
  const [semStart, setSemStart] = useState(new Date().toISOString().slice(0, 10));
  const [semEnd, setSemEnd] = useState(
    new Date(Date.now() + 1000 * 60 * 60 * 24 * 110).toISOString().slice(0, 10),
  );

  // Grade Improvement Simulator overrides: recordId -> letterGrade
  const [simOverrides, setSimOverrides] = useState<Record<string, string>>({});

  const activeScale =
    settings.gradingScales.find((s) => s.id === settings.activeGradingScaleId) ??
    settings.gradingScales[0];

  const [editableBoundaries, setEditableBoundaries] = useState(activeScale.boundaries);

  const form = useForm<GradeFormValues>({
    resolver: zodResolver(gradeRecordSchema) as never,
    defaultValues: {
      semesterId: semesters[0]?.id ?? '',
      courseId: '',
      courseCode: '',
      courseTitle: '',
      credits: 3,
      letterGrade: activeScale.boundaries[0]?.letter ?? 'A',
      gradePoints: activeScale.boundaries[0]?.points ?? 4.0,
      isRetake: false,
    },
  });

  const cgpaSummary = useMemo(
    () => calculateCumulativeCgpa(grades, settings.retakePolicy),
    [grades, settings.retakePolicy],
  );

  const simulationSummary = useMemo(() => {
    const overrideList = Object.entries(simOverrides).map(([recordId, simulatedLetter]) => {
      const boundary = activeScale.boundaries.find((b) => b.letter === simulatedLetter);
      return {
        recordId,
        simulatedLetter,
        simulatedPoints: boundary?.points ?? 0,
      };
    });
    return simulateGrades(grades, overrideList, settings.retakePolicy);
  }, [grades, simOverrides, activeScale, settings.retakePolicy]);

  const hasSimChanges = Object.keys(simOverrides).length > 0;

  const openAddGrade = (defaultSemId?: string) => {
    setEditingGrade(null);
    const firstBoundary = activeScale.boundaries[0];
    form.reset({
      semesterId: defaultSemId ?? semesters[0]?.id ?? 'auto',
      courseId: '',
      courseCode: '',
      courseTitle: '',
      credits: 3,
      letterGrade: firstBoundary?.letter ?? 'A',
      gradePoints: firstBoundary?.points ?? 4.0,
      isRetake: false,
    });
    setGradeModalOpen(true);
  };

  const openEditGrade = (rec: GradeRecord) => {
    setEditingGrade(rec);
    form.reset({
      semesterId: rec.semesterId,
      courseId: rec.courseId ?? '',
      courseCode: rec.courseCode,
      courseTitle: rec.courseTitle,
      credits: rec.credits,
      letterGrade: rec.letterGrade,
      gradePoints: rec.gradePoints,
      scorePercent: rec.scorePercent,
      isRetake: rec.isRetake,
    });
    setGradeModalOpen(true);
  };

  const handleSelectCourseInForm = (courseId: string) => {
    form.setValue('courseId', courseId);
    const course = courses.find((c) => c.id === courseId);
    if (course) {
      form.setValue('courseCode', course.code);
      form.setValue('courseTitle', course.title);
      form.setValue('credits', course.creditHours);
      if (course.semesterId) {
        form.setValue('semesterId', course.semesterId);
      }
    }
  };

  const handleSelectLetterInForm = (letter: string) => {
    form.setValue('letterGrade', letter);
    const boundary = activeScale.boundaries.find((b) => b.letter === letter);
    if (boundary) {
      form.setValue('gradePoints', boundary.points);
    }
  };

  const excludedIdSet = new Set(cgpaSummary.excludedRecords.map((r) => r.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            CGPA & Grade Management
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Weighted GPA = Σ(Credits × Grade Points) / Σ(Credits) · Active scale: {activeScale.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditableBoundaries(activeScale.boundaries);
              setScaleModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Sliders className="w-3.5 h-3.5" />
            Configure Scale
          </button>
          <button
            type="button"
            onClick={() => {
              setSemName('');
              setSemesterModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Semester
          </button>
          <button
            type="button"
            onClick={() => openAddGrade()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            Add Grade
          </button>
        </div>
      </div>

      {/* Grading Scale & Retake Configuration Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="grd-scale-pick" className="block text-[11px] font-medium text-slate-500 mb-1">
              University Grading System
            </label>
            <select
              id="grd-scale-pick"
              value={settings.activeGradingScaleId}
              onChange={async (e) => {
                await campusflowRepository.updateSettings({activeGradingScaleId: e.target.value});
                notify('Grading scale updated');
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium"
            >
              {settings.gradingScales.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name} (Max {sc.maxPoints})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="grd-retake-pick" className="block text-[11px] font-medium text-slate-500 mb-1">
              Retake Policy
            </label>
            <select
              id="grd-retake-pick"
              value={settings.retakePolicy}
              onChange={async (e) => {
                await campusflowRepository.updateSettings({
                  retakePolicy: e.target.value as RetakePolicy,
                });
                notify('Retake policy updated');
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium"
            >
              <option value="replace_lowest">Keep highest grade on retakes</option>
              <option value="latest_only">Keep latest attempt only</option>
              <option value="include_all">Include all attempts in CGPA</option>
            </select>
          </div>
        </div>

        {/* Actual vs Simulated Summary */}
        <div className="flex items-center gap-6">
          <div>
            <p className="text-[11px] text-slate-500">Saved Cumulative CGPA</p>
            <p className="font-display text-2xl font-bold tabular-nums">
              {cgpaSummary.totalCredits > 0 ? cgpaSummary.gpa.toFixed(2) : '—'}
              <span className="text-xs font-normal text-slate-500 ml-1">
                / {activeScale.maxPoints.toFixed(2)}
              </span>
            </p>
          </div>

          {hasSimChanges && (
            <div className="pl-6 border-l border-slate-200 dark:border-slate-800">
              <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                Simulated CGPA (Unsaved)
              </p>
              <p className="font-display text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {simulationSummary.simulated.gpa.toFixed(2)}{' '}
                <span className="text-xs font-semibold">
                  ({simulationSummary.delta >= 0 ? '+' : ''}
                  {simulationSummary.delta.toFixed(3)})
                </span>
              </p>
            </div>
          )}
        </div>
      </div>

      {grades.length === 0 && semesters.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No semesters or grades recorded yet"
          description="Add a semester and enter your course credits and grades to compute Semester GPA and Cumulative CGPA."
          actionLabel="Add First Grade"
          onAction={() => openAddGrade()}
        />
      ) : (
        <div className="space-y-6">
          {/* Semester-by-Semester Tables + Inline Simulator */}
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold">
              Semester Records & Grade Improvement Simulator
            </h3>
            {hasSimChanges && (
              <button
                type="button"
                onClick={() => setSimOverrides({})}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset simulated grades
              </button>
            )}
          </div>

          {semesters.map((sem) => {
            const semGrades = grades.filter((g) => g.semesterId === sem.id);
            const semSummary = calculateSemesterGpa(semGrades);

            return (
              <section
                key={sem.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/30">
                  <div>
                    <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {sem.name}
                    </h4>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Semester GPA:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {semSummary.totalCredits > 0 ? semSummary.gpa.toFixed(2) : '—'}
                      </strong>{' '}
                      · {semSummary.totalCredits} credits
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openAddGrade(sem.id)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      + Add grade
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({type: 'semester', id: sem.id, label: sem.name})}
                      aria-label={`Delete ${sem.name}`}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {semGrades.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No grades logged in this semester yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2 font-medium">Course</th>
                          <th className="px-4 py-2 font-medium text-right">Credits</th>
                          <th className="px-4 py-2 font-medium">Saved Grade</th>
                          <th className="px-4 py-2 font-medium">Simulate Grade</th>
                          <th className="px-4 py-2 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {semGrades.map((rec) => {
                          const simVal = simOverrides[rec.id];
                          const isExcluded = excludedIdSet.has(rec.id);

                          return (
                            <tr key={rec.id} className={cn(isExcluded && 'opacity-55')}>
                              <td className="px-4 py-2.5">
                                <span className="font-mono text-xs font-semibold mr-2">
                                  {rec.courseCode}
                                </span>
                                <span>{rec.courseTitle}</span>
                                {rec.isRetake && (
                                  <span className="ml-2 text-[11px] text-amber-600 dark:text-amber-400">
                                    (Retake{isExcluded ? ' · excluded by policy' : ''})
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums">{rec.credits}</td>
                              <td className="px-4 py-2.5 font-mono text-xs font-semibold tabular-nums">
                                {rec.letterGrade} ({rec.gradePoints.toFixed(2)})
                              </td>
                              <td className="px-4 py-2.5">
                                <select
                                  aria-label={`Simulate grade for ${rec.courseCode}`}
                                  value={simVal ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSimOverrides((prev) => {
                                      const next = {...prev};
                                      if (!val || val === rec.letterGrade) delete next[rec.id];
                                      else next[rec.id] = val;
                                      return next;
                                    });
                                  }}
                                  className={cn(
                                    'rounded-md border px-2 py-1 text-xs',
                                    simVal
                                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950',
                                  )}
                                >
                                  <option value="">Actual ({rec.letterGrade})</option>
                                  {activeScale.boundaries.map((b) => (
                                    <option key={b.letter} value={b.letter}>
                                      Sim: {b.letter} ({b.points.toFixed(2)})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEditGrade(rec)}
                                  aria-label={`Edit ${rec.courseCode} grade`}
                                  className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'grade',
                                      id: rec.id,
                                      label: `${rec.courseCode} (${rec.letterGrade})`,
                                    })
                                  }
                                  aria-label={`Delete ${rec.courseCode} grade`}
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
            );
          })}
        </div>
      )}

      {/* Add/Edit Grade Modal */}
      <Modal
        open={gradeModalOpen}
        onOpenChange={setGradeModalOpen}
        title={editingGrade ? 'Edit Grade Record' : 'Add Grade Record'}
      >
        <form
          onSubmit={form.handleSubmit(async (vals) => {
            let semesterId = vals.semesterId;
            if (!semesterId || !semesters.some((s) => s.id === semesterId)) {
              const created = await campusflowRepository.createSemester({
                name: 'Current Semester',
                startDate: new Date().toISOString().slice(0, 10),
                endDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 110).toISOString().slice(0, 10),
                isCurrent: true,
              });
              semesterId = created.id;
            }
            await campusflowRepository.saveGrade({
              id: editingGrade?.id,
              semesterId,
              courseId: vals.courseId || undefined,
              courseCode: vals.courseCode.toUpperCase(),
              courseTitle: vals.courseTitle,
              credits: vals.credits,
              letterGrade: vals.letterGrade,
              gradePoints: vals.gradePoints,
              scorePercent: vals.scorePercent,
              isRetake: vals.isRetake,
            });
            notify(editingGrade ? 'Grade updated' : 'Grade added');
            setGradeModalOpen(false);
          })}
          className="space-y-4"
        >
          {courses.length > 0 && (
            <div>
              <label htmlFor="grd-course-pick" className="block text-sm font-medium mb-1">
                Link to existing course (optional)
              </label>
              <select
                id="grd-course-pick"
                value={form.watch('courseId') ?? ''}
                onChange={(e) => handleSelectCourseInForm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Manual entry</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="grd-sem" className="block text-sm font-medium mb-1">
                Semester *
              </label>
              {semesters.length > 0 ? (
                <select
                  id="grd-sem"
                  {...form.register('semesterId')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="grd-sem"
                  readOnly
                  value="Current Semester (auto-created)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm"
                />
              )}
              {form.formState.errors.semesterId && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.semesterId.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="grd-code" className="block text-sm font-medium mb-1">
                Course code *
              </label>
              <input
                id="grd-code"
                {...form.register('courseCode')}
                placeholder="e.g. MATH 101"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              {form.formState.errors.courseCode && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.courseCode.message}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="grd-title" className="block text-sm font-medium mb-1">
              Course title *
            </label>
            <input
              id="grd-title"
              {...form.register('courseTitle')}
              placeholder="e.g. Calculus I"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {form.formState.errors.courseTitle && (
              <p className="text-xs text-red-600 mt-1">{form.formState.errors.courseTitle.message}</p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="grd-credits" className="block text-sm font-medium mb-1">
                Credits *
              </label>
              <input
                id="grd-credits"
                type="number"
                step="0.5"
                min="0.5"
                {...form.register('credits')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {form.formState.errors.credits && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.credits.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="grd-letter" className="block text-sm font-medium mb-1">
                Letter grade *
              </label>
              <select
                id="grd-letter"
                value={form.watch('letterGrade')}
                onChange={(e) => handleSelectLetterInForm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {activeScale.boundaries.map((b) => (
                  <option key={b.letter} value={b.letter}>
                    {b.letter}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="grd-pts" className="block text-sm font-medium mb-1">
                Grade points *
              </label>
              <input
                id="grd-pts"
                type="number"
                step="0.01"
                min="0"
                {...form.register('gradePoints')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {form.formState.errors.gradePoints && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.gradePoints.message}</p>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...form.register('isRetake')} className="rounded border-slate-300" />
            Mark as course retake attempt
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGradeModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Save Grade
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Semester Modal */}
      <Modal open={semesterModalOpen} onOpenChange={setSemesterModalOpen} title="Add Semester">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!semName.trim()) return;
            await campusflowRepository.createSemester({
              name: semName.trim(),
              startDate: semStart,
              endDate: semEnd,
              isCurrent: semesters.length === 0,
            });
            notify('Semester added', {description: semName.trim()});
            setSemesterModalOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="sem-name" className="block text-sm font-medium mb-1">
              Semester name *
            </label>
            <input
              id="sem-name"
              required
              value={semName}
              onChange={(e) => setSemName(e.target.value)}
              placeholder="e.g. Spring 2027"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sem-start" className="block text-sm font-medium mb-1">
                Start date
              </label>
              <input
                id="sem-start"
                type="date"
                value={semStart}
                onChange={(e) => setSemStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sem-end" className="block text-sm font-medium mb-1">
                End date
              </label>
              <input
                id="sem-end"
                type="date"
                value={semEnd}
                onChange={(e) => setSemEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSemesterModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Save Semester
            </button>
          </div>
        </form>
      </Modal>

      {/* Configure Grade Boundaries Modal */}
      <Modal
        open={scaleModalOpen}
        onOpenChange={setScaleModalOpen}
        title={`Configure ${activeScale.name}`}
        description="Adjust minimum percentage thresholds and grade points for this scale."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-xs font-medium text-slate-500 px-1">
            <span>Letter</span>
            <span>Min Score (%)</span>
            <span>Grade Points</span>
          </div>
          {editableBoundaries.map((b, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2 items-center">
              <input
                type="text"
                value={b.letter}
                onChange={(e) =>
                  setEditableBoundaries((prev) =>
                    prev.map((row, i) => (i === idx ? {...row, letter: e.target.value} : row)),
                  )
                }
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={b.minScore}
                onChange={(e) =>
                  setEditableBoundaries((prev) =>
                    prev.map((row, i) =>
                      i === idx ? {...row, minScore: Number(e.target.value) || 0} : row,
                    ),
                  )
                }
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                value={b.points}
                onChange={(e) =>
                  setEditableBoundaries((prev) =>
                    prev.map((row, i) =>
                      i === idx ? {...row, points: Number(e.target.value) || 0} : row,
                    ),
                  )
                }
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setScaleModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                const updatedScales = settings.gradingScales.map((s) =>
                  s.id === activeScale.id
                    ? {
                        ...s,
                        maxPoints: Math.max(...editableBoundaries.map((b) => b.points)),
                        boundaries: editableBoundaries,
                      }
                    : s,
                );
                await campusflowRepository.updateSettings({gradingScales: updatedScales});
                notify('Grading scale boundaries saved');
                setScaleModalOpen(false);
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Save Boundaries
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.label ?? ''}?`}
        description="This permanently removes this record from IndexedDB."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          if (deleteTarget.type === 'grade') {
            await campusflowRepository.deleteGrade(deleteTarget.id);
          } else {
            await campusflowRepository.deleteSemester(deleteTarget.id);
          }
          notify('Record deleted');
        }}
      />
    </div>
  );
}
