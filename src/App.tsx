import React, {Suspense, useEffect, useRef, useState} from 'react';
import {HashRouter, Navigate, Route, Routes} from 'react-router-dom';
import {AppShell} from '@/src/components/common/AppShell';
import {ErrorBoundary} from '@/src/components/common/ErrorBoundary';
import {ErrorState, LoadingRows} from '@/src/components/common/StateViews';
import {ToastProvider} from '@/src/components/common/ToastProvider';
import {CourseFormModal} from '@/src/components/courses/CourseFormModal';
import {OnboardingModal} from '@/src/components/dashboard/OnboardingModal';
import {useCampusData} from '@/src/hooks/useCampusData';
import {useThemeSync} from '@/src/hooks/useTheme';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {deriveInAppNotifications} from '@/src/services/notifications/notificationService';
import {OverviewPage} from '@/src/pages/OverviewPage';
import type {Course, ThemeMode} from '@/src/types/domain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{default: T}>,
) {
  return React.lazy(async () => {
    try {
      return await importer();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
      return await importer();
    }
  });
}

const CoursesPage = lazyWithRetry(() =>
  import('@/src/pages/CoursesPage').then((m) => ({default: m.CoursesPage})),
);
const CourseDetailPage = lazyWithRetry(() =>
  import('@/src/pages/CourseDetailPage').then((m) => ({default: m.CourseDetailPage})),
);
const PlannerPage = lazyWithRetry(() =>
  import('@/src/pages/PlannerPage').then((m) => ({default: m.PlannerPage})),
);
const TasksPage = lazyWithRetry(() =>
  import('@/src/pages/TasksPage').then((m) => ({default: m.TasksPage})),
);
const AttendancePage = lazyWithRetry(() =>
  import('@/src/pages/AttendancePage').then((m) => ({default: m.AttendancePage})),
);
const GradesPage = lazyWithRetry(() =>
  import('@/src/pages/GradesPage').then((m) => ({default: m.GradesPage})),
);
const FocusPage = lazyWithRetry(() =>
  import('@/src/pages/FocusPage').then((m) => ({default: m.FocusPage})),
);
const NotesPage = lazyWithRetry(() =>
  import('@/src/pages/NotesPage').then((m) => ({default: m.NotesPage})),
);
const AnalyticsPage = lazyWithRetry(() =>
  import('@/src/pages/AnalyticsPage').then((m) => ({default: m.AnalyticsPage})),
);
const ExplorePage = lazyWithRetry(() =>
  import('@/src/pages/ExplorePage').then((m) => ({default: m.ExplorePage})),
);
const SettingsPage = lazyWithRetry(() =>
  import('@/src/pages/SettingsPage').then((m) => ({default: m.SettingsPage})),
);

function CampusFlowRouterContent() {
  const data = useCampusData();
  const {isDark} = useThemeSync(data.settings.theme);

  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const sentBrowserNotifsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!data.ready) return;
    if (!data.settings.notifications.browserNotificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const alerts = deriveInAppNotifications({
      assignments: data.assignments,
      exams: data.exams,
      courses: data.courses,
      classSessions: data.classSessions,
      studySessions: data.studySessions,
      settings: data.settings,
    }).filter((item) => item.severity === 'danger' || item.severity === 'warning');

    let dispatched = 0;
    for (const alert of alerts) {
      if (sentBrowserNotifsRef.current.has(alert.id)) continue;
      if (dispatched >= 3) break;
      sentBrowserNotifsRef.current.add(alert.id);
      dispatched += 1;
      try {
        new Notification(alert.title, {
          body: alert.detail,
          tag: alert.id,
        });
      } catch {
        // Ignore environments where Notification constructor throws
      }
    }
  }, [
    data.ready,
    data.assignments,
    data.exams,
    data.courses,
    data.classSessions,
    data.studySessions,
    data.settings,
  ]);

  const handleThemeChange = async (mode: ThemeMode) => {
    await campusflowRepository.updateSettings({theme: mode});
  };

  const openNewCourse = () => {
    setEditingCourse(null);
    setCourseModalOpen(true);
  };

  const openEditCourse = (course: Course) => {
    setEditingCourse(course);
    setCourseModalOpen(true);
  };

  if (data.initError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-lg w-full">
          <ErrorState
            title="Local storage initialization failed"
            message={data.initError}
            onRetry={() => window.location.reload()}
          />
        </div>
      </div>
    );
  }

  return (
    <AppShell
      profile={data.profile}
      courses={data.courses}
      assignments={data.assignments}
      exams={data.exams}
      classSessions={data.classSessions}
      studySessions={data.studySessions}
      settings={data.settings}
      isDark={isDark}
      isOffline={isOffline}
      onThemeChange={handleThemeChange}
      onOpenQuickCourse={openNewCourse}
    >
      {!data.ready ? (
        <LoadingRows rows={6} />
      ) : (
        <Suspense fallback={<LoadingRows rows={5} />}>
          <Routes>
            <Route
              path="/"
              element={
                <OverviewPage
                  profile={data.profile}
                  semesters={data.semesters}
                  courses={data.courses}
                  classSessions={data.classSessions}
                  assignments={data.assignments}
                  exams={data.exams}
                  grades={data.grades}
                  studySessions={data.studySessions}
                  calendarEvents={data.calendarEvents}
                  settings={data.settings}
                  isDark={isDark}
                  onOpenOnboarding={() => setOnboardingOpen(true)}
                  onOpenNewCourse={openNewCourse}
                />
              }
            />
            <Route
              path="/courses"
              element={
                <CoursesPage
                  courses={data.courses}
                  classSessions={data.classSessions}
                  assignments={data.assignments}
                  settings={data.settings}
                  onAddCourse={openNewCourse}
                  onEditCourse={openEditCourse}
                />
              }
            />
            <Route
              path="/courses/:courseId"
              element={
                <CourseDetailPage
                  courses={data.courses}
                  classSessions={data.classSessions}
                  assignments={data.assignments}
                  grades={data.grades}
                  studySessions={data.studySessions}
                  notes={data.notes}
                  settings={data.settings}
                  onEditCourse={openEditCourse}
                />
              }
            />
            <Route
              path="/planner"
              element={
                <PlannerPage
                  courses={data.courses}
                  semesters={data.semesters}
                  calendarEvents={data.calendarEvents}
                  assignments={data.assignments}
                  exams={data.exams}
                />
              }
            />
            <Route
              path="/tasks"
              element={<TasksPage assignments={data.assignments} courses={data.courses} />}
            />
            <Route
              path="/attendance"
              element={
                <AttendancePage
                  courses={data.courses}
                  classSessions={data.classSessions}
                  settings={data.settings}
                  isDark={isDark}
                  onAddCourse={openNewCourse}
                />
              }
            />
            <Route
              path="/grades"
              element={
                <GradesPage
                  semesters={data.semesters}
                  courses={data.courses}
                  grades={data.grades}
                  settings={data.settings}
                />
              }
            />
            <Route
              path="/focus"
              element={
                <FocusPage
                  courses={data.courses}
                  studySessions={data.studySessions}
                  settings={data.settings}
                />
              }
            />
            <Route
              path="/notes"
              element={<NotesPage notes={data.notes} courses={data.courses} />}
            />
            <Route
              path="/analytics"
              element={
                <AnalyticsPage
                  courses={data.courses}
                  semesters={data.semesters}
                  classSessions={data.classSessions}
                  assignments={data.assignments}
                  grades={data.grades}
                  studySessions={data.studySessions}
                  settings={data.settings}
                  isDark={isDark}
                />
              }
            />
            <Route
              path="/explore"
              element={
                <ExplorePage
                  courses={data.courses}
                  savedResources={data.learningResources}
                />
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  profile={data.profile}
                  settings={data.settings}
                  onEditProfile={() => setOnboardingOpen(true)}
                  onThemeChange={handleThemeChange}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      )}

      <OnboardingModal
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        existingProfile={data.profile}
        gradingScales={data.settings.gradingScales}
      />

      <CourseFormModal
        open={courseModalOpen}
        onOpenChange={setCourseModalOpen}
        existingCourse={editingCourse}
        semesters={data.semesters}
        gradingScales={data.settings.gradingScales}
        defaultTargetAttendance={data.settings.defaultAttendanceTarget}
        defaultScaleId={data.settings.activeGradingScaleId}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <HashRouter>
          <CampusFlowRouterContent />
        </HashRouter>
      </ToastProvider>
    </ErrorBoundary>
  );
}
