import {useEffect, useState} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {Plus, Trash2} from 'lucide-react';
import {Modal} from '@/src/components/common/Modal';
import {courseSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {useToast} from '@/src/components/common/ToastProvider';
import {createId} from '@/src/utils/id';
import type {Course, GradingScale, Semester, WeeklyScheduleSlot} from '@/src/types/domain';

type CourseFormValues = z.infer<typeof courseSchema>;

const COURSE_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#D97706',
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#EA580C',
];

const WEEKDAYS = [
  {value: 1, label: 'Mon'},
  {value: 2, label: 'Tue'},
  {value: 3, label: 'Wed'},
  {value: 4, label: 'Thu'},
  {value: 5, label: 'Fri'},
  {value: 6, label: 'Sat'},
  {value: 0, label: 'Sun'},
];

interface CourseFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingCourse?: Course | null;
  semesters: Semester[];
  gradingScales: GradingScale[];
  defaultTargetAttendance: number;
  defaultScaleId: string;
}

export function CourseFormModal({
  open,
  onOpenChange,
  existingCourse,
  semesters,
  gradingScales,
  defaultTargetAttendance,
  defaultScaleId,
}: CourseFormModalProps) {
  const {notify} = useToast();
  const [slots, setSlots] = useState<WeeklyScheduleSlot[]>([]);
  const [syncToPlanner, setSyncToPlanner] = useState(true);

  const activeSem = semesters.find((s) => s.isCurrent) ?? semesters[0];

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: {errors, isSubmitting},
  } = useForm<CourseFormValues>({
    resolver: zodResolver(courseSchema) as never,
    defaultValues: {
      code: '',
      title: '',
      creditHours: 3,
      instructorName: '',
      semesterId: activeSem?.id ?? '',
      color: COURSE_COLORS[0],
      gradingScaleId: defaultScaleId,
      status: 'active',
      targetAttendancePercent: defaultTargetAttendance,
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        code: existingCourse?.code ?? '',
        title: existingCourse?.title ?? '',
        creditHours: existingCourse?.creditHours ?? 3,
        instructorName: existingCourse?.instructorName ?? '',
        semesterId: existingCourse?.semesterId ?? activeSem?.id ?? 'auto',
        color: existingCourse?.color ?? COURSE_COLORS[0],
        gradingScaleId: existingCourse?.gradingScaleId ?? defaultScaleId,
        status: existingCourse?.status ?? 'active',
        targetAttendancePercent: existingCourse?.targetAttendancePercent ?? defaultTargetAttendance,
      });
      setSlots(existingCourse?.weeklySchedule ?? []);
    }
  }, [open, existingCourse, activeSem?.id, defaultScaleId, defaultTargetAttendance, reset]);

  const selectedColor = watch('color');

  const addScheduleSlot = () => {
    setSlots((prev) => [
      ...prev,
      {id: createId('slot'), dayOfWeek: 1, startTime: '09:00', endTime: '10:30', location: ''},
    ]);
  };

  const updateSlot = (id: string, patch: Partial<WeeklyScheduleSlot>) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? {...s, ...patch} : s)));
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const onSubmit = async (values: CourseFormValues) => {
    let sem = semesters.find((s) => s.id === values.semesterId);
    if (!sem) {
      sem = await campusflowRepository.createSemester({
        name: 'Current Semester',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 112).toISOString().slice(0, 10),
        isCurrent: true,
      });
    }

    const saved = await campusflowRepository.saveCourse({
      id: existingCourse?.id,
      code: values.code.toUpperCase(),
      title: values.title,
      creditHours: values.creditHours,
      instructorName: values.instructorName || undefined,
      semesterId: sem.id,
      semesterName: sem.name,
      color: values.color,
      gradingScaleId: values.gradingScaleId,
      status: values.status,
      targetAttendancePercent: values.targetAttendancePercent,
      weeklySchedule: slots,
    });

    if (syncToPlanner && slots.length > 0) {
      await campusflowRepository.syncCourseScheduleToCalendar(saved, sem.startDate, sem.endDate);
    }

    notify(existingCourse ? 'Course updated' : 'Course added', {
      description: `${saved.code} — ${saved.title}`,
    });
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={existingCourse ? 'Edit Course' : 'Add Course'}
      description="Configure course details, credit hours, and recurring weekly class times."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="crs-code" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Course code *
            </label>
            <input
              id="crs-code"
              {...register('code')}
              placeholder="e.g. CS 204"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.code && <p className="text-xs text-red-600 mt-1">{errors.code.message}</p>}
          </div>

          <div>
            <label htmlFor="crs-credits" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Credit hours *
            </label>
            <input
              id="crs-credits"
              type="number"
              step="0.5"
              min="0.5"
              {...register('creditHours')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.creditHours && <p className="text-xs text-red-600 mt-1">{errors.creditHours.message}</p>}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="crs-title" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Course title *
            </label>
            <input
              id="crs-title"
              {...register('title')}
              placeholder="e.g. Data Structures & Algorithms"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.title && <p className="text-xs text-red-600 mt-1">{errors.title.message}</p>}
          </div>

          <div>
            <label htmlFor="crs-inst" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Instructor (optional)
            </label>
            <input
              id="crs-inst"
              {...register('instructorName')}
              placeholder="e.g. Dr. Patel"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="crs-sem" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Semester *
            </label>
            {semesters.length > 0 ? (
              <select
                id="crs-sem"
                {...register('semesterId')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="crs-sem"
                readOnly
                value="Current Semester (auto-created)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm"
              />
            )}
            {errors.semesterId && <p className="text-xs text-red-600 mt-1">{errors.semesterId.message}</p>}
          </div>

          <div>
            <label htmlFor="crs-status" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Status
            </label>
            <select
              id="crs-status"
              {...register('status')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div>
            <label htmlFor="crs-att" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Attendance target (%)
            </label>
            <input
              id="crs-att"
              type="number"
              min={1}
              max={100}
              {...register('targetAttendancePercent')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="crs-scale" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Grading scale
            </label>
            <select
              id="crs-scale"
              {...register('gradingScaleId')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {gradingScales.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Course color
            </span>
            <div className="flex items-center gap-2 py-1.5">
              {COURSE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setValue('color', c)}
                  aria-label={`Select color ${c}`}
                  className="w-6 h-6 rounded-full border-2 transition-transform"
                  style={{
                    backgroundColor: c,
                    borderColor: selectedColor === c ? '#0f172a' : 'transparent',
                    transform: selectedColor === c ? 'scale(1.12)' : 'scale(1)',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Weekly Class Schedule */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Weekly Class Schedule
              </h4>
              <p className="text-xs text-slate-500">
                Add recurring class times to show in Today's Schedule and Smart Planner.
              </p>
            </div>
            <button
              type="button"
              onClick={addScheduleSlot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Time Slot
            </button>
          </div>

          {slots.map((slot) => (
            <div
              key={slot.id}
              className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5"
            >
              <select
                aria-label="Day of week"
                value={slot.dayOfWeek}
                onChange={(e) => updateSlot(slot.id, {dayOfWeek: Number(e.target.value)})}
                className="sm:col-span-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
              <input
                type="time"
                aria-label="Start time"
                value={slot.startTime}
                onChange={(e) => updateSlot(slot.id, {startTime: e.target.value})}
                className="sm:col-span-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs tabular-nums"
              />
              <input
                type="time"
                aria-label="End time"
                value={slot.endTime}
                onChange={(e) => updateSlot(slot.id, {endTime: e.target.value})}
                className="sm:col-span-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs tabular-nums"
              />
              <input
                type="text"
                aria-label="Room or location"
                value={slot.location ?? ''}
                onChange={(e) => updateSlot(slot.id, {location: e.target.value})}
                placeholder="Room / Hall"
                className="col-span-1 sm:col-span-4 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                aria-label="Remove slot"
                onClick={() => removeSlot(slot.id)}
                className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}

          {slots.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1">
              <input
                type="checkbox"
                checked={syncToPlanner}
                onChange={(e) => setSyncToPlanner(e.target.checked)}
                className="rounded border-slate-300"
              />
              Sync recurring classes to My Planner for the semester date range (without duplicates)
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : existingCourse ? 'Save Changes' : 'Create Course'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
