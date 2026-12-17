import React, {useMemo, useState} from 'react';
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {ConfirmDialog, Modal} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {calendarEventSchema, examSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {generateIcsContent} from '@/src/services/calculations/ics';
import {getRemainingDaysLabel} from '@/src/services/calculations/analytics';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {
  Assignment,
  CalendarEvent,
  CalendarEventCategory,
  Course,
  Exam,
  Semester,
} from '@/src/types/domain';

type PlannerView = 'day' | 'week' | 'month' | 'agenda';
type EventFormValues = z.infer<typeof calendarEventSchema>;
type ExamFormValues = z.infer<typeof examSchema>;

const CATEGORY_META: Record<CalendarEventCategory, {label: string; dot: string}> = {
  class: {label: 'Class', dot: '#4F46E5'},
  assignment: {label: 'Assignment', dot: '#D97706'},
  exam: {label: 'Exam', dot: '#DC2626'},
  study: {label: 'Study', dot: '#0D9488'},
  personal: {label: 'Personal', dot: '#64748B'},
};

interface PlannerUnifiedItem {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  category: CalendarEventCategory;
  location?: string;
  courseId?: string;
  draggableEvent?: CalendarEvent;
  sourceExam?: Exam;
}

function DraggableEventChip({
  item,
  onClick,
}: {
  item: PlannerUnifiedItem;
  onClick: () => void;
}) {
  const {attributes, listeners, setNodeRef, transform, isDragging} = useDraggable({
    id: item.draggableEvent ? `ev:${item.draggableEvent.id}` : `ro:${item.id}`,
    disabled: !item.draggableEvent,
    data: {event: item.draggableEvent},
  });

  const style: React.CSSProperties = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(item.draggableEvent ? listeners : {})}
      {...(item.draggableEvent ? attributes : {})}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        'w-full text-left rounded-md px-2 py-1 text-[11px] font-medium truncate border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors',
        item.draggableEvent ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
    >
      <span
        className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle"
        style={{backgroundColor: CATEGORY_META[item.category].dot}}
      />
      <span className="tabular-nums text-slate-500 dark:text-slate-400 mr-1">{item.startTime}</span>
      <span className="text-slate-900 dark:text-slate-100">{item.title}</span>
    </div>
  );
}

function DroppableDayCell({
  dateKey,
  children,
  className,
}: {
  dateKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const {setNodeRef, isOver} = useDroppable({id: `day:${dateKey}`});
  return (
    <div
      ref={setNodeRef}
      className={cn(className, isOver && 'ring-2 ring-indigo-500 ring-inset bg-indigo-50/40 dark:bg-indigo-950/20')}
    >
      {children}
    </div>
  );
}

interface PlannerPageProps {
  courses: Course[];
  semesters: Semester[];
  calendarEvents: CalendarEvent[];
  assignments: Assignment[];
  exams: Exam[];
}

export function PlannerPage({
  courses,
  semesters,
  calendarEvents,
  assignments,
  exams,
}: PlannerPageProps) {
  const {notify} = useToast();
  const [view, setView] = useState<PlannerView>('week');
  const [cursorDate, setCursorDate] = useState<Date>(new Date());
  const [search, setSearch] = useState('');
  const [activeCategories, setActiveCategories] = useState<Set<CalendarEventCategory>>(
    new Set(['class', 'assignment', 'exam', 'study', 'personal']),
  );

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{type: 'event' | 'exam'; id: string; title: string} | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, {activationConstraint: {distance: 6}}));
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const eventForm = useForm<EventFormValues>({
    resolver: zodResolver(calendarEventSchema) as never,
    defaultValues: {
      title: '',
      category: 'study',
      courseId: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '10:00',
      location: '',
      notes: '',
    },
  });

  const examForm = useForm<ExamFormValues>({
    resolver: zodResolver(examSchema) as never,
    defaultValues: {
      title: '',
      courseId: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '11:00',
      location: '',
      weightPercent: 25,
      notes: '',
    },
  });

  // Unify calendarEvents, assignments, and exams into planner items
  const allItems = useMemo<PlannerUnifiedItem[]>(() => {
    const items: PlannerUnifiedItem[] = calendarEvents.map((ev) => ({
      id: ev.id,
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      category: ev.category,
      location: ev.location,
      courseId: ev.courseId,
      draggableEvent: ev,
    }));

    for (const a of assignments) {
      if (a.status === 'completed') continue;
      const datePart = a.dueDate.slice(0, 10);
      const timePart = a.dueDate.length > 10 ? a.dueDate.slice(11, 16) : '23:59';
      items.push({
        id: `assign_${a.id}`,
        title: `Due: ${a.title}`,
        date: datePart,
        startTime: timePart,
        endTime: timePart,
        category: 'assignment',
        courseId: a.courseId,
      });
    }

    for (const ex of exams) {
      items.push({
        id: `exam_${ex.id}`,
        title: ex.title,
        date: ex.date,
        startTime: ex.startTime,
        endTime: ex.endTime || ex.startTime,
        category: 'exam',
        location: ex.location,
        courseId: ex.courseId,
        sourceExam: ex,
      });
    }

    const q = search.trim().toLowerCase();
    return items
      .filter((it) => activeCategories.has(it.category))
      .filter((it) => {
        if (!q) return true;
        const course = it.courseId ? courseMap.get(it.courseId) : undefined;
        return (
          it.title.toLowerCase().includes(q) ||
          (it.location ?? '').toLowerCase().includes(q) ||
          (course?.code.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  }, [calendarEvents, assignments, exams, activeCategories, search, courseMap]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, PlannerUnifiedItem[]>();
    for (const item of allItems) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [allItems]);

  const toggleCategory = (cat: CalendarEventCategory) => {
    setActiveCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) {
        if (next.size > 1) next.delete(cat);
      } else {
        next.add(cat);
      }
      return next;
    });
  };

  const openNewEvent = (dateStr?: string) => {
    setEditingEvent(null);
    eventForm.reset({
      title: '',
      category: 'study',
      courseId: '',
      date: dateStr ?? format(cursorDate, 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '10:00',
      location: '',
      notes: '',
    });
    setEventModalOpen(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    eventForm.reset({
      title: ev.title,
      category: ev.category,
      courseId: ev.courseId ?? '',
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location ?? '',
      notes: ev.notes ?? '',
    });
    setEventModalOpen(true);
  };

  const openNewExam = () => {
    setEditingExam(null);
    examForm.reset({
      title: '',
      courseId: '',
      date: format(cursorDate, 'yyyy-MM-dd'),
      startTime: '09:00',
      endTime: '11:00',
      location: '',
      weightPercent: 25,
      notes: '',
    });
    setExamModalOpen(true);
  };

  const openEditExam = (ex: Exam) => {
    setEditingExam(ex);
    examForm.reset({
      title: ex.title,
      courseId: ex.courseId ?? '',
      date: ex.date,
      startTime: ex.startTime,
      endTime: ex.endTime ?? '',
      location: ex.location ?? '',
      weightPercent: ex.weightPercent,
      notes: ex.notes ?? '',
    });
    setExamModalOpen(true);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const {active, over} = event;
    if (!over) return;
    const overId = String(over.id);
    if (!overId.startsWith('day:')) return;
    const newDate = overId.replace('day:', '');
    const dragged = active.data.current?.event as CalendarEvent | undefined;
    if (!dragged || dragged.date === newDate) return;

    await campusflowRepository.saveCalendarEvent({
      ...dragged,
      date: newDate,
    });
    notify('Event rescheduled', {description: `${dragged.title} moved to ${newDate}`});
  };

  const handleSyncRecurringCourses = async () => {
    const currentSem = semesters.find((s) => s.isCurrent) ?? semesters[0];
    const startStr = currentSem?.startDate ?? format(new Date(), 'yyyy-MM-dd');
    const endStr = currentSem?.endDate ?? format(addDays(new Date(), 90), 'yyyy-MM-dd');
    let added = 0;
    for (const c of courses.filter((crs) => crs.status === 'active')) {
      added += await campusflowRepository.syncCourseScheduleToCalendar(c, startStr, endStr);
    }
    notify(
      added > 0 ? `Synced ${added} class events` : 'Weekly schedules already up to date',
      {variant: 'info'},
    );
  };

  const handleExportIcs = () => {
    const icsEvents: CalendarEvent[] = [
      ...calendarEvents,
      ...exams.map((ex) => ({
        id: `exam_${ex.id}`,
        title: `Exam: ${ex.title}`,
        category: 'exam' as const,
        courseId: ex.courseId,
        date: ex.date,
        startTime: ex.startTime,
        endTime: ex.endTime || ex.startTime,
        location: ex.location,
        notes: ex.notes,
        createdAt: ex.createdAt,
        updatedAt: ex.updatedAt,
      })),
    ];
    const content = generateIcsContent(icsEvents, courses);
    const blob = new Blob([content], {type: 'text/calendar;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusflow-schedule-${format(new Date(), 'yyyy-MM-dd')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Calendar exported (.ics)', {description: `${icsEvents.length} events exported.`});
  };

  const stepPeriod = (dir: -1 | 1) => {
    if (view === 'day') setCursorDate((d) => (dir === 1 ? addDays(d, 1) : subDays(d, 1)));
    else if (view === 'week') setCursorDate((d) => (dir === 1 ? addDays(d, 7) : subDays(d, 7)));
    else setCursorDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
  };

  const weekDays = useMemo(() => {
    const start = startOfWeek(cursorDate, {weekStartsOn: 1});
    return eachDayOfInterval({start, end: addDays(start, 6)});
  }, [cursorDate]);

  const monthDays = useMemo(() => {
    const monthStart = startOfMonth(cursorDate);
    const monthEnd = endOfMonth(cursorDate);
    return eachDayOfInterval({
      start: startOfWeek(monthStart, {weekStartsOn: 1}),
      end: endOfWeek(monthEnd, {weekStartsOn: 1}),
    });
  }, [cursorDate]);

  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const cursorKey = format(cursorDate, 'yyyy-MM-dd');

  return (
    <div className="space-y-5">
      {/* Header & Primary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Smart Academic Planner
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Drag calendar events between days to reschedule, manage exams, and export to ICS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncRecurringCourses}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Class Schedules
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export ICS
          </button>
          <button
            type="button"
            onClick={openNewExam}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Exam
          </button>
          <button
            type="button"
            onClick={() => openNewEvent()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Event
          </button>
        </div>
      </div>

      {/* View Switcher, Date Nav, Search & Category Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Previous period"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Next period"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h3 className="font-display text-base font-semibold ml-2">
              {view === 'day'
                ? format(cursorDate, 'EEEE, MMM d, yyyy')
                : format(cursorDate, 'MMMM yyyy')}
            </h3>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start">
            {(['day', 'week', 'month', 'agenda'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap',
                  view === v
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400',
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events or courses..."
              aria-label="Search planner events"
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_META) as CalendarEventCategory[]).map((cat) => {
              const active = activeCategories.has(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors',
                    active
                      ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-400 hover:text-slate-600',
                  )}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{backgroundColor: CATEGORY_META[cat].dot}}
                  />
                  {CATEGORY_META[cat].label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Calendar Views */}
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        {view === 'day' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-semibold text-sm">{format(cursorDate, 'EEEE, MMMM d')}</h4>
              <button
                type="button"
                onClick={() => openNewEvent(cursorKey)}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                + Add event on this day
              </button>
            </div>
            {(itemsByDate.get(cursorKey) ?? []).length === 0 ? (
              <EmptyState
                icon={CalendarIcon}
                title="No items scheduled for this day"
                description="Add a study block, class, or personal event."
                actionLabel="Add Event"
                onAction={() => openNewEvent(cursorKey)}
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {(itemsByDate.get(cursorKey) ?? []).map((item) => (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{backgroundColor: CATEGORY_META[item.category].dot}}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {item.startTime} – {item.endTime}
                          {item.location ? ` · ${item.location}` : ''}
                          {` · ${CATEGORY_META[item.category].label}`}
                        </p>
                      </div>
                    </div>
                    {item.draggableEvent && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEvent(item.draggableEvent!)}
                          aria-label="Edit event"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              type: 'event',
                              id: item.draggableEvent!.id,
                              title: item.title,
                            })
                          }
                          aria-label="Delete event"
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {item.sourceExam && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditExam(item.sourceExam!)}
                          aria-label="Edit exam"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              type: 'exam',
                              id: item.sourceExam!.id,
                              title: item.title,
                            })
                          }
                          aria-label="Delete exam"
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {view === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {weekDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const dayItems = itemsByDate.get(key) ?? [];
              const isToday = key === todayKey;
              return (
                <DroppableDayCell
                  key={key}
                  dateKey={key}
                  className={cn(
                    'rounded-xl border bg-white dark:bg-slate-900 p-3 min-h-[190px] flex flex-col gap-2',
                    isToday
                      ? 'border-indigo-500 dark:border-indigo-400'
                      : 'border-slate-200 dark:border-slate-800',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'text-xs font-semibold tabular-nums',
                        isToday ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-700 dark:text-slate-300',
                      )}
                    >
                      {format(day, 'EEE d')}
                    </span>
                    <button
                      type="button"
                      onClick={() => openNewEvent(key)}
                      aria-label={`Add event on ${key}`}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5 flex-1">
                    {dayItems.map((item) => (
                      <DraggableEventChip
                        key={item.id}
                        item={item}
                        onClick={() => {
                          if (item.draggableEvent) openEditEvent(item.draggableEvent);
                          else if (item.sourceExam) openEditExam(item.sourceExam);
                        }}
                      />
                    ))}
                  </div>
                </DroppableDayCell>
              );
            })}
          </div>
        )}

        {view === 'month' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d} className="px-2 py-2 text-xs font-semibold text-slate-500 text-center">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthDays.map((day) => {
                  const key = format(day, 'yyyy-MM-dd');
                  const dayItems = itemsByDate.get(key) ?? [];
                  const inMonth = isSameMonth(day, cursorDate);
                  const isToday = key === todayKey;
                  return (
                    <DroppableDayCell
                      key={key}
                      dateKey={key}
                      className={cn(
                        'min-h-[108px] border-b border-r border-slate-100 dark:border-slate-800 p-1.5 flex flex-col gap-1',
                        !inMonth && 'bg-slate-50/70 dark:bg-slate-950/40 opacity-60',
                      )}
                    >
                      <div className="flex items-center justify-between px-1">
                        <span
                          className={cn(
                            'text-xs font-medium tabular-nums',
                            isToday
                              ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                              : 'text-slate-600 dark:text-slate-400',
                          )}
                        >
                          {format(day, 'd')}
                        </span>
                        <button
                          type="button"
                          onClick={() => openNewEvent(key)}
                          aria-label={`Add event on ${key}`}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="space-y-1">
                        {dayItems.slice(0, 3).map((item) => (
                          <DraggableEventChip
                            key={item.id}
                            item={item}
                            onClick={() => {
                              if (item.draggableEvent) openEditEvent(item.draggableEvent);
                              else if (item.sourceExam) openEditExam(item.sourceExam);
                            }}
                          />
                        ))}
                        {dayItems.length > 3 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCursorDate(day);
                              setView('day');
                            }}
                            className="text-[11px] text-indigo-600 dark:text-indigo-400 px-1 hover:underline"
                          >
                            +{dayItems.length - 3} more
                          </button>
                        )}
                      </div>
                    </DroppableDayCell>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {view === 'agenda' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            {allItems.length === 0 ? (
              <EmptyState
                icon={CalendarIcon}
                title="No upcoming schedule items"
                description="Add events, exams, assignments, or sync course class schedules."
                actionLabel="Add Event"
                onAction={() => openNewEvent()}
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {allItems.map((item) => (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{backgroundColor: CATEGORY_META[item.category].dot}}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {format(parseISO(item.date), 'EEE, MMM d, yyyy')} · {item.startTime}–{item.endTime}
                          {item.location ? ` · ${item.location}` : ''}
                          {` · ${CATEGORY_META[item.category].label}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {getRemainingDaysLabel(item.date)}
                      </span>
                      {item.draggableEvent && (
                        <button
                          type="button"
                          onClick={() => openEditEvent(item.draggableEvent!)}
                          aria-label="Edit event"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {item.sourceExam && (
                        <button
                          type="button"
                          onClick={() => openEditExam(item.sourceExam!)}
                          aria-label="Edit exam"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DndContext>

      {/* Event Modal */}
      <Modal
        open={eventModalOpen}
        onOpenChange={setEventModalOpen}
        title={editingEvent ? 'Edit Event' : 'Add Calendar Event'}
      >
        <form
          onSubmit={eventForm.handleSubmit(async (vals) => {
            await campusflowRepository.saveCalendarEvent({
              id: editingEvent?.id,
              title: vals.title,
              category: vals.category,
              courseId: vals.courseId || undefined,
              date: vals.date,
              startTime: vals.startTime,
              endTime: vals.endTime,
              location: vals.location || undefined,
              notes: vals.notes || undefined,
            });
            notify(editingEvent ? 'Event updated' : 'Event created');
            setEventModalOpen(false);
          })}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ev-title" className="block text-sm font-medium mb-1">
              Title *
            </label>
            <input
              id="ev-title"
              {...eventForm.register('title')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {eventForm.formState.errors.title && (
              <p className="text-xs text-red-600 mt-1">{eventForm.formState.errors.title.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ev-cat" className="block text-sm font-medium mb-1">
                Category
              </label>
              <select
                id="ev-cat"
                {...eventForm.register('category')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="class">Class</option>
                <option value="study">Study session</option>
                <option value="assignment">Assignment block</option>
                <option value="exam">Exam</option>
                <option value="personal">Personal event</option>
              </select>
            </div>
            <div>
              <label htmlFor="ev-crs" className="block text-sm font-medium mb-1">
                Course (optional)
              </label>
              <select
                id="ev-crs"
                {...eventForm.register('courseId')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="ev-date" className="block text-sm font-medium mb-1">
                Date *
              </label>
              <input
                id="ev-date"
                type="date"
                {...eventForm.register('date')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {eventForm.formState.errors.date && (
                <p className="text-xs text-red-600 mt-1">{eventForm.formState.errors.date.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="ev-start" className="block text-sm font-medium mb-1">
                Start *
              </label>
              <input
                id="ev-start"
                type="time"
                {...eventForm.register('startTime')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {eventForm.formState.errors.startTime && (
                <p className="text-xs text-red-600 mt-1">{eventForm.formState.errors.startTime.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="ev-end" className="block text-sm font-medium mb-1">
                End *
              </label>
              <input
                id="ev-end"
                type="time"
                {...eventForm.register('endTime')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {eventForm.formState.errors.endTime && (
                <p className="text-xs text-red-600 mt-1">{eventForm.formState.errors.endTime.message}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="ev-loc" className="block text-sm font-medium mb-1">
              Location (optional)
            </label>
            <input
              id="ev-loc"
              {...eventForm.register('location')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="ev-notes" className="block text-sm font-medium mb-1">
              Notes (optional)
            </label>
            <textarea
              id="ev-notes"
              rows={2}
              {...eventForm.register('notes')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {editingEvent ? (
              <button
                type="button"
                onClick={() => {
                  setEventModalOpen(false);
                  setDeleteTarget({type: 'event', id: editingEvent.id, title: editingEvent.title});
                }}
                className="text-sm text-red-600 hover:underline"
              >
                Delete event
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Save Event
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Exam Modal */}
      <Modal
        open={examModalOpen}
        onOpenChange={setExamModalOpen}
        title={editingExam ? 'Edit Exam' : 'Schedule Exam'}
      >
        <form
          onSubmit={examForm.handleSubmit(async (vals) => {
            await campusflowRepository.saveExam({
              id: editingExam?.id,
              title: vals.title,
              courseId: vals.courseId || undefined,
              date: vals.date,
              startTime: vals.startTime,
              endTime: vals.endTime || undefined,
              location: vals.location || undefined,
              weightPercent: vals.weightPercent,
              notes: vals.notes || undefined,
            });
            notify(editingExam ? 'Exam updated' : 'Exam scheduled');
            setExamModalOpen(false);
          })}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ex-title" className="block text-sm font-medium mb-1">
              Exam title *
            </label>
            <input
              id="ex-title"
              {...examForm.register('title')}
              placeholder="e.g. Midterm Exam"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {examForm.formState.errors.title && (
              <p className="text-xs text-red-600 mt-1">{examForm.formState.errors.title.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ex-crs" className="block text-sm font-medium mb-1">
                Course
              </label>
              <select
                id="ex-crs"
                {...examForm.register('courseId')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">General</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ex-weight" className="block text-sm font-medium mb-1">
                Weight (%)
              </label>
              <input
                id="ex-weight"
                type="number"
                min={0}
                max={100}
                {...examForm.register('weightPercent')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {examForm.formState.errors.weightPercent && (
                <p className="text-xs text-red-600 mt-1">{examForm.formState.errors.weightPercent.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="ex-date" className="block text-sm font-medium mb-1">
                Date *
              </label>
              <input
                id="ex-date"
                type="date"
                {...examForm.register('date')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {examForm.formState.errors.date && (
                <p className="text-xs text-red-600 mt-1">{examForm.formState.errors.date.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="ex-start" className="block text-sm font-medium mb-1">
                Start *
              </label>
              <input
                id="ex-start"
                type="time"
                {...examForm.register('startTime')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {examForm.formState.errors.startTime && (
                <p className="text-xs text-red-600 mt-1">{examForm.formState.errors.startTime.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="ex-end" className="block text-sm font-medium mb-1">
                End
              </label>
              <input
                id="ex-end"
                type="time"
                {...examForm.register('endTime')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ex-loc" className="block text-sm font-medium mb-1">
              Room / Location
            </label>
            <input
              id="ex-loc"
              {...examForm.register('location')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="ex-notes" className="block text-sm font-medium mb-1">
              Syllabus / Notes (optional)
            </label>
            <textarea
              id="ex-notes"
              rows={2}
              {...examForm.register('notes')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {editingExam ? (
              <button
                type="button"
                onClick={() => {
                  setExamModalOpen(false);
                  setDeleteTarget({type: 'exam', id: editingExam.id, title: editingExam.title});
                }}
                className="text-sm text-red-600 hover:underline"
              >
                Delete exam
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExamModalOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Save Exam
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.title ?? 'item'}?`}
        description="This action permanently removes this item from your planner."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          if (deleteTarget.type === 'event') {
            await campusflowRepository.deleteCalendarEvent(deleteTarget.id);
          } else {
            await campusflowRepository.deleteExam(deleteTarget.id);
          }
          notify('Deleted from planner');
        }}
      />
    </div>
  );
}
