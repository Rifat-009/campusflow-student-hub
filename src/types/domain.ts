export type ThemeMode = 'light' | 'dark' | 'system';

export type AssignmentPriority = 'low' | 'medium' | 'high' | 'urgent';
export type AssignmentStatus = 'todo' | 'in_progress' | 'submitted' | 'completed';

export type AttendanceStatus = 'present' | 'absent' | 'excused';
export type ExcusedPolicy = 'exclude' | 'count_as_present' | 'count_as_absent';

export type CalendarEventCategory = 'class' | 'assignment' | 'exam' | 'study' | 'personal';

export type FocusMode = 'pomodoro' | 'short_break' | 'long_break' | 'custom' | 'stopwatch';

export type RetakePolicy = 'replace_lowest' | 'latest_only' | 'include_all';

export type ResourceSource = 'open_library' | 'openalex' | 'crossref';

export interface GradeBoundary {
  letter: string;
  minScore: number;
  points: number;
}

export interface GradingScale {
  id: string;
  name: string;
  maxPoints: number;
  boundaries: GradeBoundary[];
}

export interface StudentProfile {
  id: string;
  preferredName: string;
  institutionName?: string;
  department?: string;
  degreeProgram?: string;
  currentSemester: string;
  academicYear: string;
  expectedGraduationYear?: string;
  preferredCurrency: string;
  targetAttendancePercent: number;
  gradingScaleId: string;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Semester {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyScheduleSlot {
  id: string;
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  location?: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  creditHours: number;
  instructorName?: string;
  semesterId: string;
  semesterName: string;
  color: string;
  gradingScaleId: string;
  status: 'active' | 'completed';
  targetAttendancePercent?: number;
  weeklySchedule: WeeklyScheduleSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface ClassSession {
  id: string;
  courseId: string;
  date: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  topic?: string;
  status: AttendanceStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Assignment {
  id: string;
  title: string;
  description?: string;
  courseId?: string;
  dueDate: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD
  priority: AssignmentPriority;
  status: AssignmentStatus;
  resourceLinks: string[];
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  title: string;
  courseId?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string;
  location?: string;
  weightPercent?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeRecord {
  id: string;
  semesterId: string;
  courseId?: string;
  courseCode: string;
  courseTitle: string;
  credits: number;
  letterGrade: string;
  gradePoints: number;
  scorePercent?: number;
  isRetake: boolean;
  previousGradeId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudySession {
  id: string;
  courseId?: string;
  mode: FocusMode;
  durationSeconds: number;
  plannedSeconds?: number;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  courseId?: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  category: CalendarEventCategory;
  courseId?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  location?: string;
  notes?: string;
  recurrenceKey?: string;
  sourceRefId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningResource {
  id: string;
  source: ResourceSource;
  externalId: string;
  title: string;
  authors: string[];
  year?: number;
  doi?: string;
  url: string;
  openAccess?: boolean;
  journalOrPublisher?: string;
  coverUrl?: string;
  subjects?: string[];
  courseId?: string;
  notes?: string;
  savedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  dueSoonHours: number;
  enableDueReminders: boolean;
  enableAttendanceAlerts: boolean;
  enableStudyGoalAlerts: boolean;
  browserNotificationsEnabled: boolean;
}

export interface HealthScoreWeights {
  attendance: number;
  assignments: number;
  studyConsistency: number;
  academics: number;
}

export interface AppSettings {
  id: string; // 'default'
  theme: ThemeMode;
  excusedAttendancePolicy: ExcusedPolicy;
  defaultAttendanceTarget: number;
  dailyStudyGoalMinutes: number;
  pomodoroMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  retakePolicy: RetakePolicy;
  activeGradingScaleId: string;
  gradingScales: GradingScale[];
  notifications: NotificationPreferences;
  healthScoreWeights: HealthScoreWeights;
  updatedAt: string;
}

export interface BackupData {
  schemaVersion: number;
  exportedAt: string;
  appName: 'CampusFlow';
  data: {
    studentProfile: StudentProfile[];
    semesters: Semester[];
    courses: Course[];
    classSessions: ClassSession[];
    assignments: Assignment[];
    exams: Exam[];
    grades: GradeRecord[];
    studySessions: StudySession[];
    notes: Note[];
    calendarEvents: CalendarEvent[];
    learningResources: LearningResource[];
    settings: AppSettings[];
  };
}
