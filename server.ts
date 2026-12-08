import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import type {
  AudioTrack,
  BookChapter,
  BookContentResponse,
  BookSourceId,
  BooksSearchResponse,
  UnifiedBook,
} from './src/types/books.ts';
import type {
  CinemaEpisode,
  CinemaStreamResponse,
  OpenVideoItem,
  VideoInspectResponse,
  VideosSearchResponse,
} from './src/types/videos.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<BooksSearchResponse>>();
const contentCache = new Map<string, CacheEntry<BookContentResponse>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size > 150) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

const CATEGORY_MAP: Record<
  string,
  {
    gutenbergTopic: string;
    archiveSubject: string;
    openLibrarySubject: string;
    librivoxGenre: string;
    queryBoost: string;
  }
> = {
  all: {
    gutenbergTopic: '',
    archiveSubject: 'fiction OR literature OR novel',
    openLibrarySubject: 'fiction',
    librivoxGenre: '',
    queryBoost: '',
  },
  fiction: {
    gutenbergTopic: 'fiction',
    archiveSubject: 'fiction OR novel',
    openLibrarySubject: 'fiction',
    librivoxGenre: 'Fiction',
    queryBoost: 'fiction',
  },
  classics: {
    gutenbergTopic: 'literature',
    archiveSubject: 'classics OR literature',
    openLibrarySubject: 'classic_literature',
    librivoxGenre: 'Published before 1900',
    queryBoost: 'classic literature',
  },
  scifi: {
    gutenbergTopic: 'science fiction',
    archiveSubject: '"science fiction" OR fantasy',
    openLibrarySubject: 'science_fiction',
    librivoxGenre: 'Science Fiction',
    queryBoost: 'science fiction',
  },
  mystery: {
    gutenbergTopic: 'detective',
    archiveSubject: 'mystery OR detective',
    openLibrarySubject: 'mystery_and_detective_stories',
    librivoxGenre: 'Mystery',
    queryBoost: 'mystery detective',
  },
  romance: {
    gutenbergTopic: 'romance',
    archiveSubject: 'romance OR love',
    openLibrarySubject: 'romance',
    librivoxGenre: 'Romance',
    queryBoost: 'romance',
  },
  philosophy: {
    gutenbergTopic: 'philosophy',
    archiveSubject: 'philosophy OR ethics',
    openLibrarySubject: 'philosophy',
    librivoxGenre: 'Philosophy',
    queryBoost: 'philosophy',
  },
  history: {
    gutenbergTopic: 'history',
    archiveSubject: 'history OR biography',
    openLibrarySubject: 'history',
    librivoxGenre: 'History',
    queryBoost: 'history',
  },
  adventure: {
    gutenbergTopic: 'adventure',
    archiveSubject: 'adventure',
    openLibrarySubject: 'adventure',
    librivoxGenre: 'Action & Adventure Fiction',
    queryBoost: 'adventure',
  },
  poetry: {
    gutenbergTopic: 'poetry',
    archiveSubject: 'poetry OR poems',
    openLibrarySubject: 'poetry',
    librivoxGenre: 'Poetry',
    queryBoost: 'poetry',
  },
  audiobooks: {
    gutenbergTopic: '',
    archiveSubject: '',
    openLibrarySubject: '',
    librivoxGenre: '',
    queryBoost: '',
  },
};

const ARCHIVE_LANG_MAP: Record<string, string> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
};

function stripHtml(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAuthorName(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.includes(',') && !cleaned.includes(' and ')) {
    const parts = cleaned.split(',').map((s) => s.trim());
    if (parts.length === 2 && parts[0] && parts[1]) {
      return `${parts[1]} ${parts[0]}`;
    }
  }
  return cleaned;
}

function normalizeTitleKey(title: string, author: string): string {
  const t = title
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 48);
  const a = author
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 24);
  return `${t}::${a}`;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VellumOpenLibraryApp/1.0 (https://github.com/vellum-library)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 12000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VellumOpenLibraryApp/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// 1. Project Gutenberg (Gutendex)
async function queryGutendex(params: {
  q: string;
  category: string;
  language: string;
  sort: string;
  page: number;
}): Promise<{ books: UnifiedBook[]; total: number; hasMore: boolean }> {
  const url = new URL('https://gutendex.com/books/');
  const cat = CATEGORY_MAP[params.category] || CATEGORY_MAP.all;

  if (params.q) url.searchParams.set('search', params.q);
  if (cat.gutenbergTopic) url.searchParams.set('topic', cat.gutenbergTopic);
  if (params.language && params.language !== 'all') {
    url.searchParams.set('languages', params.language);
  }
  url.searchParams.set('sort', params.sort === 'title' ? 'ascending' : 'popular');
  url.searchParams.set('page', String(params.page));

  interface GutendexResponse {
    count: number;
    next: string | null;
    results: Array<{
      id: number;
      title: string;
      authors: Array<{ name: string; birth_year: number | null; death_year: number | null }>;
      summaries?: string[];
      subjects?: string[];
      bookshelves?: string[];
      languages?: string[];
      formats: Record<string, string>;
      download_count: number;
    }>;
  }

  const data = await fetchJsonWithTimeout<GutendexResponse>(url.toString(), 7000);
  const books: UnifiedBook[] = data.results.map((item) => {
    const textUrl =
      item.formats['text/plain; charset=utf-8'] ||
      item.formats['text/plain; charset=us-ascii'] ||
      item.formats['text/plain'] ||
      undefined;
    const htmlUrl = item.formats['text/html'] || item.formats['text/html; charset=utf-8'] || undefined;
    const epubUrl = item.formats['application/epub+zip'] || undefined;
    const coverUrl = item.formats['image/jpeg'] || null;

    const cleanSubjects = (item.subjects || [])
      .map((s) => s.split(' -- ')[0].trim())
      .filter((s, idx, arr) => s && !s.toLowerCase().includes('fiction') || arr.length <= 2 ? arr.indexOf(s) === idx : false)
      .slice(0, 3);

    return {
      id: `gutenberg:${item.id}`,
      source: 'gutenberg',
      sourceLabel: 'Project Gutenberg',
      mergedSources: ['Project Gutenberg'],
      title: item.title,
      authors:
        item.authors.length > 0
          ? item.authors.map((a) => ({
              name: formatAuthorName(a.name),
              lifespan:
                a.birth_year || a.death_year
                  ? `${a.birth_year ?? '?'}–${a.death_year ?? ''}`
                  : undefined,
            }))
          : [{ name: 'Anonymous' }],
      subjects: cleanSubjects.length > 0 ? cleanSubjects : ['Public Domain'],
      summary: stripHtml(item.summaries?.[0]) || '',
      coverUrl,
      language: item.languages?.[0] || 'en',
      publishYear: null,
      downloads: item.download_count ?? null,
      hasFullText: Boolean(textUrl || htmlUrl),
      hasAudio: false,
      readMeta: {
        gutenbergId: item.id,
        textUrl,
        htmlUrl,
        epubUrl,
        webUrl: `https://www.gutenberg.org/ebooks/${item.id}`,
      },
    };
  });

  return {
    books,
    total: data.count || books.length,
    hasMore: Boolean(data.next),
  };
}

// 2. Internet Archive Open Collections
async function queryInternetArchive(params: {
  q: string;
  category: string;
  language: string;
  sort: string;
  page: number;
  rows: number;
}): Promise<{ books: UnifiedBook[]; total: number; hasMore: boolean }> {
  const cat = CATEGORY_MAP[params.category] || CATEGORY_MAP.all;
  const clauses: string[] = [
    'mediatype:texts',
    '(collection:gutenberg OR collection:americana OR collection:standardebooks OR collection:toronto OR collection:europeanlibraries)',
    'format:Text',
  ];

  if (params.q) {
    const safeQ = params.q.replace(/["()]/g, ' ').trim();
    clauses.push(`(title:(${safeQ}) OR creator:(${safeQ}) OR subject:(${safeQ}))`);
  } else if (cat.archiveSubject) {
    clauses.push(`subject:(${cat.archiveSubject})`);
  }

  if (params.language && params.language !== 'all' && ARCHIVE_LANG_MAP[params.language]) {
    clauses.push(`language:${ARCHIVE_LANG_MAP[params.language]}`);
  }

  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set('q', clauses.join(' AND '));
  ['identifier', 'title', 'creator', 'date', 'description', 'subject', 'downloads', 'language'].forEach(
    (f) => url.searchParams.append('fl[]', f)
  );
  url.searchParams.append('sort[]', params.sort === 'title' ? 'titleSorter asc' : 'downloads desc');
  url.searchParams.set('rows', String(params.rows));
  url.searchParams.set('page', String(params.page));
  url.searchParams.set('output', 'json');

  interface ArchiveResponse {
    response: {
      numFound: number;
      start: number;
      docs: Array<{
        identifier: string;
        title?: string | string[];
        creator?: string | string[];
        date?: string;
        description?: string | string[];
        subject?: string | string[];
        downloads?: number;
        language?: string | string[];
      }>;
    };
  }

  const data = await fetchJsonWithTimeout<ArchiveResponse>(url.toString(), 6500);
  const docs = data.response?.docs || [];
  const total = data.response?.numFound || 0;

  const books: UnifiedBook[] = docs
    .filter((d) => d.identifier && d.title)
    .map((d) => {
      const titleStr = Array.isArray(d.title) ? d.title[0] : d.title || 'Untitled';
      const creatorRaw = Array.isArray(d.creator) ? d.creator : d.creator ? [d.creator] : [];
      const subjectsRaw = Array.isArray(d.subject) ? d.subject : d.subject ? [d.subject] : [];
      const descRaw = Array.isArray(d.description) ? d.description[0] : d.description || '';
      const langRaw = Array.isArray(d.language) ? d.language[0] : d.language || 'en';
      const yearMatch = d.date ? d.date.match(/\d{4}/) : null;

      return {
        id: `archive:${d.identifier}`,
        source: 'archive',
        sourceLabel: 'Internet Archive',
        mergedSources: ['Internet Archive'],
        title: titleStr,
        authors:
          creatorRaw.length > 0
            ? creatorRaw.slice(0, 2).map((c) => ({ name: formatAuthorName(c) }))
            : [{ name: 'Archive Contributor' }],
        subjects:
          subjectsRaw.length > 0
            ? subjectsRaw
                .flatMap((s) => s.split(';'))
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 3)
            : ['Open Archive'],
        summary: stripHtml(descRaw).slice(0, 420),
        coverUrl: `https://archive.org/services/img/${d.identifier}`,
        language: langRaw.slice(0, 2).toLowerCase(),
        publishYear: yearMatch ? yearMatch[0] : null,
        downloads: typeof d.downloads === 'number' ? d.downloads : null,
        hasFullText: true,
        hasAudio: false,
        readMeta: {
          archiveId: d.identifier,
          webUrl: `https://archive.org/details/${d.identifier}`,
        },
      };
    });

  return {
    books,
    total,
    hasMore: params.page * params.rows < total,
  };
}

// 3. Open Library (Subjects + Search API)
async function queryOpenLibrary(params: {
  q: string;
  category: string;
  page: number;
  rows: number;
}): Promise<{ books: UnifiedBook[]; total: number; hasMore: boolean }> {
  const cat = CATEGORY_MAP[params.category] || CATEGORY_MAP.all;
  const offset = (params.page - 1) * params.rows;

  if (!params.q && cat.openLibrarySubject) {
    interface SubjectResponse {
      work_count: number;
      works: Array<{
        key: string;
        title: string;
        authors?: Array<{ name: string; key: string }>;
        cover_id?: number;
        first_publish_year?: number;
        subject?: string[];
        ia?: string[];
        has_fulltext?: boolean;
      }>;
    }

    const url = `https://openlibrary.org/subjects/${cat.openLibrarySubject}.json?limit=${params.rows}&offset=${offset}`;
    const data = await fetchJsonWithTimeout<SubjectResponse>(url, 5500);
    const books: UnifiedBook[] = (data.works || [])
      .filter((w) => w.ia?.length || w.has_fulltext)
      .map((w) => {
        const iaId = w.ia?.[0];
        return {
          id: `openlibrary:${w.key.replace('/works/', '')}`,
          source: 'openlibrary',
          sourceLabel: 'Open Library',
          mergedSources: ['Open Library'],
          title: w.title,
          authors:
            w.authors && w.authors.length > 0
              ? w.authors.map((a) => ({ name: a.name }))
              : [{ name: 'Unknown Author' }],
          subjects: (w.subject || []).slice(0, 3),
          summary: '',
          coverUrl: w.cover_id ? `https://covers.openlibrary.org/b/id/${w.cover_id}-L.jpg` : null,
          language: 'en',
          publishYear: w.first_publish_year ? String(w.first_publish_year) : null,
          downloads: null,
          hasFullText: Boolean(iaId),
          hasAudio: false,
          readMeta: {
            openLibraryKey: w.key,
            archiveId: iaId,
            webUrl: `https://openlibrary.org${w.key}`,
          },
        };
      });

    return {
      books,
      total: data.work_count || books.length,
      hasMore: offset + params.rows < (data.work_count || 0),
    };
  }

  const searchUrl = new URL('https://openlibrary.org/search.json');
  searchUrl.searchParams.set('q', params.q || cat.queryBoost || 'classic novel');
  searchUrl.searchParams.set('has_fulltext', 'true');
  searchUrl.searchParams.set('public_scan_b', 'true');
  searchUrl.searchParams.set('limit', String(params.rows));
  searchUrl.searchParams.set('page', String(params.page));

  interface SearchResponse {
    numFound: number;
    docs: Array<{
      key: string;
      title: string;
      author_name?: string[];
      cover_i?: number;
      first_publish_year?: number;
      subject?: string[];
      ia?: string[];
      language?: string[];
    }>;
  }

  const data = await fetchJsonWithTimeout<SearchResponse>(searchUrl.toString(), 5500);
  const books: UnifiedBook[] = (data.docs || [])
    .filter((d) => d.ia?.length)
    .map((d) => ({
      id: `openlibrary:${d.key.replace('/works/', '')}`,
      source: 'openlibrary',
      sourceLabel: 'Open Library',
      mergedSources: ['Open Library'],
      title: d.title,
      authors:
        d.author_name && d.author_name.length > 0
          ? d.author_name.slice(0, 2).map((n) => ({ name: n }))
          : [{ name: 'Unknown Author' }],
      subjects: (d.subject || []).slice(0, 3),
      summary: '',
      coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
      language: d.language?.[0]?.slice(0, 2) || 'en',
      publishYear: d.first_publish_year ? String(d.first_publish_year) : null,
      downloads: null,
      hasFullText: Boolean(d.ia?.[0]),
      hasAudio: false,
      readMeta: {
        openLibraryKey: d.key,
        archiveId: d.ia?.[0],
        webUrl: `https://openlibrary.org${d.key}`,
      },
    }));

  return {
    books,
    total: data.numFound || books.length,
    hasMore: params.page * params.rows < (data.numFound || 0),
  };
}

// 4. LibriVox Public Domain Audiobooks
async function queryLibriVox(params: {
  q: string;
  category: string;
  page: number;
  rows: number;
}): Promise<{ books: UnifiedBook[]; total: number; hasMore: boolean }> {
  const cat = CATEGORY_MAP[params.category] || CATEGORY_MAP.all;
  const offset = (params.page - 1) * params.rows;
  const url = new URL('https://librivox.org/api/feed/audiobooks/');
  url.searchParams.set('format', 'json');
  url.searchParams.set('extended', '1');
  url.searchParams.set('limit', String(params.rows));
  url.searchParams.set('offset', String(offset));

  if (params.q) {
    url.searchParams.set('title', `^${params.q}`);
  } else if (cat.librivoxGenre) {
    url.searchParams.set('genre', cat.librivoxGenre);
  }

  interface LibriVoxResponse {
    books?: Array<{
      id: string;
      title: string;
      description?: string;
      url_text_source?: string;
      url_librivox?: string;
      url_iarchive?: string;
      language?: string;
      totaltime?: string;
      authors?: Array<{ first_name: string; last_name: string }>;
      genres?: Array<{ name: string }>;
    }>;
  }

  let data = await fetchJsonWithTimeout<LibriVoxResponse>(url.toString(), 6500);
  // If prefix title match returned nothing, retry without ^ anchor
  if ((!data.books || data.books.length === 0) && params.q) {
    const fallbackUrl = new URL('https://librivox.org/api/feed/audiobooks/');
    fallbackUrl.searchParams.set('format', 'json');
    fallbackUrl.searchParams.set('extended', '1');
    fallbackUrl.searchParams.set('limit', String(params.rows));
    fallbackUrl.searchParams.set('author', params.q);
    data = await fetchJsonWithTimeout<LibriVoxResponse>(fallbackUrl.toString(), 6500);
  }

  const rawBooks = Array.isArray(data.books) ? data.books : [];
  const books: UnifiedBook[] = rawBooks.map((b) => {
    const gutMatch = b.url_text_source?.match(/gutenberg\.org\/ebooks\/(\d+)/);
    const iaMatch = b.url_iarchive?.match(/archive\.org\/details\/([^/?#]+)/);
    const archiveId = iaMatch?.[1];
    const gutenbergId = gutMatch ? Number(gutMatch[1]) : undefined;

    return {
      id: `librivox:${b.id}`,
      source: 'librivox',
      sourceLabel: 'LibriVox',
      mergedSources: ['LibriVox'],
      title: b.title,
      authors:
        b.authors && b.authors.length > 0
          ? b.authors.map((a) => ({ name: `${a.first_name} ${a.last_name}`.trim() }))
          : [{ name: 'LibriVox Community' }],
      subjects:
        b.genres && b.genres.length > 0
          ? b.genres.map((g) => g.name).slice(0, 3)
          : ['Audiobook'],
      summary: stripHtml(b.description),
      coverUrl: gutenbergId
        ? `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.cover.medium.jpg`
        : archiveId
          ? `https://archive.org/services/img/${archiveId}`
          : null,
      language: (b.language || 'English').slice(0, 2).toLowerCase(),
      publishYear: null,
      downloads: null,
      hasFullText: Boolean(gutenbergId || archiveId),
      hasAudio: true,
      totalTime: b.totaltime,
      readMeta: {
        librivoxId: b.id,
        gutenbergId,
        archiveId,
        textUrl: gutenbergId ? `https://www.gutenberg.org/ebooks/${gutenbergId}.txt.utf-8` : undefined,
        webUrl: b.url_librivox || b.url_iarchive,
      },
    };
  });

  return {
    books,
    total: 15000,
    hasMore: books.length === params.rows,
  };
}

// 5. PoetryDB (Curated Poets & Poems)
const CURATED_POETS = [
  'Emily Dickinson',
  'Edgar Allan Poe',
  'William Blake',
  'William Shakespeare',
  'Walt Whitman',
  'John Keats',
  'Percy Bysshe Shelley',
  'William Wordsworth',
  'Robert Frost',
  'Christina Rossetti',
  'Lord Byron',
  'Alfred, Lord Tennyson',
];

async function queryPoetryDB(params: { q: string; page: number }): Promise<{
  books: UnifiedBook[];
  total: number;
  hasMore: boolean;
}> {
  if (params.page > 1 && !params.q) {
    return { books: [], total: CURATED_POETS.length, hasMore: false };
  }

  if (params.q) {
    interface PoemResult {
      title: string;
      author: string;
      lines: string[];
      linecount: string;
    }
    const encoded = encodeURIComponent(params.q);
    let data: PoemResult[] | { status?: number } = [];
    try {
      data = await fetchJsonWithTimeout<PoemResult[] | { status?: number }>(
        `https://poetrydb.org/title/${encoded}`,
        5000
      );
    } catch {
      data = [];
    }
    if (!Array.isArray(data) || data.length === 0) {
      try {
        data = await fetchJsonWithTimeout<PoemResult[] | { status?: number }>(
          `https://poetrydb.org/author/${encoded}`,
          5000
        );
      } catch {
        data = [];
      }
    }
    if (!Array.isArray(data)) return { books: [], total: 0, hasMore: false };

    const books: UnifiedBook[] = data.slice(0, 12).map((p) => ({
      id: `poetrydb:${encodeURIComponent(p.author)}::${encodeURIComponent(p.title)}`,
      source: 'poetrydb',
      sourceLabel: 'PoetryDB',
      mergedSources: ['PoetryDB'],
      title: p.title,
      authors: [{ name: p.author }],
      subjects: ['Poetry', `${p.linecount} lines`],
      summary: p.lines.slice(0, 4).join(' / '),
      coverUrl: null,
      language: 'en',
      publishYear: null,
      downloads: null,
      hasFullText: true,
      hasAudio: false,
      readMeta: {
        poet: p.author,
        poemTitle: p.title,
      },
    }));
    return { books, total: data.length, hasMore: false };
  }

  const books: UnifiedBook[] = CURATED_POETS.map((poet) => ({
    id: `poetrydb:${encodeURIComponent(poet)}`,
    source: 'poetrydb',
    sourceLabel: 'PoetryDB',
    mergedSources: ['PoetryDB'],
    title: `Collected Poems of ${poet}`,
    authors: [{ name: poet }],
    subjects: ['Poetry', 'Collected Verse'],
    summary: `Complete anthology of works by ${poet} indexed in the open PoetryDB literary archive.`,
    coverUrl: null,
    language: 'en',
    publishYear: null,
    downloads: null,
    hasFullText: true,
    hasAudio: false,
    readMeta: {
      poet,
    },
  }));

  return { books, total: books.length, hasMore: false };
}

function mergeAndInterleave(lists: UnifiedBook[][]): UnifiedBook[] {
  const seen = new Map<string, UnifiedBook>();
  const interleaved: UnifiedBook[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));

  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const book = list[i];
      if (!book) continue;
      const primaryAuthor = book.authors[0]?.name || 'unknown';
      const key = normalizeTitleKey(book.title, primaryAuthor);
      const existing = seen.get(key);
      if (existing) {
        if (!existing.mergedSources.includes(book.sourceLabel)) {
          existing.mergedSources.push(book.sourceLabel);
        }
        if (!existing.coverUrl && book.coverUrl) existing.coverUrl = book.coverUrl;
        if (!existing.summary && book.summary) existing.summary = book.summary;
        if (book.hasAudio && !existing.hasAudio) {
          existing.hasAudio = true;
          existing.readMeta.librivoxId = book.readMeta.librivoxId;
          existing.totalTime = book.totalTime;
        }
        if (book.hasFullText && !existing.hasFullText) {
          existing.hasFullText = true;
          existing.readMeta = { ...book.readMeta, ...existing.readMeta };
        }
      } else {
        seen.set(key, book);
        interleaved.push(book);
      }
    }
  }

  return interleaved;
}

// Chapter & text parser
function cleanGutenbergBoilerplate(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n');
  const startMatch = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (startMatch && startMatch.index !== undefined) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (endMatch && endMatch.index !== undefined) {
    text = text.slice(0, endMatch.index);
  }
  return text.trim();
}

function parsePlainTextIntoChapters(rawText: string, maxChars = 420000): {
  chapters: BookChapter[];
  totalWords: number;
} {
  const cleaned = cleanGutenbergBoilerplate(rawText).slice(0, maxChars);
  const blocks = cleaned
    .split(/\n\s*\n+/)
    .map((b) => b.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((b) => b.length > 0);

  const chapterHeadingRegex =
    /^(?:CHAPTER|BOOK|PART|ACT|SCENE|LETTER|SECTION|CANTO|VOL\.?|VOLUME)\s+(?:[IVXLCDM]+|\d+|[A-Z][a-z]+)(?:[:.\s—–-].*)?$/i;

  const chapters: BookChapter[] = [];
  let currentTitle = 'Opening';
  let currentParagraphs: string[] = [];

  for (const block of blocks) {
    if (block.length < 110 && chapterHeadingRegex.test(block)) {
      if (currentParagraphs.length > 0) {
        chapters.push({
          index: chapters.length,
          title: currentTitle,
          paragraphs: currentParagraphs,
        });
      }
      currentTitle = block;
      currentParagraphs = [];
    } else {
      currentParagraphs.push(block);
    }
  }

  if (currentParagraphs.length > 0) {
    chapters.push({
      index: chapters.length,
      title: currentTitle,
      paragraphs: currentParagraphs,
    });
  }

  // If no chapter headings were detected (or one huge block), split cleanly into ~22-paragraph reading sections
  if (chapters.length <= 1 && blocks.length > 28) {
    const chunked: BookChapter[] = [];
    const chunkSize = 22;
    for (let i = 0; i < blocks.length; i += chunkSize) {
      chunked.push({
        index: chunked.length,
        title: `Section ${chunked.length + 1}`,
        paragraphs: blocks.slice(i, i + chunkSize),
      });
    }
    const totalWords = blocks.reduce((acc, p) => acc + p.split(' ').length, 0);
    return { chapters: chunked, totalWords };
  }

  // Drop tiny front-matter noise chapter if followed by real chapters
  const filtered =
    chapters.length > 2 && chapters[0].title === 'Opening' && chapters[0].paragraphs.join(' ').length < 350
      ? chapters.slice(1).map((c, idx) => ({ ...c, index: idx }))
      : chapters;

  const totalWords = filtered.reduce(
    (acc, ch) => acc + ch.paragraphs.reduce((pAcc, p) => pAcc + p.split(' ').length, 0),
    0
  );

  return { chapters: filtered, totalWords };
}

async function fetchLibriVoxDetails(librivoxId: string): Promise<{
  tracks: AudioTrack[];
  gutenbergId?: number;
  title?: string;
  author?: string;
}> {
  interface LibriVoxBookDetail {
    books?: Array<{
      id: string;
      title: string;
      url_text_source?: string;
      authors?: Array<{ first_name: string; last_name: string }>;
      sections?: Array<{
        section_number: string;
        title: string;
        listen_url: string;
        playtime: string;
        readers?: Array<{ display_name: string }>;
      }>;
    }>;
  }

  const data = await fetchJsonWithTimeout<LibriVoxBookDetail>(
    `https://librivox.org/api/feed/audiobooks/?id=${encodeURIComponent(librivoxId)}&extended=1&format=json`,
    8000
  );
  const book = data.books?.[0];
  if (!book) return { tracks: [] };

  const tracks: AudioTrack[] = (book.sections || []).map((s, idx) => ({
    index: idx,
    title: s.title || `Section ${s.section_number || idx + 1}`,
    listenUrl: s.listen_url,
    duration: s.playtime || '',
    reader: s.readers?.[0]?.display_name,
  }));

  const gutMatch = book.url_text_source?.match(/gutenberg\.org\/ebooks\/(\d+)/);
  const author = book.authors?.map((a) => `${a.first_name} ${a.last_name}`.trim()).join(', ');

  return {
    tracks,
    gutenbergId: gutMatch ? Number(gutMatch[1]) : undefined,
    title: book.title,
    author,
  };
}

async function fetchArchivePlainText(archiveId: string): Promise<string | null> {
  interface ArchiveFilesMeta {
    result?: Array<{ name: string; format?: string; size?: string }>;
  }
  const meta = await fetchJsonWithTimeout<ArchiveFilesMeta>(
    `https://archive.org/metadata/${encodeURIComponent(archiveId)}/files`,
    7000
  );
  const files = meta.result || [];
  const preferred =
    files.find((f) => f.name.endsWith('_djvu.txt')) ||
    files.find((f) => f.name.endsWith('.txt') && !f.name.includes('_meta')) ||
    files.find((f) => f.format === 'Text');

  if (!preferred) return null;
  const textUrl = `https://archive.org/download/${encodeURIComponent(archiveId)}/${encodeURIComponent(preferred.name)}`;
  return await fetchTextWithTimeout(textUrl, 12000);
}

async function findArchivePdfUrl(archiveId: string): Promise<string | null> {
  interface ArchiveFilesMeta {
    result?: Array<{ name: string; format?: string }>;
  }
  try {
    const meta = await fetchJsonWithTimeout<ArchiveFilesMeta>(
      `https://archive.org/metadata/${encodeURIComponent(archiveId)}/files`,
      7000
    );
    const files = meta.result || [];
    const pdf =
      files.find((f) => f.name.toLowerCase().endsWith('.pdf') && f.format === 'Text PDF') ||
      files.find((f) => f.name.toLowerCase().endsWith('.pdf'));
    if (!pdf) return null;
    return `https://archive.org/download/${encodeURIComponent(archiveId)}/${encodeURIComponent(pdf.name)}`;
  } catch {
    return null;
  }
}

function toPdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
    .trim();
}

interface BookContentQueryParams {
  id: string;
  source: BookSourceId;
  title: string;
  author: string;
  textUrl: string;
  gutenbergId?: number;
  archiveId: string;
  librivoxId: string;
  poet: string;
  poemTitle: string;
  epubUrl: string;
  htmlUrl: string;
  webUrl: string;
}

async function resolveBookContent(params: BookContentQueryParams): Promise<BookContentResponse> {
  const cached = getCached(contentCache, params.id);
  if (cached) return cached;

  let chapters: BookChapter[] = [];
  let totalWords = 0;
  let audioTracks: AudioTrack[] = [];
  let resolvedGutenbergId = params.gutenbergId;
  let embedUrl: string | undefined;

  if (params.source === 'poetrydb' && params.poet) {
    interface PoemItem {
      title: string;
      author: string;
      lines: string[];
    }
    const endpoint = params.poemTitle
      ? `https://poetrydb.org/author,title/${encodeURIComponent(params.poet)};${encodeURIComponent(params.poemTitle)}`
      : `https://poetrydb.org/author/${encodeURIComponent(params.poet)}`;
    const poems = await fetchJsonWithTimeout<PoemItem[]>(endpoint, 8000);
    if (Array.isArray(poems)) {
      chapters = poems.slice(0, 60).map((p, idx) => ({
        index: idx,
        title: p.title,
        paragraphs: p.lines,
        isVerse: true,
      }));
      totalWords = chapters.reduce(
        (acc, c) => acc + c.paragraphs.join(' ').split(/\s+/).length,
        0
      );
    }
  }

  if (params.librivoxId) {
    try {
      const lv = await fetchLibriVoxDetails(params.librivoxId);
      audioTracks = lv.tracks;
      if (!resolvedGutenbergId && lv.gutenbergId) {
        resolvedGutenbergId = lv.gutenbergId;
      }
    } catch (err) {
      console.warn('LibriVox detail fetch failed:', err);
    }
  }

  if (chapters.length === 0 && (params.textUrl || resolvedGutenbergId)) {
    const urlsToTry = [
      params.textUrl,
      resolvedGutenbergId ? `https://www.gutenberg.org/ebooks/${resolvedGutenbergId}.txt.utf-8` : '',
      resolvedGutenbergId
        ? `https://www.gutenberg.org/cache/epub/${resolvedGutenbergId}/pg${resolvedGutenbergId}.txt`
        : '',
    ].filter(Boolean);

    for (const candidate of urlsToTry) {
      try {
        const raw = await fetchTextWithTimeout(candidate, 12000);
        if (raw && raw.length > 200) {
          const parsed = parsePlainTextIntoChapters(raw);
          chapters = parsed.chapters;
          totalWords = parsed.totalWords;
          break;
        }
      } catch {
        // Try next fallback URL
      }
    }
  }

  if (chapters.length === 0 && params.archiveId) {
    embedUrl = `https://archive.org/embed/${encodeURIComponent(params.archiveId)}`;
    try {
      const raw = await fetchArchivePlainText(params.archiveId);
      if (raw && raw.length > 200) {
        const parsed = parsePlainTextIntoChapters(raw);
        chapters = parsed.chapters;
        totalWords = parsed.totalWords;
      }
    } catch {
      // Fall back to embedUrl if plain text unavailable
    }
  }

  const payload: BookContentResponse = {
    id: params.id,
    title: params.title,
    author: params.author,
    sourceLabel:
      params.source === 'gutenberg'
        ? 'Project Gutenberg'
        : params.source === 'archive'
          ? 'Internet Archive'
          : params.source === 'openlibrary'
            ? 'Open Library'
            : params.source === 'librivox'
              ? 'LibriVox'
              : 'PoetryDB',
    chapters,
    totalWords,
    audioTracks,
    embedUrl,
    downloadUrls: {
      epub: params.epubUrl || undefined,
      html: params.htmlUrl || undefined,
      text:
        params.textUrl ||
        (resolvedGutenbergId
          ? `https://www.gutenberg.org/ebooks/${resolvedGutenbergId}.txt.utf-8`
          : undefined),
      web: params.webUrl || undefined,
    },
  };

  if (chapters.length > 0 || audioTracks.length > 0 || embedUrl) {
    setCached(contentCache, params.id, payload);
  }

  return payload;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Joined Multi-API Books Endpoint
  app.get('/api/books', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const category = String(req.query.category || 'all').trim();
      const source = String(req.query.source || 'all').trim() as BookSourceId | 'all';
      const language = String(req.query.language || 'all').trim();
      const sort = String(req.query.sort || 'popular').trim();
      const page = Math.max(1, Number(req.query.page) || 1);

      const cacheKey = JSON.stringify({ q, category, source, language, sort, page });
      const cached = getCached(searchCache, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const activeSources: BookSourceId[] = [];
      if (source === 'all') {
        if (category === 'audiobooks') {
          activeSources.push('librivox');
        } else if (category === 'poetry') {
          activeSources.push('gutenberg', 'poetrydb', 'archive', 'openlibrary');
        } else {
          activeSources.push('gutenberg', 'archive', 'openlibrary', 'librivox');
          if (q) activeSources.push('poetrydb');
        }
      } else {
        activeSources.push(source);
      }

      const rowsPerSource = source === 'all' ? 12 : 24;

      const tasks: Array<
        Promise<{
          source: BookSourceId;
          books: UnifiedBook[];
          total: number;
          hasMore: boolean;
        }>
      > = [];

      if (activeSources.includes('gutenberg')) {
        tasks.push(
          queryGutendex({ q, category, language, sort, page }).then((r) => ({
            source: 'gutenberg' as const,
            ...r,
          }))
        );
      }
      if (activeSources.includes('archive')) {
        tasks.push(
          queryInternetArchive({ q, category, language, sort, page, rows: rowsPerSource }).then(
            (r) => ({
              source: 'archive' as const,
              ...r,
            })
          )
        );
      }
      if (activeSources.includes('openlibrary')) {
        tasks.push(
          queryOpenLibrary({ q, category, page, rows: rowsPerSource }).then((r) => ({
            source: 'openlibrary' as const,
            ...r,
          }))
        );
      }
      if (activeSources.includes('librivox')) {
        tasks.push(
          queryLibriVox({ q, category, page, rows: rowsPerSource }).then((r) => ({
            source: 'librivox' as const,
            ...r,
          }))
        );
      }
      if (activeSources.includes('poetrydb')) {
        tasks.push(
          queryPoetryDB({ q, page }).then((r) => ({
            source: 'poetrydb' as const,
            ...r,
          }))
        );
      }

      const settled = await Promise.allSettled(tasks);
      const sourceCounts: Record<BookSourceId, number> = {
        gutenberg: 0,
        archive: 0,
        openlibrary: 0,
        librivox: 0,
        poetrydb: 0,
      };
      const bookLists: UnifiedBook[][] = [];
      let totalAvailable = 0;
      let hasMore = false;
      const succeededSources: BookSourceId[] = [];

      for (const outcome of settled) {
        if (outcome.status === 'fulfilled') {
          const val = outcome.value;
          sourceCounts[val.source] = val.total;
          totalAvailable += val.total;
          if (val.hasMore) hasMore = true;
          if (val.books.length > 0) {
            bookLists.push(val.books);
            succeededSources.push(val.source);
          }
        }
      }

      const books = mergeAndInterleave(bookLists);
      const responsePayload: BooksSearchResponse = {
        books,
        totalAvailable,
        page,
        hasMore,
        sourceCounts,
        activeSources: succeededSources,
      };

      if (books.length > 0) {
        setCached(searchCache, cacheKey, responsePayload);
      }
      res.json(responsePayload);
    } catch (error) {
      console.error('Error in /api/books:', error);
      res.status(500).json({ error: 'Unable to reach book archives right now.' });
    }
  });

  // Unified Book Content / Reader Endpoint
  app.get('/api/book-content', async (req, res) => {
    try {
      const id = String(req.query.id || '').trim();
      const source = String(req.query.source || '').trim() as BookSourceId;
      if (!id || !source) {
        res.status(400).json({ error: 'Missing book id or source.' });
        return;
      }

      const payload = await resolveBookContent({
        id,
        source,
        title: String(req.query.title || 'Untitled').trim(),
        author: String(req.query.author || 'Unknown Author').trim(),
        textUrl: String(req.query.textUrl || '').trim(),
        gutenbergId: req.query.gutenbergId ? Number(req.query.gutenbergId) : undefined,
        archiveId: String(req.query.archiveId || '').trim(),
        librivoxId: String(req.query.librivoxId || '').trim(),
        poet: String(req.query.poet || '').trim(),
        poemTitle: String(req.query.poemTitle || '').trim(),
        epubUrl: String(req.query.epubUrl || '').trim(),
        htmlUrl: String(req.query.htmlUrl || '').trim(),
        webUrl: String(req.query.webUrl || '').trim(),
      });

      res.json(payload);
    } catch (error) {
      console.error('Error in /api/book-content:', error);
      res.status(500).json({ error: 'Could not load book content from archive.' });
    }
  });

  // Mobile-Ready PDF Download Endpoint
  app.get('/api/book-pdf', async (req, res) => {
    try {
      const id = String(req.query.id || '').trim();
      const source = String(req.query.source || '').trim() as BookSourceId;
      const title = String(req.query.title || 'Untitled').trim();
      const author = String(req.query.author || 'Unknown Author').trim();
      const archiveId = String(req.query.archiveId || '').trim();

      if (!id || !source) {
        res.status(400).json({ error: 'Missing book id or source.' });
        return;
      }

      const safeFilename =
        (title.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'vellum_book') +
        '.pdf';

      const content = await resolveBookContent({
        id,
        source,
        title,
        author,
        textUrl: String(req.query.textUrl || '').trim(),
        gutenbergId: req.query.gutenbergId ? Number(req.query.gutenbergId) : undefined,
        archiveId,
        librivoxId: String(req.query.librivoxId || '').trim(),
        poet: String(req.query.poet || '').trim(),
        poemTitle: String(req.query.poemTitle || '').trim(),
        epubUrl: '',
        htmlUrl: '',
        webUrl: '',
      });

      // Fallback to existing Internet Archive PDF file if no plain-text chapters exist
      if (content.chapters.length === 0 && archiveId) {
        const upstreamPdfUrl = await findArchivePdfUrl(archiveId);
        if (upstreamPdfUrl) {
          const upstream = await fetch(upstreamPdfUrl, {
            headers: { 'User-Agent': 'VellumOpenLibraryApp/1.0' },
          });
          if (upstream.ok && upstream.body) {
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
            Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]).pipe(
              res
            );
            return;
          }
        }
      }

      if (content.chapters.length === 0) {
        res.status(404).json({
          error: 'This edition does not have a text manuscript to export as PDF.',
        });
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);

      // A5 page size fits mobile phone screens comfortably without heavy pinching/zooming
      const doc = new PDFDocument({
        size: 'A5',
        margins: { top: 44, bottom: 44, left: 36, right: 36 },
        info: {
          Title: toPdfSafeText(title),
          Author: toPdfSafeText(author),
          Creator: 'Vellum Open Literary Library',
        },
      });

      doc.pipe(res);

      // Title Page
      doc.moveDown(3);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#555555')
        .text('VELLUM OPEN LIBRARY EDITION', { align: 'center', characterSpacing: 1.5 });
      doc.moveDown(1.5);
      doc
        .font('Times-Bold')
        .fontSize(22)
        .fillColor('#111111')
        .text(toPdfSafeText(title), { align: 'center' });
      doc.moveDown(0.75);
      doc
        .font('Times-Roman')
        .fontSize(13)
        .fillColor('#333333')
        .text(`by ${toPdfSafeText(author)}`, { align: 'center' });
      doc.moveDown(2.5);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#666666')
        .text(
          `Source Archive: ${toPdfSafeText(content.sourceLabel)}   |   Chapters: ${content.chapters.length}`,
          { align: 'center' }
        );

      // Chapters
      for (const chapter of content.chapters) {
        doc.addPage();
        doc
          .font('Times-Bold')
          .fontSize(15)
          .fillColor('#111111')
          .text(toPdfSafeText(chapter.title), { align: 'left' });
        doc.moveDown(0.8);

        if (chapter.isVerse) {
          doc.font('Times-Roman').fontSize(10.5).fillColor('#1a1a1a');
          for (const line of chapter.paragraphs) {
            const safeLine = toPdfSafeText(line);
            if (!safeLine) {
              doc.moveDown(0.5);
            } else {
              doc.text(safeLine, { lineGap: 2 });
            }
          }
        } else {
          doc.font('Times-Roman').fontSize(11).fillColor('#1a1a1a');
          for (const para of chapter.paragraphs) {
            const safePara = toPdfSafeText(para);
            if (!safePara) continue;
            doc.text(safePara, { align: 'left', lineGap: 3 });
            doc.moveDown(0.55);
          }
        }
      }

      doc.end();
    } catch (error) {
      console.error('Error in /api/book-pdf:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to generate PDF edition.' });
      }
    }
  });

  // Open Video Search (Internet Archive Public-Domain Moving Images)
  const VIDEO_COLLECTIONS: Record<string, string> = {
    all: '(collection:feature_films OR collection:classic_tv OR collection:animationandcartoons OR collection:sci_fi_horror OR collection:silent_films OR collection:prelinger)',
    feature_films: 'collection:feature_films',
    scifi: 'collection:sci_fi_horror',
    animation: 'collection:animationandcartoons',
    silent: 'collection:silent_films',
    documentary: 'collection:prelinger',
    classic_tv: 'collection:classic_tv',
  };

  function isBlockedOrPrivateHost(hostname: string): boolean {
    const h = hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.endsWith('.local') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return true;
    }
    return false;
  }

  function isUnsupportedProtectedVideoHost(hostname: string): boolean {
    const h = hostname.toLowerCase();
    return (
      h.includes('youtube.com') ||
      h === 'youtu.be' ||
      h.includes('googlevideo.com') ||
      h.includes('netflix.com') ||
      h.includes('vimeo.com') ||
      h.includes('tiktok.com') ||
      h.includes('instagram.com')
    );
  }

  async function resolveArchiveMp4(archiveId: string): Promise<{
    url: string;
    filename: string;
    sizeBytes: number | null;
    title: string;
  } | null> {
    interface ArchiveMetaFull {
      metadata?: { title?: string | string[] };
      files?: Array<{ name: string; format?: string; size?: string }>;
    }
    const meta = await fetchJsonWithTimeout<ArchiveMetaFull>(
      `https://archive.org/metadata/${encodeURIComponent(archiveId)}`,
      8000
    );
    const files = meta.files || [];
    const mp4Files = files
      .filter((f) => f.name.toLowerCase().endsWith('.mp4'))
      .map((f) => ({
        name: f.name,
        size: f.size ? Number(f.size) : null,
      }))
      .sort((a, b) => (a.size ?? Number.MAX_SAFE_INTEGER) - (b.size ?? Number.MAX_SAFE_INTEGER));

    // Prefer a reasonably sized MP4 (e.g., standard .mp4 or .ia.mp4) for reliable mobile downloads
    const picked =
      mp4Files.find((f) => !f.name.includes('_512kb') && (f.size === null || f.size < 450_000_000)) ||
      mp4Files[0];

    if (!picked) return null;
    const rawTitle = Array.isArray(meta.metadata?.title)
      ? meta.metadata?.title[0]
      : meta.metadata?.title || archiveId;

    return {
      url: `https://archive.org/download/${encodeURIComponent(archiveId)}/${picked.name
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`,
      filename:
        (rawTitle.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 60) || archiveId) +
        '.mp4',
      sizeBytes: picked.size,
      title: rawTitle,
    };
  }

  app.get('/api/videos', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const category = String(req.query.category || 'all').trim();
      const page = Math.max(1, Number(req.query.page) || 1);
      const rows = 20;

      const collectionClause = VIDEO_COLLECTIONS[category] || VIDEO_COLLECTIONS.all;
      const clauses = ['mediatype:movies', collectionClause, 'format:MPEG4'];
      if (q) {
        const safeQ = q.replace(/["()]/g, ' ').trim();
        clauses.push(`(title:(${safeQ}) OR creator:(${safeQ}) OR subject:(${safeQ}))`);
      }

      const url = new URL('https://archive.org/advancedsearch.php');
      url.searchParams.set('q', clauses.join(' AND '));
      ['identifier', 'title', 'creator', 'date', 'description', 'downloads'].forEach((f) =>
        url.searchParams.append('fl[]', f)
      );
      url.searchParams.append('sort[]', 'downloads desc');
      url.searchParams.set('rows', String(rows));
      url.searchParams.set('page', String(page));
      url.searchParams.set('output', 'json');

      interface ArchiveVideoSearch {
        response: {
          numFound: number;
          docs: Array<{
            identifier: string;
            title?: string | string[];
            creator?: string | string[];
            date?: string;
            description?: string | string[];
            downloads?: number;
          }>;
        };
      }

      const data = await fetchJsonWithTimeout<ArchiveVideoSearch>(url.toString(), 8000);
      const docs = data.response?.docs || [];
      const total = data.response?.numFound || 0;

      const videos: OpenVideoItem[] = docs
        .filter((d) => d.identifier && d.title)
        .map((d) => {
          const titleStr = Array.isArray(d.title) ? d.title[0] : d.title || 'Untitled Video';
          const creatorStr = Array.isArray(d.creator)
            ? d.creator[0]
            : d.creator || 'Public Domain Archive';
          const descStr = Array.isArray(d.description) ? d.description[0] : d.description || '';
          const yearMatch = d.date ? d.date.match(/\d{4}/) : null;

          return {
            id: d.identifier,
            title: titleStr,
            creator: creatorStr,
            year: yearMatch ? yearMatch[0] : null,
            downloads: typeof d.downloads === 'number' ? d.downloads : null,
            description: stripHtml(descStr).slice(0, 320),
            thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
            archiveUrl: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
          };
        });

      const payload: VideosSearchResponse = {
        videos,
        totalAvailable: total,
        page,
        hasMore: page * rows < total,
      };
      res.json(payload);
    } catch (error) {
      console.error('Error in /api/videos:', error);
      res.status(500).json({ error: 'Unable to load public-domain video archive right now.' });
    }
  });

  app.get('/api/video-inspect', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      const archiveIdParam = String(req.query.archiveId || '').trim();

      let archiveId = archiveIdParam;
      if (!archiveId && rawUrl) {
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          res.status(400).json({ error: 'Please enter a valid video URL starting with https://.' });
          return;
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          res.status(400).json({ error: 'Only HTTP/HTTPS video links are supported.' });
          return;
        }
        if (isBlockedOrPrivateHost(parsed.hostname)) {
          res.status(400).json({ error: 'Local or private network URLs are not permitted.' });
          return;
        }
        if (isUnsupportedProtectedVideoHost(parsed.hostname)) {
          res.status(400).json({
            error:
              'YouTube and protected streaming sites cannot be downloaded. Use an Internet Archive link or a direct .mp4 / .webm file URL.',
          });
          return;
        }

        const iaMatch = rawUrl.match(/archive\.org\/(?:details|download|embed)\/([^/?#]+)/i);
        if (iaMatch) {
          archiveId = iaMatch[1];
        } else {
          // Direct video file URL check via HEAD
          const headRes = await fetch(rawUrl, { method: 'HEAD' });
          const contentType = headRes.headers.get('content-type') || '';
          const contentLength = headRes.headers.get('content-length');
          if (
            !headRes.ok ||
            (!contentType.startsWith('video/') &&
              !rawUrl.toLowerCase().match(/\.(mp4|webm|mov|m4v)(\?|$)/))
          ) {
            res.status(400).json({
              error:
                'That link does not point directly to a downloadable MP4/WebM video file or an Internet Archive video item.',
            });
            return;
          }
          const filename =
            decodeURIComponent(parsed.pathname.split('/').pop() || 'video.mp4').replace(
              /[^a-zA-Z0-9._-]/g,
              '_'
            ) || 'video.mp4';
          const result: VideoInspectResponse = {
            title: filename.replace(/\.(mp4|webm|mov|m4v)$/i, ''),
            filename,
            sizeBytes: contentLength ? Number(contentLength) : null,
            downloadUrl: `/api/video-download?url=${encodeURIComponent(rawUrl)}`,
            previewUrl: rawUrl,
            sourceLabel: parsed.hostname,
          };
          res.json(result);
          return;
        }
      }

      if (!archiveId) {
        res.status(400).json({ error: 'Provide an archiveId or direct video URL.' });
        return;
      }

      const resolved = await resolveArchiveMp4(archiveId);
      if (!resolved) {
        res.status(404).json({ error: 'No MP4 video file found for this archive item.' });
        return;
      }

      const payload: VideoInspectResponse = {
        title: resolved.title,
        filename: resolved.filename,
        sizeBytes: resolved.sizeBytes,
        downloadUrl: `/api/video-download?archiveId=${encodeURIComponent(archiveId)}`,
        previewUrl: resolved.url,
        sourceLabel: 'Internet Archive',
      };
      res.json(payload);
    } catch (error) {
      console.error('Error in /api/video-inspect:', error);
      res.status(500).json({ error: 'Unable to inspect that video link.' });
    }
  });

  app.get('/api/video-download', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      const archiveId = String(req.query.archiveId || '').trim();

      const fileParam = String(req.query.file || '').trim();
      let targetUrl = '';
      let filename = 'vellum_video.mp4';

      if (archiveId) {
        if (fileParam) {
          interface ArchiveFilesOnly {
            files?: Array<{ name: string }>;
          }
          const meta = await fetchJsonWithTimeout<ArchiveFilesOnly>(
            `https://archive.org/metadata/${encodeURIComponent(archiveId)}`,
            8000
          );
          const matched = (meta.files || []).find((f) => f.name === fileParam);
          if (!matched) {
            res.status(404).json({ error: 'Requested episode file not found.' });
            return;
          }
          targetUrl = `https://archive.org/download/${encodeURIComponent(archiveId)}/${matched.name
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`;
          filename =
            matched.name.split('/').pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || 'episode.mp4';
        } else {
          const resolved = await resolveArchiveMp4(archiveId);
          if (!resolved) {
            res.status(404).json({ error: 'No MP4 file found for this video.' });
            return;
          }
          targetUrl = resolved.url;
          filename = resolved.filename;
        }
      } else if (rawUrl) {
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          res.status(400).json({ error: 'Invalid video URL.' });
          return;
        }
        if (
          (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
          isBlockedOrPrivateHost(parsed.hostname) ||
          isUnsupportedProtectedVideoHost(parsed.hostname)
        ) {
          res.status(400).json({ error: 'This URL cannot be downloaded.' });
          return;
        }
        targetUrl = rawUrl;
        filename =
          decodeURIComponent(parsed.pathname.split('/').pop() || 'video.mp4').replace(
            /[^a-zA-Z0-9._-]/g,
            '_'
          ) || 'video.mp4';
      } else {
        res.status(400).json({ error: 'Missing archiveId or url.' });
        return;
      }

      const upstream = await fetch(targetUrl, {
        headers: { 'User-Agent': 'VellumOpenLibraryApp/1.0' },
      });

      if (!upstream.ok || !upstream.body) {
        res.status(502).json({ error: 'Upstream video file could not be streamed.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      const contentLength = upstream.headers.get('content-length');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      if (contentLength) res.setHeader('Content-Length', contentLength);

      Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
    } catch (error) {
      console.error('Error in /api/video-download:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Video download failed.' });
      }
    }
  });

  // Movies & Series Catalog API
  app.get('/api/cinema', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const type = String(req.query.type || 'all').trim(); // 'all' | 'movies' | 'series'
      const genre = String(req.query.genre || 'all').trim();
      const page = Math.max(1, Number(req.query.page) || 1);
      const rows = 20;

      const genreClauseMap: Record<string, string> = {
        all: '',
        action: '(subject:western OR subject:adventure OR subject:action OR collection:westerns)',
        scifi: '(collection:sci_fi_horror OR subject:"science fiction" OR subject:horror)',
        noir: '(collection:film_noir OR subject:mystery OR subject:detective OR subject:"film noir")',
        comedy: '(collection:comedy_films OR subject:comedy)',
        animation: '(collection:animationandcartoons OR subject:animation)',
        documentary: '(collection:prelinger OR subject:documentary)',
      };

      let baseCollection =
        '(collection:feature_films OR collection:classic_tv OR collection:film_noir OR collection:comedy_films OR collection:sci_fi_horror OR collection:animationandcartoons)';
      if (type === 'movies') {
        baseCollection =
          '(collection:feature_films OR collection:film_noir OR collection:comedy_films OR collection:sci_fi_horror OR collection:silent_films)';
      } else if (type === 'series') {
        baseCollection = 'collection:classic_tv';
      }

      const clauses = [
        'mediatype:movies',
        baseCollection,
        'format:MPEG4',
        '-title:"Sex Madness"',
        '-subject:erotica',
      ];
      if (genreClauseMap[genre]) clauses.push(genreClauseMap[genre]);
      if (q) {
        const safeQ = q.replace(/["()]/g, ' ').trim();
        clauses.push(`(title:(${safeQ}) OR creator:(${safeQ}) OR subject:(${safeQ}))`);
      }

      const url = new URL('https://archive.org/advancedsearch.php');
      url.searchParams.set('q', clauses.join(' AND '));
      [
        'identifier',
        'title',
        'creator',
        'date',
        'description',
        'downloads',
        'collection',
        'subject',
        'avg_rating',
      ].forEach((f) => url.searchParams.append('fl[]', f));
      url.searchParams.append('sort[]', 'downloads desc');
      url.searchParams.set('rows', String(rows));
      url.searchParams.set('page', String(page));
      url.searchParams.set('output', 'json');

      interface ArchiveCinemaSearch {
        response: {
          numFound: number;
          docs: Array<{
            identifier: string;
            title?: string | string[];
            creator?: string | string[];
            date?: string;
            description?: string | string[];
            downloads?: number;
            collection?: string | string[];
            subject?: string | string[];
            avg_rating?: string | number;
          }>;
        };
      }

      const data = await fetchJsonWithTimeout<ArchiveCinemaSearch>(url.toString(), 8000);
      const docs = data.response?.docs || [];
      const total = data.response?.numFound || 0;

      const videos: OpenVideoItem[] = docs
        .filter((d) => d.identifier && d.title)
        .map((d) => {
          const titleStr = Array.isArray(d.title) ? d.title[0] : d.title || 'Untitled';
          const creatorStr = Array.isArray(d.creator)
            ? d.creator[0]
            : d.creator || 'Classic Cinema Archive';
          const descStr = Array.isArray(d.description) ? d.description[0] : d.description || '';
          const yearMatch = d.date ? d.date.match(/\d{4}/) : null;
          const cols = Array.isArray(d.collection) ? d.collection : d.collection ? [d.collection] : [];
          const isSeries =
            type === 'series' ||
            cols.some((c) => c === 'classic_tv' || c === 'television') ||
            /tv show|series|season|episode/i.test(titleStr);

          const rawSubjects = Array.isArray(d.subject)
            ? d.subject
            : typeof d.subject === 'string'
              ? d.subject.split(/[;,]/).map((s) => s.trim())
              : [];
          const genres = rawSubjects
            .map((s) => s.trim())
            .filter((s) => s.length >= 3 && s.length <= 24 && !/archive|public domain/i.test(s))
            .slice(0, 3);
          if (genres.length === 0) {
            genres.push(isSeries ? 'Classic Series' : 'Feature Film');
          }

          const dlCount = typeof d.downloads === 'number' ? d.downloads : 0;
          const rawAvg = d.avg_rating !== undefined ? Number(d.avg_rating) : NaN;
          let rating = 7.0;
          if (!Number.isNaN(rawAvg) && rawAvg > 0) {
            rating = Number(Math.min(9.5, Math.max(5.5, rawAvg * 1.85)).toFixed(1));
          } else if (dlCount > 0) {
            const logScore = 5.6 + Math.min(3.5, Math.log10(dlCount + 10) * 0.56);
            rating = Number(logScore.toFixed(1));
          }

          return {
            id: d.identifier,
            title: titleStr,
            creator: creatorStr,
            year: yearMatch ? yearMatch[0] : null,
            downloads: typeof d.downloads === 'number' ? d.downloads : null,
            rating,
            genres,
            description: stripHtml(descStr).slice(0, 320),
            thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
            archiveUrl: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
            kind: isSeries ? 'series' : 'movie',
          };
        });

      const payload: VideosSearchResponse = {
        videos,
        totalAvailable: total,
        page,
        hasMore: page * rows < total,
      };
      res.json(payload);
    } catch (error) {
      console.error('Error in /api/cinema:', error);
      res.status(500).json({ error: 'Unable to load movies and series right now.' });
    }
  });

  // Resolve Movie or Multi-Episode Series Stream
  app.get('/api/cinema-stream', async (req, res) => {
    try {
      const id = String(req.query.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Missing cinema item id.' });
        return;
      }

      interface ArchiveCinemaMeta {
        metadata?: {
          title?: string | string[];
          creator?: string | string[];
          date?: string;
          description?: string | string[];
        };
        files?: Array<{
          name: string;
          format?: string;
          size?: string;
          length?: string;
          source?: string;
        }>;
      }

      const meta = await fetchJsonWithTimeout<ArchiveCinemaMeta>(
        `https://archive.org/metadata/${encodeURIComponent(id)}`,
        9000
      );

      const rawTitle = Array.isArray(meta.metadata?.title)
        ? meta.metadata?.title[0]
        : meta.metadata?.title || id;
      const rawCreator = Array.isArray(meta.metadata?.creator)
        ? meta.metadata?.creator[0]
        : meta.metadata?.creator || 'Public Domain Archive';
      const rawDesc = Array.isArray(meta.metadata?.description)
        ? meta.metadata?.description[0]
        : meta.metadata?.description || '';
      const yearMatch = meta.metadata?.date ? meta.metadata.date.match(/\d{4}/) : null;

      // Deduplicate derivative _512kb.mp4 / .ia.mp4 if original .mp4 exists for the same stem
      const allMp4 = (meta.files || []).filter((f) => f.name.toLowerCase().endsWith('.mp4'));
      const byStem = new Map<string, (typeof allMp4)[number]>();
      for (const file of allMp4) {
        if (file.name.includes('_512kb')) continue;
        const stem = file.name.replace(/\.ia\.mp4$/i, '').replace(/\.mp4$/i, '');
        const existing = byStem.get(stem);
        if (!existing || (!file.name.endsWith('.ia.mp4') && existing.name.endsWith('.ia.mp4'))) {
          byStem.set(stem, file);
        }
      }

      const chosenFiles = Array.from(byStem.values()).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );

      const episodes: CinemaEpisode[] = chosenFiles.map((file, idx) => {
        const cleanName = (file.name.split('/').pop() || file.name)
          .replace(/\.ia\.mp4$/i, '')
          .replace(/\.mp4$/i, '')
          .replace(/[_]+/g, ' ')
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .trim();

        const durationSec = file.length ? Number(file.length) : NaN;
        let duration: string | undefined;
        if (!Number.isNaN(durationSec) && durationSec > 0) {
          const mins = Math.floor(durationSec / 60);
          const secs = Math.floor(durationSec % 60);
          duration = `${mins}:${String(secs).padStart(2, '0')}`;
        }

        return {
          index: idx,
          title: cleanName || `Part ${idx + 1}`,
          filename: file.name,
          streamUrl: `https://archive.org/download/${encodeURIComponent(id)}/${file.name
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
          downloadUrl: `/api/video-download?archiveId=${encodeURIComponent(id)}&file=${encodeURIComponent(file.name)}`,
          sizeBytes: file.size ? Number(file.size) : null,
          duration,
        };
      });

      const payload: CinemaStreamResponse = {
        id,
        title: rawTitle,
        creator: rawCreator,
        year: yearMatch ? yearMatch[0] : null,
        description: stripHtml(rawDesc),
        episodes,
        embedUrl: `https://archive.org/embed/${encodeURIComponent(id)}`,
      };
      res.json(payload);
    } catch (error) {
      console.error('Error in /api/cinema-stream:', error);
      res.status(500).json({ error: 'Unable to load video stream.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vellum library server listening on http://localhost:${PORT}`);
  });
}

startServer();
