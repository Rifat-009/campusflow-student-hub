import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Download,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {ConfirmDialog, Modal} from '@/src/components/common/Modal';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {
  type BackupPreviewSummary,
  exportBackupData,
  importBackupData,
  type ImportConflictStrategy,
  validateAndPreviewBackup,
} from '@/src/services/backup/backupService';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {AppSettings, BackupData, StudentProfile, ThemeMode} from '@/src/types/domain';

interface SettingsPageProps {
  profile: StudentProfile | null;
  settings: AppSettings;
  onEditProfile: () => void;
  onThemeChange: (mode: ThemeMode) => void;
}

export function SettingsPage({
  profile,
  settings,
  onEditProfile,
  onThemeChange,
}: SettingsPageProps) {
  const {notify} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{
    parsed: BackupData;
    preview: BackupPreviewSummary;
  } | null>(null);
  const [importStrategy, setImportStrategy] =
    useState<ImportConflictStrategy>('overwrite_duplicates');
  const [importError, setImportError] = useState<string | null>(null);
  const [attTargetInput, setAttTargetInput] = useState(String(settings.defaultAttendanceTarget));
  const [studyGoalInput, setStudyGoalInput] = useState(String(settings.dailyStudyGoalMinutes));

  useEffect(() => {
    setAttTargetInput(String(settings.defaultAttendanceTarget));
    setStudyGoalInput(String(settings.dailyStudyGoalMinutes));
  }, [settings.defaultAttendanceTarget, settings.dailyStudyGoalMinutes]);

  const handleExportJson = async () => {
    const data = await exportBackupData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup exported', {
      description: 'Store this JSON file safely. Backups are your responsibility.',
    });
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = await validateAndPreviewBackup(text);
      setPendingBackup(result);
      setImportPreviewOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read backup file.';
      setImportError(msg);
      notify('Invalid backup file', {description: msg, variant: 'error'});
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBackup) return;
    const res = await importBackupData(pendingBackup.parsed, importStrategy);
    setImportPreviewOpen(false);
    setPendingBackup(null);
    notify('Backup restored', {
      description: `Imported ${res.importedCount} records into IndexedDB.`,
    });
  };

  const handleBrowserNotificationToggle = async (enabled: boolean) => {
    if (!enabled) {
      await campusflowRepository.updateSettings({
        notifications: {...settings.notifications, browserNotificationsEnabled: false},
      });
      return;
    }
    if (typeof Notification === 'undefined') {
      notify('Browser notifications unavailable', {
        description: 'This browser does not support the Notification API.',
        variant: 'info',
      });
      return;
    }
    const permission = await Notification.requestPermission();
    const granted = permission === 'granted';
    await campusflowRepository.updateSettings({
      notifications: {...settings.notifications, browserNotificationsEnabled: granted},
    });
    notify(
      granted ? 'Browser notifications enabled' : 'Notification permission declined',
      {variant: granted ? 'success' : 'info'},
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          Settings & Data Backup
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Customize appearance, academic defaults, notifications, and manage local IndexedDB backups.
        </p>
      </div>

      {/* Profile Section */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold">Student Profile</h3>
            {profile ? (
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                {profile.preferredName}
                {profile.institutionName ? ` · ${profile.institutionName}` : ''}
                {profile.department ? ` · ${profile.department}` : ''}
                {` · ${profile.currentSemester} (${profile.academicYear})`}
              </p>
            ) : (
              <p className="text-sm text-slate-500 mt-0.5">
                No student profile saved yet.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onEditProfile}
          className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          {profile ? 'Edit Profile' : 'Set Up Profile'}
        </button>
      </section>

      {/* Theme Section */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold">Appearance</h3>
        <div className="grid grid-cols-3 gap-3 max-w-md">
          {(
            [
              {id: 'light', label: 'Light', icon: Sun},
              {id: 'dark', label: 'Dark', icon: Moon},
              {id: 'system', label: 'System', icon: Monitor},
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onThemeChange(t.id)}
                className={cn(
                  'flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors',
                  active
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
                )}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Academic & Study Defaults */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="font-display text-base font-semibold">Academic & Study Defaults</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-att-target" className="block text-xs font-medium text-slate-500 mb-1">
              Default Attendance Target (%)
            </label>
            <input
              id="set-att-target"
              type="number"
              min={1}
              max={100}
              value={attTargetInput}
              onChange={(e) => setAttTargetInput(e.target.value)}
              onBlur={() => {
                const next = Math.min(100, Math.max(1, Number(attTargetInput) || 75));
                setAttTargetInput(String(next));
                if (next !== settings.defaultAttendanceTarget) {
                  void campusflowRepository.updateSettings({defaultAttendanceTarget: next});
                  notify('Default attendance target updated');
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="set-study-goal" className="block text-xs font-medium text-slate-500 mb-1">
              Daily Study Goal (minutes)
            </label>
            <input
              id="set-study-goal"
              type="number"
              min={10}
              max={720}
              value={studyGoalInput}
              onChange={(e) => setStudyGoalInput(e.target.value)}
              onBlur={() => {
                const next = Math.min(720, Math.max(10, Number(studyGoalInput) || 120));
                setStudyGoalInput(String(next));
                if (next !== settings.dailyStudyGoalMinutes) {
                  void campusflowRepository.updateSettings({dailyStudyGoalMinutes: next});
                  notify('Daily study goal updated');
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="set-scale" className="block text-xs font-medium text-slate-500 mb-1">
              Active Grading Scale
            </label>
            <select
              id="set-scale"
              value={settings.activeGradingScaleId}
              onChange={(e) =>
                campusflowRepository.updateSettings({activeGradingScaleId: e.target.value})
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {settings.gradingScales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-excused" className="block text-xs font-medium text-slate-500 mb-1">
              Excused Attendance Policy
            </label>
            <select
              id="set-excused"
              value={settings.excusedAttendancePolicy}
              onChange={(e) =>
                campusflowRepository.updateSettings({
                  excusedAttendancePolicy: e.target.value as AppSettings['excusedAttendancePolicy'],
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="exclude">Exclude excused sessions from denominator</option>
              <option value="count_as_present">Count excused as present</option>
              <option value="count_as_absent">Count excused as absent</option>
            </select>
          </div>
        </div>
      </section>

      {/* Notification Preferences */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h3 className="font-display text-base font-semibold">Reminders & Notifications</h3>
        <div className="space-y-2.5 text-sm">
          <label className="flex items-center justify-between gap-4">
            <span>Show due-soon and overdue assignment reminders in app</span>
            <input
              type="checkbox"
              checked={settings.notifications.enableDueReminders}
              onChange={(e) =>
                campusflowRepository.updateSettings({
                  notifications: {
                    ...settings.notifications,
                    enableDueReminders: e.target.checked,
                  },
                })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span>Show attendance target alerts</span>
            <input
              type="checkbox"
              checked={settings.notifications.enableAttendanceAlerts}
              onChange={(e) =>
                campusflowRepository.updateSettings({
                  notifications: {
                    ...settings.notifications,
                    enableAttendanceAlerts: e.target.checked,
                  },
                })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span>Show daily study goal reminders</span>
            <input
              type="checkbox"
              checked={settings.notifications.enableStudyGoalAlerts}
              onChange={(e) =>
                campusflowRepository.updateSettings({
                  notifications: {
                    ...settings.notifications,
                    enableStudyGoalAlerts: e.target.checked,
                  },
                })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <span className="block">Optional browser notifications (when tab is open)</span>
              <span className="text-xs text-slate-500">
                Note: Reminders run locally while CampusFlow is open and do not fire when the browser is completely closed.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.notifications.browserNotificationsEnabled}
              onChange={(e) => handleBrowserNotificationToggle(e.target.checked)}
            />
          </label>
        </div>
      </section>

      {/* JSON Backup & Restore */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold">JSON Data Backup & Restore</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Export all student records (profile, courses, semesters, attendance, tasks, exams, grades, focus sessions, notes, calendar events, saved resources, and settings) into a portable JSON file. Maintaining regular backups is the user&apos;s responsibility.
          </p>
        </div>

        {importError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
            {importError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Download className="w-4 h-4" />
            Export JSON Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="w-4 h-4" />
            Import JSON Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleSelectImportFile}
            className="hidden"
            aria-label="Choose JSON backup file"
          />
        </div>
      </section>

      {/* Privacy & Clear Data */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-base font-semibold">Privacy & Local-First Storage</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              CampusFlow stores all your personal academic data exclusively in your browser&apos;s IndexedDB. No student records are sent to any private server or third-party tracker. External network requests occur only when you actively search Open Library, OpenAlex, or Crossref inside Explore.
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-red-600 dark:text-red-400">Clear All Local Data</p>
            <p className="text-xs text-slate-500">
              Permanently erase all records from IndexedDB on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Data
          </button>
        </div>
      </section>

      {/* Backup Import Preview & Confirmation Modal */}
      <Modal
        open={importPreviewOpen}
        onOpenChange={setImportPreviewOpen}
        title="Preview Backup Before Importing"
        description="Verify the backup contents and choose how to handle existing records."
      >
        {pendingBackup && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-1.5">
              <p>
                <strong>Exported:</strong> {pendingBackup.preview.exportedAt.slice(0, 19).replace('T', ' ')}
              </p>
              <p>
                <strong>Schema version:</strong> v{pendingBackup.preview.schemaVersion}
              </p>
              <div className="grid grid-cols-2 gap-1 pt-2 tabular-nums">
                <span>Courses: {pendingBackup.preview.counts.courses}</span>
                <span>Semesters: {pendingBackup.preview.counts.semesters}</span>
                <span>Assignments: {pendingBackup.preview.counts.assignments}</span>
                <span>Exams: {pendingBackup.preview.counts.exams}</span>
                <span>Attendance logs: {pendingBackup.preview.counts.classSessions}</span>
                <span>Grades: {pendingBackup.preview.counts.grades}</span>
                <span>Study sessions: {pendingBackup.preview.counts.studySessions}</span>
                <span>Notes: {pendingBackup.preview.counts.notes}</span>
                <span>Calendar events: {pendingBackup.preview.counts.calendarEvents}</span>
                <span>Saved resources: {pendingBackup.preview.counts.learningResources}</span>
              </div>
              {pendingBackup.preview.duplicateIdsCount > 0 && (
                <p className="text-amber-600 dark:text-amber-400 pt-1 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {pendingBackup.preview.duplicateIdsCount} matching ID(s) already exist locally.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="imp-strategy" className="block text-xs font-medium mb-1">
                Conflict handling
              </label>
              <select
                id="imp-strategy"
                value={importStrategy}
                onChange={(e) => setImportStrategy(e.target.value as ImportConflictStrategy)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="overwrite_duplicates">Merge & overwrite matching IDs</option>
                <option value="skip_duplicates">Merge & keep existing IDs (skip duplicates)</option>
                <option value="replace_all">Replace entire local database with backup</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setImportPreviewOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Confirm & Import
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title="Erase all local CampusFlow data?"
        description="This permanently deletes all courses, grades, attendance, tasks, notes, and settings from IndexedDB. Export a JSON backup first if you want to keep a copy."
        confirmLabel="Erase All Data"
        destructive
        onConfirm={async () => {
          await campusflowRepository.clearAllData();
          notify('All local data cleared');
        }}
      />
    </div>
  );
}
