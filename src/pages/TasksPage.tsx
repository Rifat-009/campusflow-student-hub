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
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Edit2,
  ExternalLink,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {ConfirmDialog, Modal} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {assignmentSchema} from '@/src/schemas/validation';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {getRemainingDaysLabel, isAssignmentOverdue} from '@/src/services/calculations/analytics';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {
  Assignment,
  AssignmentPriority,
  AssignmentStatus,
  Course,
} from '@/src/types/domain';

type TaskFormValues = z.infer<typeof assignmentSchema>;
type TaskView = 'list' | 'kanban' | 'calendar';

const STATUS_COLUMNS: {status: AssignmentStatus; label: string}[] = [
  {status: 'todo', label: 'To Do'},
  {status: 'in_progress', label: 'In Progress'},
  {status: 'submitted', label: 'Submitted'},
  {status: 'completed', label: 'Completed'},
];

const PRIORITY_TEXT: Record<AssignmentPriority, string> = {
  low: 'text-slate-500 dark:text-slate-400',
  medium: 'text-indigo-600 dark:text-indigo-400',
  high: 'text-amber-600 dark:text-amber-400',
  urgent: 'text-red-600 dark:text-red-400',
};

function KanbanCard({
  task,
  course,
  onEdit,
  onDelete,
}: {
  task: Assignment;
  course?: Course;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const {attributes, listeners, setNodeRef, transform, isDragging} = useDraggable({
    id: task.id,
  });

  const style: React.CSSProperties = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    opacity: isDragging ? 0.6 : 1,
  };

  const overdue = isAssignmentOverdue(task);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
          {task.title}
        </p>
        <div className="flex items-center gap-0.5 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${task.title}`}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
            className="p-1 text-slate-400 hover:text-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
        {course && <span className="font-mono font-semibold">{course.code}</span>}
        {course && <span aria-hidden="true">·</span>}
        <span className={cn('capitalize font-medium', PRIORITY_TEXT[task.priority])}>
          {task.priority}
        </span>
        <span aria-hidden="true">·</span>
        <span className={cn('tabular-nums', overdue && 'text-red-600 dark:text-red-400 font-semibold')}>
          {getRemainingDaysLabel(task.dueDate)}
        </span>
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  label,
  tasks,
  courseMap,
  onEdit,
  onDelete,
}: {
  status: AssignmentStatus;
  label: string;
  tasks: Assignment[];
  courseMap: Map<string, Course>;
  onEdit: (a: Assignment) => void;
  onDelete: (a: Assignment) => void;
}) {
  const {setNodeRef, isOver} = useDroppable({id: status});

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/50 p-3 min-h-[320px] flex flex-col gap-2.5',
        isOver && 'ring-2 ring-indigo-500',
      )}
    >
      <div className="flex items-center justify-between px-1">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</h4>
        <span className="text-xs text-slate-500 tabular-nums">{tasks.length}</span>
      </div>
      <div className="space-y-2 flex-1">
        {tasks.map((t) => (
          <KanbanCard
            key={t.id}
            task={t}
            course={t.courseId ? courseMap.get(t.courseId) : undefined}
            onEdit={() => onEdit(t)}
            onDelete={() => onDelete(t)}
          />
        ))}
      </div>
    </div>
  );
}

interface TasksPageProps {
  assignments: Assignment[];
  courses: Course[];
}

export function TasksPage({assignments, courses}: TasksPageProps) {
  const {notify} = useToast();
  const [view, setView] = useState<TaskView>('list');
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Assignment | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<Assignment | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, {activationConstraint: {distance: 6}}));
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(assignmentSchema) as never,
    defaultValues: {
      title: '',
      description: '',
      courseId: '',
      dueDate: format(new Date(), 'yyyy-MM-dd'),
      priority: 'medium',
      status: 'todo',
      resourceLinksText: '',
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...assignments]
      .filter((a) => {
        if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;
        if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          (a.description ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortOrder === 'asc'
          ? a.dueDate.localeCompare(b.dueDate)
          : b.dueDate.localeCompare(a.dueDate),
      );
  }, [assignments, search, courseFilter, priorityFilter, sortOrder]);

  const completionPct = useMemo(() => {
    if (assignments.length === 0) return 0;
    const done = assignments.filter(
      (a) => a.status === 'completed' || a.status === 'submitted',
    ).length;
    return Math.round((done / assignments.length) * 100);
  }, [assignments]);

  const openCreate = () => {
    setEditingTask(null);
    form.reset({
      title: '',
      description: '',
      courseId: '',
      dueDate: format(new Date(), 'yyyy-MM-dd'),
      priority: 'medium',
      status: 'todo',
      resourceLinksText: '',
    });
    setModalOpen(true);
  };

  const openEdit = (task: Assignment) => {
    setEditingTask(task);
    form.reset({
      title: task.title,
      description: task.description ?? '',
      courseId: task.courseId ?? '',
      dueDate: task.dueDate.slice(0, 10),
      priority: task.priority,
      status: task.status,
      resourceLinksText: task.resourceLinks.join('\n'),
    });
    setModalOpen(true);
  };

  const handleKanbanDragEnd = async (event: DragEndEvent) => {
    const {active, over} = event;
    if (!over) return;
    const targetStatus = String(over.id) as AssignmentStatus;
    const taskId = String(active.id);
    const task = assignments.find((a) => a.id === taskId);
    if (!task || task.status === targetStatus) return;
    await campusflowRepository.updateAssignmentStatus(taskId, targetStatus);
    notify('Task status updated', {
      description: `${task.title} moved to ${targetStatus.replace('_', ' ')}`,
    });
  };

  const calendarDays = useMemo(() => {
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(calendarMonth), {weekStartsOn: 1}),
      end: endOfWeek(endOfMonth(calendarMonth), {weekStartsOn: 1}),
    });
  }, [calendarMonth]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Assignments & Tasks
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track deadlines, priorities, and submission progress across your courses.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {/* Completion Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-slate-600 dark:text-slate-400">Overall Task Completion</span>
            <span className="tabular-nums text-slate-900 dark:text-slate-100">
              {completionPct}% ({assignments.filter((a) => a.status === 'completed' || a.status === 'submitted').length}/{assignments.length})
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all"
              style={{width: `${completionPct}%`}}
            />
          </div>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start">
          {(['list', 'kanban', 'calendar'] as const).map((v) => (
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

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            aria-label="Search tasks"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          aria-label="Filter by course"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="all">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="all">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button
          type="button"
          onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
        >
          Due date: {sortOrder === 'asc' ? 'Earliest' : 'Latest'}
        </button>
      </div>

      {/* Views */}
      {filtered.length === 0 && view === 'list' ? (
        <EmptyState
          icon={CheckCircle2}
          title={assignments.length === 0 ? 'No tasks or assignments yet' : 'No matching tasks'}
          description="Create an assignment, lab report, or project task to track due dates and completion."
          actionLabel={assignments.length === 0 ? 'Create First Task' : undefined}
          onAction={assignments.length === 0 ? openCreate : undefined}
        />
      ) : view === 'list' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((task) => {
            const course = task.courseId ? courseMap.get(task.courseId) : undefined;
            const overdue = isAssignmentOverdue(task);
            const isDone = task.status === 'completed';

            return (
              <div key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    aria-label={isDone ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
                    onClick={async () => {
                      await campusflowRepository.updateAssignmentStatus(
                        task.id,
                        isDone ? 'todo' : 'completed',
                      );
                      notify(isDone ? 'Task reopened' : 'Task completed');
                    }}
                    className="mt-0.5 text-slate-400 hover:text-indigo-600 shrink-0"
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-sm font-medium',
                        isDone && 'line-through text-slate-400 dark:text-slate-500',
                      )}
                    >
                      {task.title}
                    </p>
                    {task.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {course && <span className="font-mono font-semibold">{course.code}</span>}
                      {course && <span aria-hidden="true">·</span>}
                      <span className={cn('capitalize font-medium', PRIORITY_TEXT[task.priority])}>
                        {task.priority}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{task.status.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cn('tabular-nums', overdue && 'text-red-600 dark:text-red-400 font-semibold')}>
                        {task.dueDate.slice(0, 10)} ({getRemainingDaysLabel(task.dueDate)})
                      </span>
                      {task.resourceLinks
                        .filter((link) => link.startsWith('https://') || link.startsWith('http://'))
                        .map((link, idx) => (
                          <a
                            key={idx}
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            Link <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <select
                    aria-label={`Change status for ${task.title}`}
                    value={task.status}
                    onChange={async (e) => {
                      await campusflowRepository.updateAssignmentStatus(
                        task.id,
                        e.target.value as AssignmentStatus,
                      );
                      notify('Status updated');
                    }}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                  >
                    {STATUS_COLUMNS.map((col) => (
                      <option key={col.status} value={col.status}>
                        {col.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => openEdit(task)}
                    aria-label={`Edit ${task.title}`}
                    className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskToDelete(task)}
                    aria-label={`Delete ${task.title}`}
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : view === 'kanban' ? (
        <DndContext sensors={sensors} onDragEnd={handleKanbanDragEnd}>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {STATUS_COLUMNS.map((col) => (
              <KanbanColumn
                key={col.status}
                status={col.status}
                label={col.label}
                tasks={filtered.filter((t) => t.status === col.status)}
                courseMap={courseMap}
                onEdit={openEdit}
                onDelete={(t) => setTaskToDelete(t)}
              />
            ))}
          </div>
        </DndContext>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="font-semibold text-sm">{format(calendarMonth, 'MMMM yyyy')} Deadlines</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setCalendarMonth((d) => subMonths(d, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date())}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setCalendarMonth((d) => addMonths(d, 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs font-medium text-slate-500 text-center py-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {calendarDays.map((day) => {
                const key = format(day, 'yyyy-MM-dd');
                const dayTasks = filtered.filter((t) => t.dueDate.slice(0, 10) === key);
                return (
                  <div
                    key={key}
                    className="min-h-[96px] border-b border-r border-slate-100 dark:border-slate-800 p-1.5 space-y-1"
                  >
                    <div className="text-xs text-slate-500 tabular-nums">{format(day, 'd')}</div>
                    {dayTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => openEdit(t)}
                        className="w-full text-left truncate rounded px-1.5 py-0.5 text-[11px] bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300"
                      >
                        {t.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Task Modal */}
      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingTask ? 'Edit Assignment / Task' : 'Create Assignment / Task'}
      >
        <form
          onSubmit={form.handleSubmit(async (vals) => {
            const links = (vals.resourceLinksText ?? '')
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean);
            await campusflowRepository.saveAssignment({
              id: editingTask?.id,
              title: vals.title,
              description: vals.description || undefined,
              courseId: vals.courseId || undefined,
              dueDate: vals.dueDate,
              priority: vals.priority,
              status: vals.status,
              resourceLinks: links,
            });
            notify(editingTask ? 'Task updated' : 'Task created', {description: vals.title});
            setModalOpen(false);
          })}
          className="space-y-4"
        >
          <div>
            <label htmlFor="tsk-title" className="block text-sm font-medium mb-1">
              Title *
            </label>
            <input
              id="tsk-title"
              {...form.register('title')}
              placeholder="e.g. Lab 3: Binary Search Trees"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            {form.formState.errors.title && (
              <p className="text-xs text-red-600 mt-1">{form.formState.errors.title.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="tsk-desc" className="block text-sm font-medium mb-1">
              Description
            </label>
            <textarea
              id="tsk-desc"
              rows={3}
              {...form.register('description')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tsk-crs" className="block text-sm font-medium mb-1">
                Course
              </label>
              <select
                id="tsk-crs"
                {...form.register('courseId')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">General / Unassigned</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tsk-due" className="block text-sm font-medium mb-1">
                Due date *
              </label>
              <input
                id="tsk-due"
                type="date"
                {...form.register('dueDate')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
              />
              {form.formState.errors.dueDate && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.dueDate.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tsk-prio" className="block text-sm font-medium mb-1">
                Priority
              </label>
              <select
                id="tsk-prio"
                {...form.register('priority')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label htmlFor="tsk-stat" className="block text-sm font-medium mb-1">
                Status
              </label>
              <select
                id="tsk-stat"
                {...form.register('status')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {STATUS_COLUMNS.map((c) => (
                  <option key={c.status} value={c.status}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tsk-links" className="block text-sm font-medium mb-1">
              Resource links (one URL per line, optional)
            </label>
            <textarea
              id="tsk-links"
              rows={2}
              {...form.register('resourceLinksText')}
              placeholder="https://..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        onOpenChange={(o) => !o && setTaskToDelete(null)}
        title={`Delete "${taskToDelete?.title ?? ''}"?`}
        description="This permanently removes this assignment or task."
        confirmLabel="Delete Task"
        destructive
        onConfirm={async () => {
          if (!taskToDelete) return;
          await campusflowRepository.deleteAssignment(taskToDelete.id);
          notify('Task deleted');
        }}
      />
    </div>
  );
}
