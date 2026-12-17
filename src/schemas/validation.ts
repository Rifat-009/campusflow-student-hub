import {z} from 'zod';

export const profileSchema = z.object({
  preferredName: z.string().trim().min(1, 'Preferred name is required').max(60),
  institutionName: z.string().trim().max(120).optional().or(z.literal('')),
  department: z.string().trim().max(100).optional().or(z.literal('')),
  degreeProgram: z.string().trim().max(100).optional().or(z.literal('')),
  currentSemester: z.string().trim().min(1, 'Current semester is required').max(60),
  academicYear: z.string().trim().min(1, 'Academic year is required').max(30),
  expectedGraduationYear: z.string().trim().max(10).optional().or(z.literal('')),
  preferredCurrency: z.string().trim().min(1).max(10),
  targetAttendancePercent: z.coerce.number().min(1).max(100),
  gradingScaleId: z.string().min(1),
});

export const courseSchema = z.object({
  code: z.string().trim().min(1, 'Course code is required').max(20),
  title: z.string().trim().min(1, 'Course title is required').max(120),
  creditHours: z.coerce.number().min(0.5, 'Credit hours must be at least 0.5').max(20),
  instructorName: z.string().trim().max(80).optional().or(z.literal('')),
  semesterId: z.string().min(1, 'Semester is required'),
  color: z.string().min(4),
  gradingScaleId: z.string().min(1),
  status: z.enum(['active', 'completed']),
  targetAttendancePercent: z.coerce.number().min(1).max(100).optional(),
});

export const assignmentSchema = z.object({
  title: z.string().trim().min(1, 'Assignment title is required').max(160),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  courseId: z.string().optional().or(z.literal('')),
  dueDate: z.string().min(1, 'Due date is required'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  status: z.enum(['todo', 'in_progress', 'submitted', 'completed']),
  resourceLinksText: z.string().optional().or(z.literal('')),
});

export const examSchema = z.object({
  title: z.string().trim().min(1, 'Exam title is required').max(160),
  courseId: z.string().optional().or(z.literal('')),
  date: z.string().min(1, 'Exam date is required'),
  startTime: z.string().min(1, 'Start time is required'),
  endTime: z.string().optional().or(z.literal('')),
  location: z.string().trim().max(120).optional().or(z.literal('')),
  weightPercent: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const calendarEventSchema = z.object({
  title: z.string().trim().min(1, 'Event title is required').max(140),
  category: z.enum(['class', 'assignment', 'exam', 'study', 'personal']),
  courseId: z.string().optional().or(z.literal('')),
  date: z.string().min(1, 'Date is required'),
  startTime: z.string().min(1, 'Start time is required'),
  endTime: z.string().min(1, 'End time is required'),
  location: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const classSessionSchema = z.object({
  courseId: z.string().min(1, 'Course is required'),
  date: z.string().min(1, 'Date is required'),
  startTime: z.string().optional().or(z.literal('')),
  endTime: z.string().optional().or(z.literal('')),
  topic: z.string().trim().max(160).optional().or(z.literal('')),
  status: z.enum(['present', 'absent', 'excused']),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const gradeRecordSchema = z.object({
  semesterId: z.string().min(1, 'Semester is required'),
  courseId: z.string().optional().or(z.literal('')),
  courseCode: z.string().trim().min(1, 'Course code is required').max(20),
  courseTitle: z.string().trim().min(1, 'Course title is required').max(120),
  credits: z.coerce.number().min(0.5, 'Credits must be > 0').max(20),
  letterGrade: z.string().trim().min(1, 'Letter grade is required'),
  gradePoints: z.coerce.number().min(0).max(12),
  scorePercent: z.coerce.number().min(0).max(100).optional(),
  isRetake: z.boolean().default(false),
  previousGradeId: z.string().optional().or(z.literal('')),
});

export const backupFileSchema = z.object({
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  appName: z.literal('CampusFlow'),
  data: z.object({
    studentProfile: z.array(z.record(z.string(), z.unknown())),
    semesters: z.array(z.record(z.string(), z.unknown())),
    courses: z.array(z.record(z.string(), z.unknown())),
    classSessions: z.array(z.record(z.string(), z.unknown())),
    assignments: z.array(z.record(z.string(), z.unknown())),
    exams: z.array(z.record(z.string(), z.unknown())),
    grades: z.array(z.record(z.string(), z.unknown())),
    studySessions: z.array(z.record(z.string(), z.unknown())),
    notes: z.array(z.record(z.string(), z.unknown())),
    calendarEvents: z.array(z.record(z.string(), z.unknown())),
    learningResources: z.array(z.record(z.string(), z.unknown())).default([]),
    settings: z.array(z.record(z.string(), z.unknown())),
  }),
});
