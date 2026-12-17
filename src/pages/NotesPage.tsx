import React, {useEffect, useMemo, useState} from 'react';
import {
  Download,
  Eye,
  FileText,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {ConfirmDialog} from '@/src/components/common/Modal';
import {EmptyState} from '@/src/components/common/StateViews';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {Course, Note} from '@/src/types/domain';

/**
 * Pure React safe Markdown renderer (zero dangerouslySetInnerHTML, preventing XSS).
 * Supports headings, bold, italic, inline code, fenced code blocks, bullet/numbered lists, and safe https/http links.
 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2].trim();
      const isSafe = href.startsWith('https://') || href.startsWith('http://');
      if (isSafe) {
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 underline"
          >
            {label}
          </a>
        );
      }
      return <span key={idx}>{label}</span>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMarkdownView({content}: {content: string}) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push(
        <pre
          key={`code_${i}`}
          className="rounded-lg bg-slate-900 text-slate-100 p-3.5 overflow-x-auto font-mono text-xs my-2"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      i += 1;
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push(
        <h3 key={`h3_${i}`} className="font-display text-base font-semibold mt-3 mb-1">
          {renderInlineMarkdown(line.slice(4))}
        </h3>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push(
        <h2 key={`h2_${i}`} className="font-display text-lg font-bold mt-4 mb-1.5">
          {renderInlineMarkdown(line.slice(3))}
        </h2>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push(
        <h1 key={`h1_${i}`} className="font-display text-xl font-bold mt-4 mb-2">
          {renderInlineMarkdown(line.slice(2))}
        </h1>,
      );
      i += 1;
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul_${i}`} className="list-disc pl-5 space-y-1 my-2 text-sm">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol_${i}`} className="list-decimal pl-5 space-y-1 my-2 text-sm">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    if (line.trim() === '') {
      blocks.push(<div key={`sp_${i}`} className="h-2" />);
    } else {
      blocks.push(
        <p key={`p_${i}`} className="text-sm leading-relaxed">
          {renderInlineMarkdown(line)}
        </p>,
      );
    }
    i += 1;
  }

  return <div className="space-y-1 text-slate-800 dark:text-slate-200">{blocks}</div>;
}

interface NotesPageProps {
  notes: Note[];
  courses: Course[];
}

export function NotesPage({notes, courses}: NotesPageProps) {
  const {notify} = useToast();
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [previewMode, setPreviewMode] = useState<'edit' | 'preview'>('edit');
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCourseId, setDraftCourseId] = useState('');
  const [draftTagsText, setDraftTagsText] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (favoritesOnly && !n.isFavorite) return false;
      if (courseFilter !== 'all' && n.courseId !== courseFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, search, courseFilter, favoritesOnly]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? filteredNotes[0] ?? null,
    [notes, selectedNoteId, filteredNotes],
  );

  // Sync draft editor when switching activeNote
  useEffect(() => {
    if (!activeNote) {
      setDraftTitle('');
      setDraftContent('');
      setDraftCourseId('');
      setDraftTagsText('');
      return;
    }
    setDraftTitle(activeNote.title);
    setDraftContent(activeNote.content);
    setDraftCourseId(activeNote.courseId ?? '');
    setDraftTagsText(activeNote.tags.join(', '));
    setSaveState('saved');
  }, [activeNote?.id]);

  // Debounced autosave
  useEffect(() => {
    if (!activeNote) return;
    const parsedTags = draftTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const hasChanges =
      draftTitle !== activeNote.title ||
      draftContent !== activeNote.content ||
      (draftCourseId || undefined) !== activeNote.courseId ||
      parsedTags.join(',') !== activeNote.tags.join(',');

    if (!hasChanges) return;
    setSaveState('saving');

    const timer = setTimeout(async () => {
      await campusflowRepository.saveNote({
        id: activeNote.id,
        title: draftTitle || 'Untitled Note',
        content: draftContent,
        courseId: draftCourseId || undefined,
        tags: parsedTags,
        isFavorite: activeNote.isFavorite,
      });
      setSaveState('saved');
    }, 450);

    return () => clearTimeout(timer);
  }, [activeNote, draftTitle, draftContent, draftCourseId, draftTagsText]);

  const handleCreateNote = async () => {
    const created = await campusflowRepository.saveNote({
      title: 'Untitled Study Note',
      content: '# Topic Summary\n\n- Key takeaway\n- Example formula\n',
      courseId: courseFilter !== 'all' ? courseFilter : undefined,
      tags: [],
      isFavorite: false,
    });
    setSelectedNoteId(created.id);
    setPreviewMode('edit');
    notify('New note created');
  };

  const handleExportNote = (formatExt: 'md' | 'txt') => {
    if (!activeNote) return;
    const content = `# ${draftTitle || 'Untitled'}\n\n${draftContent}`;
    const blob = new Blob([content], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = (draftTitle || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${slug}.${formatExt}`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported as .${formatExt}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            My Notes & Knowledge Library
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Markdown study notes with autosave, course tags, safe preview, and export.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNote}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Note
        </button>
      </div>

      {notes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Your knowledge library is empty"
          description="Create lecture notes, exam study guides, or formula sheets with Markdown formatting."
          actionLabel="Create First Note"
          onAction={handleCreateNote}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Note List Sidebar */}
          <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3 flex flex-col max-h-[700px]">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes or tags..."
                aria-label="Search notes"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter notes by course"
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <option value="all">All courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setFavoritesOnly((f) => !f)}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium',
                  favoritesOnly
                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400',
                )}
              >
                <Star className="w-3.5 h-3.5" />
                Favorites
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {filteredNotes.map((note) => {
                const course = note.courseId ? courseMap.get(note.courseId) : undefined;
                const isSelected = activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => setSelectedNoteId(note.id)}
                    className={cn(
                      'w-full text-left p-2.5 rounded-lg transition-colors',
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate text-slate-900 dark:text-slate-100">
                        {note.title || 'Untitled Note'}
                      </span>
                      {note.isFavorite && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {course ? `${course.code} · ` : ''}
                      {note.updatedAt.slice(0, 10)}
                      {note.tags.length > 0 ? ` · ${note.tags.join(', ')}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Note Editor / Preview Workspace */}
          <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-4">
            {activeNote ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('edit')}
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md',
                          previewMode === 'edit'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-500',
                        )}
                      >
                        <Pencil className="w-3 h-3" />
                        Write
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('preview')}
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md',
                          previewMode === 'preview'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-500',
                        )}
                      >
                        <Eye className="w-3 h-3" />
                        Preview
                      </button>
                    </div>
                    <span className="text-xs text-slate-500">
                      {saveState === 'saving' ? 'Saving...' : 'Saved'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={activeNote.isFavorite ? 'Remove favorite' : 'Favorite note'}
                      onClick={async () => {
                        await campusflowRepository.saveNote({
                          ...activeNote,
                          title: draftTitle || activeNote.title,
                          content: draftContent,
                          isFavorite: !activeNote.isFavorite,
                        });
                      }}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Star
                        className={cn(
                          'w-4 h-4',
                          activeNote.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-400',
                        )}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportNote('md')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .md
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportNote('txt')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .txt
                    </button>
                    <button
                      type="button"
                      aria-label="Delete note"
                      onClick={() => setDeleteTarget(activeNote)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Note title..."
                  aria-label="Note title"
                  className="font-display text-xl font-bold bg-transparent border-none focus:outline-none text-slate-900 dark:text-slate-100"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    aria-label="Link note to course"
                    value={draftCourseId}
                    onChange={(e) => setDraftCourseId(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  >
                    <option value="">No course linked</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={draftTagsText}
                    onChange={(e) => setDraftTagsText(e.target.value)}
                    placeholder="Tags (comma separated, e.g. exam, trees)"
                    aria-label="Note tags"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                </div>

                {previewMode === 'edit' ? (
                  <textarea
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    rows={16}
                    aria-label="Markdown note content"
                    placeholder="Write in Markdown (# Heading, **bold**, *italic*, - list, ```code```, [link](https://...))..."
                    className="w-full flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-5 min-h-[360px]">
                    <SafeMarkdownView content={draftContent} />
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500 py-10 text-center">
                Select a note on the left or create a new one.
              </p>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.title ?? 'note'}"?`}
        description="This permanently removes this note from your local knowledge library."
        confirmLabel="Delete Note"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          await campusflowRepository.deleteNote(deleteTarget.id);
          if (selectedNoteId === deleteTarget.id) setSelectedNoteId(null);
          notify('Note deleted');
        }}
      />
    </div>
  );
}
