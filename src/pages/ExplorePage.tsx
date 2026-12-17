import {useEffect, useMemo, useState} from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Search,
  Trash2,
} from 'lucide-react';
import {EmptyState, ErrorState, LoadingRows} from '@/src/components/common/StateViews';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {
  type ResourceSearchResponse,
  type SearchResourceResult,
  searchCrossref,
  searchOpenAlex,
  searchOpenLibrary,
} from '@/src/services/api/resourceApis';
import {useToast} from '@/src/components/common/ToastProvider';
import {cn} from '@/src/utils/cn';
import type {Course, LearningResource, ResourceSource} from '@/src/types/domain';

type ExploreTab = ResourceSource | 'saved';

interface ExplorePageProps {
  courses: Course[];
  savedResources: LearningResource[];
}

export function ExplorePage({courses, savedResources}: ExplorePageProps) {
  const {notify} = useToast();
  const [tab, setTab] = useState<ExploreTab>('open_library');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [olField, setOlField] = useState<'all' | 'title' | 'author' | 'subject'>('all');
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedCourseForSave, setSelectedCourseForSave] = useState<string>('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<ResourceSearchResponse | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const savedIdSet = useMemo(
    () => new Set(savedResources.map((r) => r.externalId)),
    [savedResources],
  );
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  // Debounce search input to avoid excessive public API calls
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 450);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (tab === 'saved') return;
    if (!debouncedQuery) {
      setResponse(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        let res: ResourceSearchResponse;
        if (tab === 'open_library') {
          res = await searchOpenLibrary(debouncedQuery, olField, page, 12);
        } else if (tab === 'openalex') {
          res = await searchOpenAlex(debouncedQuery, page, 12, openAccessOnly);
        } else {
          res = await searchCrossref(debouncedQuery, page, 12);
        }
        if (!cancelled) {
          setResponse(res);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reach public API.');
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [tab, debouncedQuery, olField, openAccessOnly, page, retryCounter]);

  const handleSaveResource = async (item: SearchResourceResult) => {
    await campusflowRepository.saveLearningResource({
      source: item.source,
      externalId: item.externalId,
      title: item.title,
      authors: item.authors,
      year: item.year,
      doi: item.doi,
      url: item.url,
      openAccess: item.openAccess,
      journalOrPublisher: item.journalOrPublisher,
      coverUrl: item.coverUrl,
      subjects: item.subjects,
      courseId: selectedCourseForSave || undefined,
    });
    notify('Saved to Learning Library', {description: item.title});
  };

  const totalPages = response ? Math.max(1, Math.ceil(response.totalResults / response.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Learning Resource Explorer
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Discover books and scholarly metadata via Open Library, OpenAlex, and Crossref. Results link to external sources and do not guarantee full-text access.
          </p>
        </div>
      </div>

      {/* Source Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {(
            [
              {id: 'open_library', label: 'Open Library (Books)'},
              {id: 'openalex', label: 'OpenAlex (Works)'},
              {id: 'crossref', label: 'Crossref (DOIs)'},
              {id: 'saved', label: `Saved Library (${savedResources.length})`},
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPage(1);
                setError(null);
              }}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
                tab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'saved' && courses.length > 0 && (
          <select
            aria-label="Tag saved resources to course"
            value={selectedCourseForSave}
            onChange={(e) => setSelectedCourseForSave(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="">Save without course tag</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                Tag to {c.code}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Search Controls */}
      {tab !== 'saved' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'open_library'
                  ? 'Search books by title, author, or subject (e.g. algorithms)...'
                  : tab === 'openalex'
                    ? 'Search scholarly works (e.g. distributed systems)...'
                    : 'Search Crossref publication metadata or DOIs...'
              }
              aria-label="Search learning resources"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {tab === 'open_library' && (
            <select
              aria-label="Open Library search field"
              value={olField}
              onChange={(e) => {
                setOlField(e.target.value as 'all' | 'title' | 'author' | 'subject');
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium"
            >
              <option value="all">All fields</option>
              <option value="title">Title</option>
              <option value="author">Author</option>
              <option value="subject">Subject</option>
            </select>
          )}

          {tab === 'openalex' && (
            <label className="inline-flex items-center gap-2 text-xs font-medium px-2">
              <input
                type="checkbox"
                checked={openAccessOnly}
                onChange={(e) => {
                  setOpenAccessOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300"
              />
              Open Access only
            </label>
          )}
        </div>
      )}

      {/* Saved Library View */}
      {tab === 'saved' ? (
        savedResources.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title="No saved resources yet"
            description="Search Open Library, OpenAlex, or Crossref and click Save to build your local bibliography."
            actionLabel="Search Open Library"
            onAction={() => setTab('open_library')}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savedResources.map((res) => {
              const course = res.courseId ? courseMap.get(res.courseId) : undefined;
              return (
                <article
                  key={res.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex gap-4 justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span className="uppercase font-semibold">{res.source.replace('_', ' ')}</span>
                      {res.year && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{res.year}</span>
                        </>
                      )}
                      {course && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold">{course.code}</span>
                        </>
                      )}
                      {res.openAccess && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Open Access
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {res.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {res.authors.join(', ')}
                      {res.journalOrPublisher ? ` · ${res.journalOrPublisher}` : ''}
                    </p>
                    <div className="flex items-center gap-3 pt-1">
                      {(res.url.startsWith('https://') || res.url.startsWith('http://')) && (
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Source link <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {res.doi && (
                        <span className="text-[11px] font-mono text-slate-500">DOI: {res.doi}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${res.title}`}
                    onClick={async () => {
                      await campusflowRepository.deleteLearningResource(res.id);
                      notify('Removed from saved library');
                    }}
                    className="p-2 text-slate-400 hover:text-red-600 self-start shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </article>
              );
            })}
          </div>
        )
      ) : loading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorState
          title="Could not fetch search results"
          message={error}
          onRetry={() => setRetryCounter((c) => c + 1)}
        />
      ) : !debouncedQuery ? (
        <EmptyState
          icon={Compass}
          title="Search books and scholarly literature"
          description="Enter a topic, author, title, or keyword above to query live public bibliographic APIs."
        />
      ) : response && response.items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No matching records found"
          description={`No results returned by ${response.sourceLabel} for "${debouncedQuery}".`}
        />
      ) : response ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {response.totalResults.toLocaleString()} results via {response.sourceLabel}
              {response.fromCache ? ' (cached)' : ''}
            </span>
            <span>Metadata discovery only — verify access at original source</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {response.items.map((item) => {
              const isSaved = savedIdSet.has(item.externalId);
              return (
                <article
                  key={item.externalId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex gap-4"
                >
                  {item.source === 'open_library' && (
                    <div className="w-16 h-24 rounded-md bg-slate-100 dark:bg-slate-800 shrink-0 overflow-hidden flex items-center justify-center">
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={`Cover for ${item.title}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BookOpen className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{response.sourceLabel}</span>
                        {item.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.year}</span>
                          </>
                        )}
                        {item.openAccess !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                item.openAccess
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-slate-500'
                              }
                            >
                              {item.openAccess ? 'Open Access' : 'Closed / Unknown OA'}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {item.authors.join(', ')}
                        {item.journalOrPublisher ? ` · ${item.journalOrPublisher}` : ''}
                      </p>

                      {item.doi && (
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          DOI: {item.doi}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {(item.url.startsWith('https://') || item.url.startsWith('http://')) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          View source <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      <button
                        type="button"
                        disabled={isSaved}
                        onClick={() => handleSaveResource(item)}
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                          isSaved
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
                        )}
                      >
                        {isSaved ? (
                          <>
                            <BookmarkCheck className="w-3.5 h-3.5" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-3.5 h-3.5" />
                            Save
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500 tabular-nums">
              Page {page} of {Math.min(totalPages, 100)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
