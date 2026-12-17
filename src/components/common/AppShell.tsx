import React, {useMemo, useState} from 'react';
import {NavLink, useLocation, useNavigate} from 'react-router-dom';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  BarChart3,
  Bell,
  BookMarked,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Sun,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import {BrandLogo} from '@/src/components/common/BrandLogo';
import {OfflineBanner} from '@/src/components/common/StateViews';
import {cn} from '@/src/utils/cn';
import type {AppSettings, Assignment, ClassSession, Course, Exam, StudentProfile, StudySession, ThemeMode} from '@/src/types/domain';
import {deriveInAppNotifications} from '@/src/services/notifications/notificationService';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}

const NAV_ITEMS: NavItem[] = [
  {to: '/', label: 'Overview', icon: LayoutDashboard},
  {to: '/planner', label: 'My Planner', icon: CalendarDays},
  {to: '/tasks', label: 'Tasks', icon: CheckSquare},
  {to: '/attendance', label: 'Attendance', icon: UserCheck},
  {to: '/grades', label: 'Grades', icon: GraduationCap},
  {to: '/focus', label: 'Focus Room', icon: Timer},
  {to: '/notes', label: 'My Notes', icon: FileText},
  {to: '/analytics', label: 'Analytics', icon: BarChart3},
  {to: '/explore', label: 'Explore', icon: Compass},
  {to: '/settings', label: 'Settings', icon: Settings},
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/courses': 'Courses',
  '/planner': 'My Planner',
  '/tasks': 'Tasks',
  '/attendance': 'Attendance',
  '/grades': 'Grades',
  '/focus': 'Focus Room',
  '/notes': 'My Notes',
  '/analytics': 'Analytics',
  '/explore': 'Explore',
  '/settings': 'Settings',
};

interface AppShellProps {
  children: React.ReactNode;
  profile: StudentProfile | null;
  courses: Course[];
  assignments: Assignment[];
  exams: Exam[];
  classSessions: ClassSession[];
  studySessions: StudySession[];
  settings: AppSettings;
  isDark: boolean;
  isOffline: boolean;
  onThemeChange: (mode: ThemeMode) => void;
  onOpenQuickCourse: () => void;
}

export function AppShell({
  children,
  profile,
  courses,
  assignments,
  exams,
  classSessions,
  studySessions,
  settings,
  isDark,
  isOffline,
  onThemeChange,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const pageTitle = useMemo(() => {
    if (location.pathname.startsWith('/courses/')) return 'Course Detail';
    return ROUTE_TITLES[location.pathname] ?? 'CampusFlow';
  }, [location.pathname]);

  const notifications = useMemo(
    () =>
      deriveInAppNotifications({
        assignments,
        exams,
        courses,
        classSessions,
        studySessions,
        settings,
      }),
    [assignments, exams, courses, classSessions, studySessions, settings],
  );

  const urgentCount = notifications.filter((n) => n.severity !== 'info').length;

  const renderNavLink = (item: NavItem, isMobile = false) => {
    const Icon = item.icon;
    const linkEl = (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        onClick={() => {
          if (isMobile) setMobileDrawerOpen(false);
        }}
        className={({isActive}) =>
          cn(
            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
            isActive
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100',
            collapsed && !isMobile ? 'justify-center px-2' : '',
          )
        }
      >
        <Icon className="w-[18px] h-[18px] shrink-0" />
        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
      </NavLink>
    );

    if (collapsed && !isMobile) {
      return (
        <Tooltip.Root key={item.to} delayDuration={150}>
          <Tooltip.Trigger asChild>{linkEl}</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="right"
              sideOffset={8}
              className="z-50 rounded-md bg-slate-900 dark:bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-white dark:text-slate-900 shadow-md"
            >
              {item.label}
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    return linkEl;
  };

  return (
    <Tooltip.Provider>
      <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Primary navigation"
          className={cn(
            'hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-150',
            collapsed ? 'w-[70px]' : 'w-[244px]',
          )}
        >
          <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
            <NavLink to="/" aria-label="CampusFlow home" className="focus-visible:outline-none">
              <BrandLogo compact={collapsed} />
            </NavLink>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {NAV_ITEMS.map((item) => renderNavLink(item, false))}

            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
              {(!collapsed || false) && (
                <div className="px-3 pb-1.5 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Courses</span>
                  <span className="tabular-nums">{courses.filter((c) => c.status === 'active').length}</span>
                </div>
              )}
              {renderNavLink({to: '/courses', label: 'All Courses', icon: BookMarked}, false)}
            </div>
          </nav>

          {!collapsed && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <p className="font-medium text-slate-700 dark:text-slate-200 truncate">
                {profile?.preferredName || 'Student Workspace'}
              </p>
              <p className="truncate mt-0.5">
                {profile?.currentSemester || 'Local IndexedDB storage'}
              </p>
            </div>
          )}
        </aside>

        {/* Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full z-10">
              <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
                <BrandLogo />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
                {NAV_ITEMS.map((item) => renderNavLink(item, true))}
                <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
                  {renderNavLink({to: '/courses', label: 'All Courses', icon: BookMarked}, true)}
                </div>
              </nav>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {isOffline && <OfflineBanner />}

          <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onThemeChange(isDark ? 'light' : 'dark')}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {isDark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
              </button>

              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="View academic reminders"
                    className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Bell className="w-[18px] h-[18px]" />
                    {urgentCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                        {urgentCount > 9 ? '9+' : urgentCount}
                      </span>
                    )}
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={8}
                    className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-xl"
                  >
                    <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Academic Reminders
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {notifications.length} active
                      </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto py-1">
                      {notifications.length === 0 ? (
                        <p className="px-3 py-4 text-xs text-slate-500 text-center">
                          No urgent alerts right now.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <DropdownMenu.Item
                            key={n.id}
                            onSelect={() => navigate(n.route)}
                            className="flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none"
                          >
                            <span
                              className={cn(
                                'text-xs font-semibold',
                                n.severity === 'danger'
                                  ? 'text-red-600 dark:text-red-400'
                                  : n.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-indigo-600 dark:text-indigo-400',
                              )}
                            >
                              {n.title}
                            </span>
                            <span className="text-xs text-slate-600 dark:text-slate-400">
                              {n.detail}
                            </span>
                          </DropdownMenu.Item>
                        ))
                      )}
                    </div>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto">
            <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
              {children}
            </div>
          </main>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
