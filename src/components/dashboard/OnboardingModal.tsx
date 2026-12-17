import {useEffect} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {Modal} from '@/src/components/common/Modal';
import {profileSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {DEFAULT_GRADING_SCALES} from '@/src/services/calculations/gpa';
import {useToast} from '@/src/components/common/ToastProvider';
import type {GradingScale, StudentProfile} from '@/src/types/domain';

type ProfileFormValues = z.infer<typeof profileSchema>;

interface OnboardingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingProfile: StudentProfile | null;
  gradingScales: GradingScale[];
}

export function OnboardingModal({
  open,
  onOpenChange,
  existingProfile,
  gradingScales,
}: OnboardingModalProps) {
  const {notify} = useToast();
  const scales = gradingScales.length > 0 ? gradingScales : DEFAULT_GRADING_SCALES;

  const {
    register,
    handleSubmit,
    reset,
    formState: {errors, isSubmitting},
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema) as never,
    defaultValues: {
      preferredName: existingProfile?.preferredName ?? '',
      institutionName: existingProfile?.institutionName ?? '',
      department: existingProfile?.department ?? '',
      degreeProgram: existingProfile?.degreeProgram ?? '',
      currentSemester: existingProfile?.currentSemester ?? 'Fall 2026',
      academicYear: existingProfile?.academicYear ?? '2026-2027',
      expectedGraduationYear: existingProfile?.expectedGraduationYear ?? '',
      preferredCurrency: existingProfile?.preferredCurrency ?? 'USD',
      targetAttendancePercent: existingProfile?.targetAttendancePercent ?? 75,
      gradingScaleId: existingProfile?.gradingScaleId ?? scales[0].id,
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        preferredName: existingProfile?.preferredName ?? '',
        institutionName: existingProfile?.institutionName ?? '',
        department: existingProfile?.department ?? '',
        degreeProgram: existingProfile?.degreeProgram ?? '',
        currentSemester: existingProfile?.currentSemester ?? 'Fall 2026',
        academicYear: existingProfile?.academicYear ?? '2026-2027',
        expectedGraduationYear: existingProfile?.expectedGraduationYear ?? '',
        preferredCurrency: existingProfile?.preferredCurrency ?? 'USD',
        targetAttendancePercent: existingProfile?.targetAttendancePercent ?? 75,
        gradingScaleId: existingProfile?.gradingScaleId ?? scales[0].id,
      });
    }
  }, [open, existingProfile, scales, reset]);

  const onSubmit = async (values: ProfileFormValues) => {
    await campusflowRepository.saveProfile({
      id: existingProfile?.id,
      preferredName: values.preferredName,
      institutionName: values.institutionName || undefined,
      department: values.department || undefined,
      degreeProgram: values.degreeProgram || undefined,
      currentSemester: values.currentSemester,
      academicYear: values.academicYear,
      expectedGraduationYear: values.expectedGraduationYear || undefined,
      preferredCurrency: values.preferredCurrency,
      targetAttendancePercent: values.targetAttendancePercent,
      gradingScaleId: values.gradingScaleId,
      onboardingCompleted: true,
    });
    notify('Student profile saved', {
      description: `Welcome, ${values.preferredName}. Everything is stored locally on your device.`,
    });
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={existingProfile ? 'Edit Student Profile' : 'Set Up Your Student Profile'}
      description="Personalize CampusFlow for your semester. Optional fields can be skipped, and no account or email is required."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Preferred name *
            </label>
            <input
              id="prof-name"
              {...register('preferredName')}
              placeholder="e.g. Maya"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.preferredName && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.preferredName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="prof-inst" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Institution name (optional)
            </label>
            <input
              id="prof-inst"
              {...register('institutionName')}
              placeholder="e.g. State University"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-dept" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Department or major (optional)
            </label>
            <input
              id="prof-dept"
              {...register('department')}
              placeholder="e.g. Computer Science"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-degree" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Degree program (optional)
            </label>
            <input
              id="prof-degree"
              {...register('degreeProgram')}
              placeholder="e.g. B.Sc. Honours"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-sem" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Current semester *
            </label>
            <input
              id="prof-sem"
              {...register('currentSemester')}
              placeholder="e.g. Fall 2026"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.currentSemester && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.currentSemester.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="prof-year" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Academic year *
            </label>
            <input
              id="prof-year"
              {...register('academicYear')}
              placeholder="e.g. 2026-2027"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-grad" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Expected graduation year (optional)
            </label>
            <input
              id="prof-grad"
              {...register('expectedGraduationYear')}
              placeholder="e.g. 2028"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="prof-currency" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Preferred currency
            </label>
            <select
              id="prof-currency"
              {...register('preferredCurrency')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="CAD">CAD ($)</option>
              <option value="INR">INR (₹)</option>
              <option value="AUD">AUD ($)</option>
              <option value="BDT">BDT (৳)</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-att" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target attendance (%) *
            </label>
            <input
              id="prof-att"
              type="number"
              min={1}
              max={100}
              {...register('targetAttendancePercent')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errors.targetAttendancePercent && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                {errors.targetAttendancePercent.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="prof-scale" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Grading scale *
            </label>
            <select
              id="prof-scale"
              {...register('gradingScaleId')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {scales.map((scale) => (
                <option key={scale.id} value={scale.id}>
                  {scale.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {existingProfile ? 'Cancel' : 'Skip for now'}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
