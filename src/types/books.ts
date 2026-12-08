export type BookSourceId = 'gutenberg' | 'archive' | 'openlibrary' | 'librivox' | 'poetrydb';

export interface BookAuthor {
  name: string;
  lifespan?: string;
}

export interface BookReadMeta {
  gutenbergId?: number;
  textUrl?: string;
  htmlUrl?: string;
  epubUrl?: string;
  archiveId?: string;
  openLibraryKey?: string;
  librivoxId?: string;
  poet?: string;
  poemTitle?: string;
  webUrl?: string;
}

export interface UnifiedBook {
  id: string;
  source: BookSourceId;
  sourceLabel: string;
  mergedSources: string[];
  title: string;
  authors: BookAuthor[];
  subjects: string[];
  summary: string;
  coverUrl: string | null;
  language: string;
  publishYear: string | null;
  downloads: number | null;
  hasFullText: boolean;
  hasAudio: boolean;
  totalTime?: string;
  readMeta: BookReadMeta;
}

export interface BooksSearchResponse {
  books: UnifiedBook[];
  totalAvailable: number;
  page: number;
  hasMore: boolean;
  sourceCounts: Record<BookSourceId, number>;
  activeSources: BookSourceId[];
}

export interface BookChapter {
  index: number;
  title: string;
  paragraphs: string[];
  isVerse?: boolean;
}

export interface AudioTrack {
  index: number;
  title: string;
  listenUrl: string;
  duration: string;
  reader?: string;
}

export interface BookContentResponse {
  id: string;
  title: string;
  author: string;
  sourceLabel: string;
  chapters: BookChapter[];
  totalWords: number;
  audioTracks: AudioTrack[];
  embedUrl?: string;
  downloadUrls: {
    epub?: string;
    html?: string;
    text?: string;
    web?: string;
  };
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  scrollPercent: number;
  updatedAt: number;
}
