import { useCallback, useEffect, useState } from 'react';
import type { ReadingProgress, UnifiedBook } from '../types/books.ts';

export type ReaderTheme = 'neon' | 'night' | 'paper' | 'sepia';
export type ReaderFontMode = 'serif' | 'sans';

export interface ReaderSettings {
  theme: ReaderTheme;
  fontSize: number;
  fontMode: ReaderFontMode;
}

const SHELF_KEY = 'vellum_saved_shelf_v1';
const PROGRESS_KEY = 'vellum_reading_progress_v1';
const SETTINGS_KEY = 'vellum_reader_settings_v2';

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'neon',
  fontSize: 19,
  fontMode: 'serif',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useLibraryStorage() {
  const [savedBooks, setSavedBooks] = useState<UnifiedBook[]>(() =>
    readJson<UnifiedBook[]>(SHELF_KEY, [])
  );
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
  );
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() =>
    readJson<ReaderSettings>(SETTINGS_KEY, DEFAULT_SETTINGS)
  );

  useEffect(() => {
    try {
      localStorage.setItem(SHELF_KEY, JSON.stringify(savedBooks));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedBooks]);

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progressMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [progressMap]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(readerSettings));
    } catch {
      // Ignore storage quota errors
    }
  }, [readerSettings]);

  const isSaved = useCallback(
    (bookId: string) => savedBooks.some((b) => b.id === bookId),
    [savedBooks]
  );

  const toggleSaveBook = useCallback((book: UnifiedBook) => {
    setSavedBooks((prev) => {
      if (prev.some((b) => b.id === book.id)) {
        return prev.filter((b) => b.id !== book.id);
      }
      return [book, ...prev];
    });
  }, []);

  const updateProgress = useCallback(
    (book: UnifiedBook, chapterIndex: number, scrollPercent: number) => {
      setProgressMap((prev) => ({
        ...prev,
        [book.id]: {
          bookId: book.id,
          chapterIndex,
          scrollPercent,
          updatedAt: Date.now(),
        },
      }));
      // Automatically keep started books in shelf history if not already saved
      setSavedBooks((prev) => {
        if (prev.some((b) => b.id === book.id)) return prev;
        return [book, ...prev];
      });
    },
    []
  );

  const mostRecentBook = savedBooks
    .slice()
    .sort((a, b) => (progressMap[b.id]?.updatedAt || 0) - (progressMap[a.id]?.updatedAt || 0))
    .find((b) => Boolean(progressMap[b.id]));

  return {
    savedBooks,
    progressMap,
    readerSettings,
    setReaderSettings,
    isSaved,
    toggleSaveBook,
    updateProgress,
    mostRecentBook,
  };
}
