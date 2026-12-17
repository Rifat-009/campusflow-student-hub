import type {ResourceSource} from '@/src/types/domain';

export interface SearchResourceResult {
  externalId: string;
  source: ResourceSource;
  title: string;
  authors: string[];
  year?: number;
  doi?: string;
  url: string;
  openAccess?: boolean;
  journalOrPublisher?: string;
  coverUrl?: string;
  subjects?: string[];
  attribution: string;
}

export interface ResourceSearchResponse {
  items: SearchResourceResult[];
  totalResults: number;
  page: number;
  pageSize: number;
  sourceLabel: string;
  fromCache: boolean;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const responseCache = new Map<string, {timestamp: number; data: ResourceSearchResponse}>();

export function clearResourceApiCache(): void {
  responseCache.clear();
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      throw new Error(`API returned status ${response.status}`);
    }
    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface OpenLibraryDoc {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  subject?: string[];
  publisher?: string[];
}

export function parseOpenLibraryResponse(
  raw: {numFound?: number; docs?: OpenLibraryDoc[]},
  page: number,
  pageSize: number,
): ResourceSearchResponse {
  const docs = raw.docs ?? [];
  const items: SearchResourceResult[] = docs
    .filter((d) => Boolean(d.key && d.title))
    .map((d) => ({
      externalId: `ol:${d.key}`,
      source: 'open_library' as const,
      title: d.title ?? 'Untitled Book',
      authors: d.author_name?.slice(0, 4) ?? ['Unknown author'],
      year: d.first_publish_year,
      url: `https://openlibrary.org${d.key}`,
      coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
      subjects: d.subject?.slice(0, 4),
      journalOrPublisher: d.publisher?.[0],
      attribution: 'Metadata via Open Library (openlibrary.org)',
    }));

  return {
    items,
    totalResults: raw.numFound ?? items.length,
    page,
    pageSize,
    sourceLabel: 'Open Library',
    fromCache: false,
  };
}

export async function searchOpenLibrary(
  query: string,
  searchField: 'all' | 'title' | 'author' | 'subject' = 'all',
  page = 1,
  pageSize = 12,
): Promise<ResourceSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {items: [], totalResults: 0, page, pageSize, sourceLabel: 'Open Library', fromCache: false};
  }

  const cacheKey = `ol:${searchField}:${trimmed}:${page}:${pageSize}`;
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {...cached.data, fromCache: true};
  }

  const params = new URLSearchParams({
    page: String(page),
    limit: String(pageSize),
    fields: 'key,title,author_name,first_publish_year,cover_i,subject,publisher',
  });
  if (searchField === 'title') params.set('title', trimmed);
  else if (searchField === 'author') params.set('author', trimmed);
  else if (searchField === 'subject') params.set('subject', trimmed);
  else params.set('q', trimmed);

  const raw = await fetchJsonWithTimeout<{numFound?: number; docs?: OpenLibraryDoc[]}>(
    `https://openlibrary.org/search.json?${params.toString()}`,
  );
  const parsed = parseOpenLibraryResponse(raw, page, pageSize);
  responseCache.set(cacheKey, {timestamp: Date.now(), data: parsed});
  return parsed;
}

export interface OpenAlexWork {
  id: string;
  title?: string;
  publication_year?: number;
  doi?: string;
  open_access?: {is_oa?: boolean; oa_url?: string};
  authorships?: {author?: {display_name?: string}}[];
  primary_location?: {
    landing_page_url?: string;
    source?: {display_name?: string};
  };
}

export function parseOpenAlexResponse(
  raw: {meta?: {count?: number}; results?: OpenAlexWork[]},
  page: number,
  pageSize: number,
): ResourceSearchResponse {
  const results = raw.results ?? [];
  const items: SearchResourceResult[] = results
    .filter((w) => Boolean(w.id && w.title))
    .map((w) => {
      const cleanDoi = w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : undefined;
      const url =
        w.primary_location?.landing_page_url ??
        w.open_access?.oa_url ??
        w.doi ??
        w.id;
      return {
        externalId: `oa:${w.id}`,
        source: 'openalex' as const,
        title: w.title ?? 'Untitled Work',
        authors:
          w.authorships
            ?.map((a) => a.author?.display_name)
            .filter((n): n is string => Boolean(n))
            .slice(0, 4) ?? ['Unknown author'],
        year: w.publication_year,
        doi: cleanDoi,
        url,
        openAccess: Boolean(w.open_access?.is_oa),
        journalOrPublisher: w.primary_location?.source?.display_name,
        attribution: 'Scholarly metadata via OpenAlex (openalex.org)',
      };
    });

  return {
    items,
    totalResults: raw.meta?.count ?? items.length,
    page,
    pageSize,
    sourceLabel: 'OpenAlex',
    fromCache: false,
  };
}

export async function searchOpenAlex(
  query: string,
  page = 1,
  pageSize = 12,
  openAccessOnly = false,
): Promise<ResourceSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {items: [], totalResults: 0, page, pageSize, sourceLabel: 'OpenAlex', fromCache: false};
  }

  const cacheKey = `oa:${trimmed}:${page}:${pageSize}:${openAccessOnly}`;
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {...cached.data, fromCache: true};
  }

  const params = new URLSearchParams({
    search: trimmed,
    page: String(page),
    'per-page': String(pageSize),
    select: 'id,title,publication_year,doi,open_access,authorships,primary_location',
  });
  if (openAccessOnly) {
    params.set('filter', 'is_oa:true');
  }

  const raw = await fetchJsonWithTimeout<{meta?: {count?: number}; results?: OpenAlexWork[]}>(
    `https://api.openalex.org/works?${params.toString()}`,
  );
  const parsed = parseOpenAlexResponse(raw, page, pageSize);
  responseCache.set(cacheKey, {timestamp: Date.now(), data: parsed});
  return parsed;
}

export interface CrossrefWork {
  DOI?: string;
  title?: string[];
  author?: {given?: string; family?: string}[];
  publisher?: string;
  URL?: string;
  published?: {'date-parts'?: number[][]};
  'published-print'?: {'date-parts'?: number[][]};
  'published-online'?: {'date-parts'?: number[][]};
}

export function parseCrossrefResponse(
  raw: {message?: {'total-results'?: number; items?: CrossrefWork[]}},
  page: number,
  pageSize: number,
): ResourceSearchResponse {
  const rawItems = raw.message?.items ?? [];
  const items: SearchResourceResult[] = rawItems
    .filter((w) => Boolean(w.DOI && w.title?.[0]))
    .map((w) => {
      const year =
        w.published?.['date-parts']?.[0]?.[0] ??
        w['published-online']?.['date-parts']?.[0]?.[0] ??
        w['published-print']?.['date-parts']?.[0]?.[0];
      const authors =
        w.author
          ?.map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 4) ?? ['Unknown author'];
      return {
        externalId: `cr:${w.DOI}`,
        source: 'crossref' as const,
        title: w.title?.[0] ?? 'Untitled Work',
        authors: authors.length > 0 ? authors : ['Unknown author'],
        year,
        doi: w.DOI,
        url: w.URL ?? `https://doi.org/${w.DOI}`,
        journalOrPublisher: w.publisher,
        attribution: 'DOI metadata via Crossref (crossref.org)',
      };
    });

  return {
    items,
    totalResults: raw.message?.['total-results'] ?? items.length,
    page,
    pageSize,
    sourceLabel: 'Crossref',
    fromCache: false,
  };
}

export async function searchCrossref(
  query: string,
  page = 1,
  pageSize = 12,
): Promise<ResourceSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {items: [], totalResults: 0, page, pageSize, sourceLabel: 'Crossref', fromCache: false};
  }

  const cacheKey = `cr:${trimmed}:${page}:${pageSize}`;
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {...cached.data, fromCache: true};
  }

  const offset = (page - 1) * pageSize;
  const params = new URLSearchParams({
    query: trimmed,
    rows: String(pageSize),
    offset: String(offset),
  });

  const raw = await fetchJsonWithTimeout<{message?: {'total-results'?: number; items?: CrossrefWork[]}}>(
    `https://api.crossref.org/works?${params.toString()}`,
  );
  const parsed = parseCrossrefResponse(raw, page, pageSize);
  responseCache.set(cacheKey, {timestamp: Date.now(), data: parsed});
  return parsed;
}
