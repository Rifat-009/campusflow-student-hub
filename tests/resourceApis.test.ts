import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  clearResourceApiCache,
  parseCrossrefResponse,
  parseOpenAlexResponse,
  parseOpenLibraryResponse,
  searchOpenLibrary,
} from '@/src/services/api/resourceApis';

describe('Public Resource API Parsers & Error Handling', () => {
  afterEach(() => {
    clearResourceApiCache();
    vi.restoreAllMocks();
  });

  it('parses Open Library response metadata accurately', () => {
    const parsed = parseOpenLibraryResponse(
      {
        numFound: 1,
        docs: [
          {
            key: '/works/OL123W',
            title: 'Introduction to Algorithms',
            author_name: ['Thomas H. Cormen'],
            first_publish_year: 1990,
            cover_i: 42,
            publisher: ['MIT Press'],
          },
        ],
      },
      1,
      12,
    );
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].title).toBe('Introduction to Algorithms');
    expect(parsed.items[0].url).toBe('https://openlibrary.org/works/OL123W');
    expect(parsed.items[0].coverUrl).toBe('https://covers.openlibrary.org/b/id/42-M.jpg');
  });

  it('parses OpenAlex works with open-access flag and DOI', () => {
    const parsed = parseOpenAlexResponse(
      {
        meta: {count: 1},
        results: [
          {
            id: 'https://openalex.org/W1',
            title: 'Attention Is All You Need',
            publication_year: 2017,
            doi: 'https://doi.org/10.5555/3295222.3295349',
            open_access: {is_oa: true, oa_url: 'https://arxiv.org/abs/1706.03762'},
            authorships: [{author: {display_name: 'Ashish Vaswani'}}],
            primary_location: {source: {display_name: 'NeurIPS'}},
          },
        ],
      },
      1,
      12,
    );
    expect(parsed.items[0].openAccess).toBe(true);
    expect(parsed.items[0].doi).toBe('10.5555/3295222.3295349');
    expect(parsed.items[0].journalOrPublisher).toBe('NeurIPS');
  });

  it('parses Crossref response metadata', () => {
    const parsed = parseCrossrefResponse(
      {
        message: {
          'total-results': 1,
          items: [
            {
              DOI: '10.1145/12345',
              title: ['Distributed Consensus'],
              author: [{given: 'Leslie', family: 'Lamport'}],
              publisher: 'ACM',
              published: {'date-parts': [[1998, 5]]},
            },
          ],
        },
      },
      1,
      12,
    );
    expect(parsed.items[0].authors[0]).toBe('Leslie Lamport');
    expect(parsed.items[0].year).toBe(1998);
    expect(parsed.items[0].url).toBe('https://doi.org/10.1145/12345');
  });

  it('propagates API errors cleanly without fabricating fallback results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      }),
    );

    await expect(searchOpenLibrary('calculus')).rejects.toThrow(/503/);
  });

  it('caches successful API responses to minimize repeated requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        numFound: 1,
        docs: [{key: '/works/OL1W', title: 'Linear Algebra'}],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await searchOpenLibrary('linear algebra');
    const second = await searchOpenLibrary('linear algebra');
    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
