import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {
  aggregateStudyMinutesByDay,
  getTodayStudyMinutes,
  getWeeklyStudyHours,
} from '@/src/services/calculations/analytics';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {AppSettings, Course, FocusMode, StudySession} from '@/src/types/domain';

interface FocusPageProps {
  courses: Course[];
  studySessions: StudySession[];
  settings: AppSettings;
}

const MODE_LABELS: Record<FocusMode, string> = {
  pomodoro: 'Pomodoro',
  short_break: 'Short Break',
  long_break: 'Long Break',
  custom: 'Custom Timer',
  stopwatch: 'Stopwatch',
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FocusPage({courses, studySessions, settings}: FocusPageProps) {
  const {notify} = useToast();
  const [mode, setMode] = useState<FocusMode>('pomodoro');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [customMinutes, setCustomMinutes] = useState<number>(45);
  const [distractionFree, setDistractionFree] = useState(false);

  // Timestamp-accurate timer state (resilient to browser tab inactivity/throttling)
  const [isRunning, setIsRunning] = useState(false);
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [runStartedAtMs, setRunStartedAtMs] = useState<number | null>(null);
  const [sessionStartIso, setSessionStartIso] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const completingRef = useRef(false);

  const [pomoInput, setPomoInput] = useState(String(settings.pomodoroMinutes));
  const [shortInput, setShortInput] = useState(String(settings.shortBreakMinutes));
  const [longInput, setLongInput] = useState(String(settings.longBreakMinutes));
  const [goalInput, setGoalInput] = useState(String(settings.dailyStudyGoalMinutes));

  useEffect(() => {
    setPomoInput(String(settings.pomodoroMinutes));
    setShortInput(String(settings.shortBreakMinutes));
    setLongInput(String(settings.longBreakMinutes));
    setGoalInput(String(settings.dailyStudyGoalMinutes));
  }, [
    settings.pomodoroMinutes,
    settings.shortBreakMinutes,
    settings.longBreakMinutes,
    settings.dailyStudyGoalMinutes,
  ]);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const targetDurationSeconds = useMemo(() => {
    if (mode === 'pomodoro') return settings.pomodoroMinutes * 60;
    if (mode === 'short_break') return settings.shortBreakMinutes * 60;
    if (mode === 'long_break') return settings.longBreakMinutes * 60;
    if (mode === 'custom') return Math.max(1, customMinutes) * 60;
    return 0;
  }, [mode, settings, customMinutes]);

  const elapsedMs = useMemo(() => {
    if (!isRunning || runStartedAtMs === null) return accumulatedMs;
    return accumulatedMs + Math.max(0, nowMs - runStartedAtMs);
  }, [isRunning, runStartedAtMs, accumulatedMs, nowMs]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const remainingSeconds =
    mode === 'stopwatch' ? elapsedSeconds : Math.max(0, targetDurationSeconds - elapsedSeconds);

  const commitSession = useCallback(
    async (durationSec: number, completed: boolean) => {
      if (durationSec < 5) return;
      const endedAt = new Date().toISOString();
      const startedAt =
        sessionStartIso ?? new Date(Date.now() - durationSec * 1000).toISOString();

      await campusflowRepository.saveStudySession({
        courseId: selectedCourseId || undefined,
        mode,
        durationSeconds: durationSec,
        plannedSeconds: mode === 'stopwatch' ? undefined : targetDurationSeconds,
        startedAt,
        endedAt,
        completed,
      });
      notify('Focus session saved', {
        description: `${Math.round(durationSec / 60) || 1}m (${MODE_LABELS[mode]}) logged.`,
      });
    },
    [mode, selectedCourseId, sessionStartIso, targetDurationSeconds, notify],
  );

  // Sync clock on interval and visibilitychange so background tab throttling never loses accuracy
  useEffect(() => {
    if (!isRunning) return;
    const sync = () => setNowMs(Date.now());
    const interval = setInterval(sync, 250);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [isRunning]);

  // Auto-complete countdown timers when remainingSeconds hits 0
  useEffect(() => {
    if (!isRunning || mode === 'stopwatch' || completingRef.current) return;
    if (elapsedSeconds >= targetDurationSeconds && targetDurationSeconds > 0) {
      completingRef.current = true;
      setIsRunning(false);
      setAccumulatedMs(0);
      setRunStartedAtMs(null);
      setSessionStartIso(null);
      void commitSession(targetDurationSeconds, true).finally(() => {
        completingRef.current = false;
      });
    }
  }, [isRunning, mode, elapsedSeconds, targetDurationSeconds, commitSession]);

  const handleStartOrResume = () => {
    const ts = Date.now();
    if (!sessionStartIso) {
      setSessionStartIso(new Date(ts).toISOString());
    }
    setRunStartedAtMs(ts);
    setNowMs(ts);
    setIsRunning(true);
  };

  const handlePause = () => {
    if (!isRunning || runStartedAtMs === null) return;
    const ts = Date.now();
    setAccumulatedMs((prev) => prev + Math.max(0, ts - runStartedAtMs));
    setRunStartedAtMs(null);
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    setAccumulatedMs(0);
    setRunStartedAtMs(null);
    setSessionStartIso(null);
  };

  const handleFinishAndSave = async () => {
    const finalSeconds = elapsedSeconds;
    handleReset();
    if (finalSeconds >= 5) {
      await commitSession(finalSeconds, true);
    } else {
      notify('Session too short to log', {
        description: 'Run the timer for at least 5 seconds to record a session.',
        variant: 'info',
      });
    }
  };

  const handleSwitchMode = (nextMode: FocusMode) => {
    handleReset();
    setMode(nextMode);
  };

  const handleSkipSession = () => {
    handleReset();
    if (mode === 'pomodoro') setMode('short_break');
    else setMode('pomodoro');
  };

  const todayMinutes = useMemo(() => getTodayStudyMinutes(studySessions), [studySessions]);
  const weeklyHours = useMemo(() => getWeeklyStudyHours(studySessions), [studySessions]);
  const last7Days = useMemo(() => aggregateStudyMinutesByDay(studySessions, 7), [studySessions]);
  const completedFocusCount = studySessions.filter(
    (s) => s.completed && s.mode !== 'short_break' && s.mode !== 'long_break',
  ).length;
  const dailyGoalPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(1, settings.dailyStudyGoalMinutes)) * 100),
  );

  const timerDisplay = (
    <div
      className={cn(
        'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col items-center text-center space-y-6',
        distractionFree && 'w-full max-w-2xl shadow-2xl',
      )}
    >
      <div className="flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
        {(Object.keys(MODE_LABELS) as FocusMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => handleSwitchMode(m)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
              mode === m
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100',
            )}
          >
            {MODE_LABELS[m]}
          </button>
        ))}
      </div>

      {mode === 'custom' && !isRunning && elapsedSeconds === 0 && (
        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="custom-mins" className="text-slate-600 dark:text-slate-400">
            Custom duration (minutes):
          </label>
          <input
            id="custom-mins"
            type="number"
            min={1}
            max={300}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(Math.max(1, Number(e.target.value) || 1))}
            className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-sm tabular-nums"
          />
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
          {MODE_LABELS[mode]}
          {selectedCourseId && courseMap.get(selectedCourseId)
            ? ` · ${courseMap.get(selectedCourseId)!.code}`
            : ''}
        </p>
        <div
          aria-live="off"
          className="font-mono text-6xl sm:text-7xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100"
        >
          {formatClock(remainingSeconds)}
        </div>
      </div>

      <div className="w-full max-w-xs">
        <label htmlFor="focus-course" className="sr-only">
          Select course
        </label>
        <select
          id="focus-course"
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="">General study (no course)</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStartOrResume}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
          >
            <Play className="w-4 h-4" />
            {elapsedSeconds > 0 ? 'Resume' : 'Start'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handlePause}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors"
          >
            <Pause className="w-4 h-4" />
            Pause
          </button>
        )}

        {elapsedSeconds >= 5 && (
          <button
            type="button"
            onClick={handleFinishAndSave}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
          >
            <Check className="w-4 h-4" />
            Save Session
          </button>
        )}

        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset timer"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-4 h-4" />
          Reset
        </button>

        <button
          type="button"
          onClick={handleSkipSession}
          aria-label="Skip session"
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <SkipForward className="w-4 h-4" />
          Skip
        </button>

        <button
          type="button"
          onClick={() => setDistractionFree((d) => !d)}
          aria-label={distractionFree ? 'Exit distraction-free mode' : 'Enter distraction-free mode'}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {distractionFree ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          {distractionFree ? 'Exit Focus View' : 'Distraction-Free'}
        </button>
      </div>
    </div>
  );

  if (distractionFree) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center p-6">
        {timerDisplay}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Focus Room
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Timestamp-synced Pomodoro & study timer that stays accurate even when switching tabs.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {timerDisplay}

          {/* Timer Preset Customization */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-sm font-semibold mb-3">Timer & Goal Preferences</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="pref-pomo" className="block text-xs text-slate-500 mb-1">
                  Pomodoro (m)
                </label>
                <input
                  id="pref-pomo"
                  type="number"
                  min={1}
                  max={180}
                  value={pomoInput}
                  onChange={(e) => setPomoInput(e.target.value)}
                  onBlur={() => {
                    const next = Math.min(180, Math.max(1, Number(pomoInput) || 25));
                    setPomoInput(String(next));
                    if (next !== settings.pomodoroMinutes) {
                      void campusflowRepository.updateSettings({pomodoroMinutes: next});
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="pref-short" className="block text-xs text-slate-500 mb-1">
                  Short break (m)
                </label>
                <input
                  id="pref-short"
                  type="number"
                  min={1}
                  max={60}
                  value={shortInput}
                  onChange={(e) => setShortInput(e.target.value)}
                  onBlur={() => {
                    const next = Math.min(60, Math.max(1, Number(shortInput) || 5));
                    setShortInput(String(next));
                    if (next !== settings.shortBreakMinutes) {
                      void campusflowRepository.updateSettings({shortBreakMinutes: next});
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="pref-long" className="block text-xs text-slate-500 mb-1">
                  Long break (m)
                </label>
                <input
                  id="pref-long"
                  type="number"
                  min={1}
                  max={90}
                  value={longInput}
                  onChange={(e) => setLongInput(e.target.value)}
                  onBlur={() => {
                    const next = Math.min(90, Math.max(1, Number(longInput) || 15));
                    setLongInput(String(next));
                    if (next !== settings.longBreakMinutes) {
                      void campusflowRepository.updateSettings({longBreakMinutes: next});
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="pref-goal" className="block text-xs text-slate-500 mb-1">
                  Daily goal (m)
                </label>
                <input
                  id="pref-goal"
                  type="number"
                  min={10}
                  max={720}
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  onBlur={() => {
                    const next = Math.min(720, Math.max(10, Number(goalInput) || 120));
                    setGoalInput(String(next));
                    if (next !== settings.dailyStudyGoalMinutes) {
                      void campusflowRepository.updateSettings({dailyStudyGoalMinutes: next});
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm tabular-nums"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Daily & Weekly Progress + Recent Sessions */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Study Progress</h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-slate-500">Daily Focus Goal</span>
                <span className="tabular-nums">
                  {todayMinutes} / {settings.dailyStudyGoalMinutes} min ({dailyGoalPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 rounded-full transition-all"
                  style={{width: `${dailyGoalPct}%`}}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-xs text-slate-500">Weekly Study Hours</p>
                <p className="text-xl font-bold tabular-nums mt-0.5">{weeklyHours}h</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-xs text-slate-500">Completed Sessions</p>
                <p className="text-xl font-bold tabular-nums mt-0.5">{completedFocusCount}</p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 mb-2">Last 7 Days (minutes)</p>
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {last7Days.map((d) => (
                  <div key={d.date} className="rounded-md bg-slate-50 dark:bg-slate-800/70 py-2 px-1">
                    <div className="text-[10px] text-slate-500">{d.label}</div>
                    <div className="text-xs font-semibold tabular-nums mt-0.5">{d.minutes}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-base font-semibold mb-3">Recent Sessions</h3>
            {studySessions.length === 0 ? (
              <p className="text-sm text-slate-500">
                Complete or save a timer session to view your log here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {studySessions.slice(0, 12).map((s) => {
                  const course = s.courseId ? courseMap.get(s.courseId) : undefined;
                  return (
                    <li key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium truncate">
                          {MODE_LABELS[s.mode]}
                          {course ? ` · ${course.code}` : ''}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {s.startedAt.slice(0, 10)} · {Math.max(1, Math.round(s.durationSeconds / 60))}m
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete study session"
                        onClick={async () => {
                          await campusflowRepository.deleteStudySession(s.id);
                          notify('Session removed');
                        }}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
