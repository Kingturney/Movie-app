import {
  BookOpen,
  Bookmark,
  ChevronDown,
  Clapperboard,
  Download,
  Headphones,
  Home,
  Library,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { BookCard } from './components/BookCard.tsx';
import { BookDetailModal } from './components/BookDetailModal.tsx';
import { BookReader } from './components/BookReader.tsx';
import { MoviesAndSeries } from './components/MoviesAndSeries.tsx';
import { VideoDownloader } from './components/VideoDownloader.tsx';
import { useLibraryStorage } from './hooks/useLibraryStorage.ts';
import type { BookSourceId, BooksSearchResponse, UnifiedBook } from './types/books.ts';

const GENRE_TABS = [
  { id: 'all', label: 'All Books' },
  { id: 'fiction', label: 'Fiction' },
  { id: 'classics', label: 'Classics' },
  { id: 'scifi', label: 'Sci-Fi & Fantasy' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'romance', label: 'Romance' },
  { id: 'philosophy', label: 'Philosophy' },
  { id: 'history', label: 'History' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'poetry', label: 'Poetry' },
  { id: 'audiobooks', label: 'Audiobooks' },
];

const SOURCE_OPTIONS: Array<{ id: BookSourceId | 'all'; label: string }> = [
  { id: 'all', label: 'All Joined Archives (5)' },
  { id: 'gutenberg', label: 'Project Gutenberg' },
  { id: 'archive', label: 'Internet Archive' },
  { id: 'openlibrary', label: 'Open Library' },
  { id: 'librivox', label: 'LibriVox Audiobooks' },
  { id: 'poetrydb', label: 'PoetryDB' },
];

const LANGUAGE_OPTIONS = [
  { id: 'all', label: 'All Languages' },
  { id: 'en', label: 'English' },
  { id: 'fr', label: 'French' },
  { id: 'es', label: 'Spanish' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
];

export default function App() {
  const {
    savedBooks,
    progressMap,
    readerSettings,
    setReaderSettings,
    isSaved,
    toggleSaveBook,
    updateProgress,
    mostRecentBook,
  } = useLibraryStorage();

  const [activeView, setActiveView] = useState<'catalog' | 'shelf' | 'videos' | 'cinema'>(
    'cinema'
  );
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<BookSourceId | 'all'>('all');
  const [language, setLanguage] = useState('all');
  const [sortBy, setSortBy] = useState<'popular' | 'title'>('popular');
  const [page, setPage] = useState(1);

  const [books, setBooks] = useState<UnifiedBook[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [sourceCounts, setSourceCounts] = useState<Record<BookSourceId, number>>({
    gutenberg: 79800,
    archive: 4928000,
    openlibrary: 668000,
    librivox: 15000,
    poetrydb: 12,
  });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedBook, setSelectedBook] = useState<UnifiedBook | null>(null);
  const [readingBook, setReadingBook] = useState<UnifiedBook | null>(null);

  const fetchBooks = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          category,
          source: sourceFilter,
          language,
          sort: sortBy,
          page: String(targetPage),
        });
        if (appliedQuery) params.set('q', appliedQuery);

        const res = await fetch(`/api/books?${params.toString()}`);
        if (!res.ok) throw new Error('Unable to reach open book archives.');
        const data = (await res.json()) as BooksSearchResponse;

        setBooks((prev) => {
          if (!append) return data.books;
          const existingIds = new Set(prev.map((b) => b.id));
          return [...prev, ...data.books.filter((b) => !existingIds.has(b.id))];
        });
        setTotalAvailable(data.totalAvailable);
        setHasMore(data.hasMore);
        if (data.sourceCounts) {
          setSourceCounts((prev) => ({
            gutenberg: data.sourceCounts.gutenberg || prev.gutenberg,
            archive: data.sourceCounts.archive || prev.archive,
            openlibrary: data.sourceCounts.openlibrary || prev.openlibrary,
            librivox: data.sourceCounts.librivox || prev.librivox,
            poetrydb: data.sourceCounts.poetrydb || prev.poetrydb,
          }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong loading books.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [appliedQuery, category, language, sortBy, sourceFilter]
  );

  useEffect(() => {
    setPage(1);
    fetchBooks(1, false);
  }, [fetchBooks]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setActiveView('catalog');
    setAppliedQuery(searchInput.trim());
    const catalogEl = document.getElementById('catalog');
    if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth' });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setCategory('all');
    setSourceFilter('all');
    setLanguage('all');
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchBooks(nextPage, true);
  };

  const openCollection = (targetCategory: string, targetQuery = '') => {
    setActiveView('catalog');
    setCategory(targetCategory);
    setSearchInput(targetQuery);
    setAppliedQuery(targetQuery);
    setSourceFilter('all');
    const el = document.getElementById('catalog');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const openRandomClassic = () => {
    if (books.length === 0) return;
    const readable = books.filter((b) => b.hasFullText);
    const pool = readable.length > 0 ? readable : books;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setReadingBook(pick);
  };

  if (readingBook) {
    return (
      <BookReader
        book={readingBook}
        initialProgress={progressMap[readingBook.id]}
        settings={readerSettings}
        onUpdateSettings={setReaderSettings}
        onUpdateProgress={updateProgress}
        onClose={() => setReadingBook(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#080612] text-[#F4F7FF] flex flex-col tracking-[0.01em] pb-24 md:pb-0">
      {/* Top Bar Contract: 1 row, top-left dropdown preserved */}
      <header className="border-b border-[#221A3A] bg-[#0D091D]/95 sticky top-0 z-30 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 sm:gap-8 px-3 sm:px-6 py-3">
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div className="relative">
              <select
                aria-label="Choose section: eBook, Movies & Series, or Video Downloader"
                value={
                  activeView === 'videos'
                    ? 'video_downloader'
                    : activeView === 'cinema'
                      ? 'cinema'
                      : 'ebook'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'video_downloader') {
                    setActiveView('videos');
                  } else if (val === 'cinema') {
                    setActiveView('cinema');
                  } else {
                    setActiveView('catalog');
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="appearance-none border border-[#B86BFF]/55 bg-[#16102B] pl-3 pr-8 py-1.5 text-xs font-semibold text-[#C084FC] rounded-lg focus:outline-none focus:border-[#B86BFF] shadow-[0_0_14px_rgba(184,107,255,0.18)] cursor-pointer"
              >
                <option value="ebook" className="bg-[#110D1F] text-[#F4F7FF]">
                  eBook
                </option>
                <option value="cinema" className="bg-[#110D1F] text-[#F4F7FF]">
                  Movies &amp; Series
                </option>
                <option value="video_downloader" className="bg-[#110D1F] text-[#F4F7FF]">
                  Video Downloader
                </option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#C084FC]"
                aria-hidden="true"
              />
            </div>

            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveView('cinema');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="font-serif text-2xl font-semibold tracking-tight bg-gradient-to-r from-[#F4F7FF] via-[#C084FC] to-[#00F0FF] bg-clip-text text-transparent whitespace-nowrap shrink-0"
            >
              Vellum
            </a>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#94A3B8]"
          >
            <button
              type="button"
              onClick={() => {
                setActiveView('catalog');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'catalog' ? 'text-[#00F0FF] font-semibold' : ''
              }`}
            >
              eBooks
            </button>
            <button
              type="button"
              onClick={() => openCollection('audiobooks')}
              className="hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0"
            >
              Audiobooks
            </button>
            <button
              type="button"
              onClick={() => setActiveView('shelf')}
              className={`hover:text-[#FF2E93] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeView === 'shelf' ? 'text-[#FF2E93] font-semibold' : ''
              }`}
            >
              My Shelf ({savedBooks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveView('cinema')}
              className={`hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'cinema' ? 'text-[#00F0FF] font-semibold' : ''
              }`}
            >
              Movies &amp; Series
            </button>
            <button
              type="button"
              onClick={() => setActiveView('videos')}
              className={`hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'videos' ? 'text-[#39FF14] font-semibold' : ''
              }`}
            >
              Video Downloader
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label="Jump to search"
              onClick={() => {
                const target =
                  activeView === 'cinema'
                    ? document.getElementById('cinema-search-input')
                    : activeView === 'videos'
                      ? document.getElementById('video-url-input')
                      : document.getElementById('book-search-input');
                if (target) {
                  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  target.focus();
                } else {
                  setActiveView('cinema');
                }
              }}
              className="p-2 text-[#C084FC] hover:text-[#00F0FF] transition-colors rounded-full hover:bg-[#1B1530]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            {mostRecentBook ? (
              <button
                type="button"
                onClick={() => setReadingBook(mostRecentBook)}
                className="inline-flex items-center gap-2 bg-[#B86BFF] px-3.5 sm:px-4 py-2 text-xs font-semibold text-[#080612] rounded-full hover:bg-[#CA8EFF] transition-colors shadow-[0_0_18px_rgba(184,107,255,0.3)] whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Continue Reading</span>
                <span className="sm:hidden">Read</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openRandomClassic}
                disabled={books.length === 0}
                className="inline-flex items-center gap-2 bg-[#B86BFF] px-3.5 sm:px-4 py-2 text-xs font-semibold text-[#080612] rounded-full hover:bg-[#CA8EFF] transition-colors shadow-[0_0_18px_rgba(184,107,255,0.3)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Random Book</span>
                <span className="sm:hidden">Books</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1" id="top">
        {activeView === 'cinema' ? (
          <MoviesAndSeries />
        ) : activeView === 'videos' ? (
          <VideoDownloader />
        ) : activeView === 'shelf' ? (
          <section className="mx-auto max-w-7xl px-3 sm:px-6 py-8 sm:py-10">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E253B] pb-5">
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F4F7FF]">
                My Saved Shelf
              </h1>
              <button
                type="button"
                onClick={() => setActiveView('catalog')}
                className="border border-[#2A3454] bg-[#0E111D] px-4 py-2 text-sm font-medium text-[#F4F7FF] rounded-sm hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0"
              >
                Return to Full Catalog
              </button>
            </div>

            {savedBooks.length === 0 ? (
              <div className="my-16 mx-auto max-w-md text-center">
                <Library className="mx-auto h-10 w-10 text-[#00F0FF]/70" aria-hidden="true" />
                <h2 className="mt-4 font-serif text-2xl font-semibold">Your shelf is empty</h2>
                <p className="mt-2 text-sm text-[#94A3B8]">
                  Save any novel, poem, or audiobook from the catalog to build your personal
                  reading list.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('catalog')}
                  className="mt-6 bg-[#00F0FF] px-5 py-2.5 text-sm font-semibold text-[#07080F] rounded-sm hover:bg-[#66F7FF] transition-colors"
                >
                  Explore Free Books
                </button>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-4 gap-x-2.5 gap-y-5 sm:gap-x-5 sm:gap-y-8 lg:gap-x-6 lg:gap-y-10">
                {savedBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    isSaved={true}
                    progress={progressMap[book.id]}
                    onSelect={setSelectedBook}
                    onReadNow={setReadingBook}
                    onToggleSave={toggleSaveBook}
                  />
                ))}
              </div>
            )}

            <div className="mt-14 border-t border-[#1E253B] pt-8">
              <p className="text-xs uppercase tracking-widest text-[#FF2E93]">
                Personal Reading Room
              </p>
              <p className="mt-2 max-w-2xl text-sm text-[#94A3B8]">
                Saved novels, audiobooks, and PDF-ready editions with chapter progress preserved.
              </p>
            </div>
          </section>
        ) : (
          <>
            {/* Compact Top Search Bar */}
            <section className="border-b border-[#1E253B]">
              <div className="mx-auto max-w-7xl px-3 sm:px-6 py-6 sm:py-8">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F4F7FF]">
                    eBooks &amp; Library
                  </h1>

                  {/* Unified Multi-API Search Form */}
                  <form onSubmit={handleSearchSubmit} className="w-full md:max-w-xl">
                    <div className="flex items-stretch border border-[#2A3454] bg-[#0E111D] rounded-sm focus-within:border-[#00F0FF] focus-within:shadow-[0_0_24px_rgba(0,240,255,0.2)] transition-shadow">
                      <label htmlFor="book-search-input" className="sr-only">
                        Search books by title, author, or subject
                      </label>
                      <div className="flex items-center pl-4 text-[#00F0FF]">
                        <Search className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <input
                        id="book-search-input"
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search by title, author, or topic (e.g. Austen, Sherlock, Odyssey)..."
                        className="w-full bg-transparent px-3 py-3 text-sm text-[#F4F7FF] placeholder:text-[#64748B] focus:outline-none"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('');
                            if (appliedQuery) setAppliedQuery('');
                          }}
                          aria-label="Clear search query"
                          className="px-2.5 text-[#94A3B8] hover:text-[#F4F7FF]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="submit"
                        className="bg-[#00F0FF] px-6 text-sm font-semibold text-[#07080F] hover:bg-[#66F7FF] transition-colors whitespace-nowrap shrink-0"
                      >
                        Search
                      </button>
                    </div>
                  </form>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#94A3B8]">
                  <span>Popular:</span>
                  {[
                    { label: 'Jane Austen', q: 'Jane Austen', cat: 'all' },
                    { label: 'Science Fiction', q: '', cat: 'scifi' },
                    { label: 'Mystery', q: '', cat: 'mystery' },
                    { label: 'Philosophy', q: '', cat: 'philosophy' },
                    { label: 'Poetry', q: '', cat: 'poetry' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => openCollection(item.cat, item.q)}
                      className="underline decoration-[#2A3454] underline-offset-4 hover:text-[#00F0FF] hover:decoration-[#00F0FF] transition-colors whitespace-nowrap"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Main Catalog Section */}
            <section id="catalog" className="mx-auto max-w-7xl px-3 sm:px-6 py-10 sm:py-12">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-serif text-3xl font-semibold text-[#F4F7FF]">
                    {appliedQuery
                      ? `Results for “${appliedQuery}”`
                      : GENRE_TABS.find((g) => g.id === category)?.label || 'All Books'}
                  </h2>
                  <p className="mt-1 text-sm text-[#94A3B8] tabular-nums">
                    {loading
                      ? 'Querying connected literary archives...'
                      : `${totalAvailable.toLocaleString()} indexed editions matched · Showing ${books.length}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveView('shelf')}
                  className="md:hidden inline-flex items-center gap-1.5 border border-[#FF2E93]/50 bg-[#0E111D] px-3 py-1.5 text-xs font-medium text-[#FF2E93] rounded-sm tabular-nums"
                >
                  <Library className="h-3.5 w-3.5" />
                  <span>My Shelf ({savedBooks.length})</span>
                </button>
              </div>

              {/* Genre Tabs */}
              <div
                className="mt-6 flex items-center gap-1.5 overflow-x-auto border-b border-[#1E253B] pb-3"
                role="tablist"
                aria-label="Browse by genre"
              >
                {GENRE_TABS.map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(tab.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#00F0FF] text-[#07080F] font-semibold shadow-[0_0_14px_rgba(0,240,255,0.28)]'
                          : 'text-[#94A3B8] hover:bg-[#14192B] hover:text-[#F4F7FF]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Archive Source, Language & Sort Controls */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center gap-2 text-xs text-[#94A3B8]">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#00F0FF]" aria-hidden="true" />
                    <span>Filter:</span>
                  </div>

                  <div className="relative">
                    <select
                      aria-label="Filter by archive source"
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value as BookSourceId | 'all')}
                      className="appearance-none border border-[#2A3454] bg-[#0E111D] pl-3 pr-8 py-1.5 text-xs font-medium text-[#F4F7FF] rounded-sm focus:border-[#00F0FF] focus:outline-none"
                    >
                      {SOURCE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#00F0FF]"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="relative">
                    <select
                      aria-label="Filter by language"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="appearance-none border border-[#2A3454] bg-[#0E111D] pl-3 pr-8 py-1.5 text-xs font-medium text-[#F4F7FF] rounded-sm focus:border-[#00F0FF] focus:outline-none"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#00F0FF]"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="relative">
                    <select
                      aria-label="Sort results"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as 'popular' | 'title')}
                      className="appearance-none border border-[#2A3454] bg-[#0E111D] pl-3 pr-8 py-1.5 text-xs font-medium text-[#F4F7FF] rounded-sm focus:border-[#00F0FF] focus:outline-none"
                    >
                      <option value="popular">Most Popular</option>
                      <option value="title">Title A–Z</option>
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#00F0FF]"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {(appliedQuery ||
                  category !== 'all' ||
                  sourceFilter !== 'all' ||
                  language !== 'all') && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="text-xs font-medium text-[#FF2E93] hover:underline whitespace-nowrap"
                  >
                    Reset all filters
                  </button>
                )}
              </div>

              {/* Book Grid */}
              {loading ? (
                <div className="mt-8 grid grid-cols-4 gap-x-2.5 gap-y-5 sm:gap-x-5 sm:gap-y-8 lg:gap-x-6 lg:gap-y-10">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div key={idx} className="space-y-3">
                      <div className="aspect-[3/4] w-full animate-pulse rounded-sm bg-[#121728]" />
                      <div className="h-3 w-1/2 animate-pulse rounded-sm bg-[#121728]" />
                      <div className="h-5 w-4/5 animate-pulse rounded-sm bg-[#121728]" />
                      <div className="h-3.5 w-2/5 animate-pulse rounded-sm bg-[#121728]" />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="mt-10 border border-[#222A42] bg-[#0E111D] p-10 text-center rounded-sm">
                  <h3 className="font-serif text-2xl font-semibold">Archive connection paused</h3>
                  <p className="mt-2 text-sm text-[#94A3B8]">{error}</p>
                  <button
                    type="button"
                    onClick={() => fetchBooks(1, false)}
                    className="mt-5 bg-[#00F0FF] px-5 py-2 text-sm font-semibold text-[#07080F] rounded-sm"
                  >
                    Retry Query
                  </button>
                </div>
              ) : books.length === 0 ? (
                <div className="mt-10 border border-[#222A42] bg-[#0E111D] p-12 text-center rounded-sm">
                  <h3 className="font-serif text-2xl font-semibold">No matching volumes found</h3>
                  <p className="mt-2 text-sm text-[#94A3B8]">
                    Try broadening your search terms or switching back to All Joined Archives.
                  </p>
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="mt-5 bg-[#00F0FF] px-5 py-2 text-sm font-semibold text-[#07080F] rounded-sm"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-8 grid grid-cols-4 gap-x-2.5 gap-y-5 sm:gap-x-5 sm:gap-y-8 lg:gap-x-6 lg:gap-y-10">
                    {books.map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        isSaved={isSaved(book.id)}
                        progress={progressMap[book.id]}
                        onSelect={setSelectedBook}
                        onReadNow={setReadingBook}
                        onToggleSave={toggleSaveBook}
                      />
                    ))}
                  </div>

                  {hasMore && (
                    <div className="mt-12 flex justify-center">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="border border-[#00F0FF]/55 bg-[#0E111D] px-8 py-3 text-sm font-semibold text-[#00F0FF] rounded-sm hover:bg-[#00F0FF]/12 transition-colors disabled:opacity-50 shadow-[0_0_20px_rgba(0,240,255,0.12)]"
                      >
                        {loadingMore ? 'Loading more volumes...' : 'Load More Books'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Curated Collections Editorial Section */}
            <section id="collections" className="border-t border-[#1E253B] bg-[#0B0E18]">
              <div className="mx-auto max-w-7xl px-6 py-14">
                <div className="max-w-xl">
                  <p className="text-xs uppercase tracking-widest text-[#FF2E93]">
                    Curated Reading Rooms
                  </p>
                  <h2 className="mt-2 font-serif text-3xl font-semibold text-[#F4F7FF]">
                    Start with essential shelves
                  </h2>
                </div>

                <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => openCollection('classics')}
                    className="group text-left border border-[#222A42] bg-[#0E111D] rounded-sm overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[#00F0FF]/55"
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#111524]">
                      <img
                        src="/src/assets/images/collection_world_classics_1796732836631.jpg"
                        alt="Clothbound classic novels arranged on travertine stone"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] brightness-90"
                      />
                    </div>
                    <div className="p-6">
                      <p className="text-xs text-[#00F0FF]">World Literature · PDF &amp; Web</p>
                      <h3 className="mt-1.5 font-serif text-2xl font-semibold text-[#F4F7FF] group-hover:text-[#00F0FF] transition-colors">
                        19th-Century &amp; World Classics
                      </h3>
                      <p className="mt-2 text-sm text-[#94A3B8]">
                        Austen, Dickens, Tolstoy, Brontë, and Dumas—complete unabridged editions
                        ready to read online or download as PDF.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCollection('scifi')}
                    className="group text-left border border-[#222A42] bg-[#0E111D] rounded-sm overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[#FF2E93]/55"
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-[#111524]">
                      <img
                        src="/src/assets/images/collection_speculative_tales_1796732837590.jpg"
                        alt="Open vintage hardcover book beside a brass reading lamp on an oak desk"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] brightness-90"
                      />
                    </div>
                    <div className="p-6">
                      <p className="text-xs text-[#FF2E93]">Speculative &amp; Mystery · Full Text</p>
                      <h3 className="mt-1.5 font-serif text-2xl font-semibold text-[#F4F7FF] group-hover:text-[#FF2E93] transition-colors">
                        Early Sci-Fi, Gothic &amp; Detective Tales
                      </h3>
                      <p className="mt-2 text-sm text-[#94A3B8]">
                        Explore Mary Shelley, Jules Verne, H. G. Wells, Edgar Allan Poe, and Arthur
                        Conan Doyle across text, PDF, and audio archives.
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </section>

            {/* Bottom Literary Story & Archive Stats */}
            <section className="border-t border-[#1E253B] bg-[#07080F]">
              <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-12 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#FF2E93]">
                    Open Literary Commons · Free Online &amp; PDF
                  </p>
                  <h2 className="mt-2 font-serif text-3xl font-semibold text-[#F4F7FF] sm:text-4xl">
                    Read the world’s open library, free online.
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#94A3B8]">
                    Search, read, and download PDFs to your phone across millions of novels, classic
                    literature, poetry, and audiobooks from Project Gutenberg, Internet Archive,
                    Open Library, LibriVox, and PoetryDB.
                  </p>
                </div>

                <div className="lg:col-span-5">
                  <figure>
                    <div className="relative min-h-[220px] overflow-hidden rounded-sm border border-[#2A3454] bg-[#0E111D] shadow-[0_0_32px_rgba(0,240,255,0.08)]">
                      <img
                        src="/src/assets/images/hero_archival_library_1796732836446.jpg"
                        alt="Sunlit archival library reading room with oak tables and classic bound books"
                        className="h-56 w-full object-cover brightness-90 contrast-105"
                      />
                    </div>
                    <figcaption className="mt-2 font-serif text-xs italic text-[#94A3B8]">
                      Fig. 1 — Unified open-access reading room across five public literary archives.
                    </figcaption>
                  </figure>
                </div>
              </div>

              {/* Full-Width 4-Column Archive Stats Strip */}
              <div className="border-t border-[#1E253B] bg-[#0B0E18]">
                <div className="mx-auto grid max-w-7xl grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#1E253B] sm:grid-cols-4">
                  <div className="px-6 py-4">
                    <p className="font-serif text-2xl font-semibold text-[#00F0FF] tabular-nums">
                      79,800+
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">Project Gutenberg Ebooks</p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="font-serif text-2xl font-semibold text-[#FF2E93] tabular-nums">
                      4.9M+
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">Internet Archive Texts</p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="font-serif text-2xl font-semibold text-[#39FF14] tabular-nums">
                      668,000+
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">Open Library Works</p>
                  </div>
                  <div className="px-6 py-4">
                    <p className="font-serif text-2xl font-semibold text-[#C084FC] tabular-nums">
                      15,000+
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8]">LibriVox Audiobooks &amp; Verse</p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Connected Archives Footer */}
      <footer id="archives" className="border-t border-[#1E253B] bg-[#07080F]">
        <div className="mx-auto max-w-7xl px-6 py-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <p className="font-serif text-2xl font-semibold text-[#00F0FF]">Vellum</p>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#94A3B8]">
                A clean open-access reading room aggregating public-domain books, historical
                scans, poetry, PDF exports, and community audiobooks into a single library.
              </p>
            </div>
            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs text-[#94A3B8]">
              <div>
                <p className="font-semibold text-[#F4F7FF] uppercase tracking-wider mb-2">
                  Joined Book APIs
                </p>
                <ul className="space-y-1.5">
                  <li>Project Gutenberg ({sourceCounts.gutenberg.toLocaleString()}+)</li>
                  <li>Internet Archive ({sourceCounts.archive.toLocaleString()}+)</li>
                  <li>Open Library ({sourceCounts.openlibrary.toLocaleString()}+)</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-[#F4F7FF] uppercase tracking-wider mb-2">
                  Audio &amp; Downloads
                </p>
                <ul className="space-y-1.5">
                  <li>LibriVox ({sourceCounts.librivox.toLocaleString()}+)</li>
                  <li>PoetryDB Classic Verse</li>
                  <li>Mobile PDF &amp; EPUB</li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-[#F4F7FF] uppercase tracking-wider mb-2">
                  Navigation
                </p>
                <ul className="space-y-1.5">
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('catalog');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="hover:text-[#00F0FF]"
                    >
                      Search Catalog
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveView('shelf')}
                      className="hover:text-[#FF2E93]"
                    >
                      Saved Shelf ({savedBooks.length})
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <BookDetailModal
        book={selectedBook}
        isSaved={selectedBook ? isSaved(selectedBook.id) : false}
        onClose={() => setSelectedBook(null)}
        onReadNow={(book) => {
          setSelectedBook(null);
          setReadingBook(book);
        }}
        onToggleSave={toggleSaveBook}
      />

      {/* Mobile Floating Dock (matching screenshot bottom bar) */}
      <nav
        aria-label="Quick section dock"
        className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 rounded-full border border-[#2D224C] bg-[#140F26]/90 px-2.5 py-2 backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.65)]"
      >
        <button
          type="button"
          aria-label="Movies Home"
          onClick={() => {
            setActiveView('cinema');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-colors ${
            activeView === 'cinema'
              ? 'bg-[#B86BFF] text-[#080612] shadow-[0_0_16px_rgba(184,107,255,0.5)]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Home className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="Browse Movies and Series"
          onClick={() => {
            setActiveView('cinema');
            setTimeout(() => {
              document.getElementById('cinema-browse')?.scrollIntoView({ behavior: 'smooth' });
            }, 60);
          }}
          className="flex h-10 w-12 items-center justify-center rounded-full text-[#94A3B8] hover:text-[#00F0FF] transition-colors"
        >
          <Clapperboard className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="eBooks"
          onClick={() => {
            setActiveView('catalog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-colors ${
            activeView === 'catalog'
              ? 'bg-[#00F0FF] text-[#080612] shadow-[0_0_16px_rgba(0,240,255,0.45)]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <BookOpen className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="Audiobooks"
          onClick={() => openCollection('audiobooks')}
          className="flex h-10 w-12 items-center justify-center rounded-full text-[#94A3B8] hover:text-[#C084FC] transition-colors"
        >
          <Headphones className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="My Saved Shelf"
          onClick={() => {
            setActiveView('shelf');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-colors ${
            activeView === 'shelf'
              ? 'bg-[#FF2E93] text-white shadow-[0_0_16px_rgba(255,46,147,0.45)]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Bookmark className="h-5 w-5" />
        </button>

        <button
          type="button"
          aria-label="Video Downloader"
          onClick={() => {
            setActiveView('videos');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-colors ${
            activeView === 'videos'
              ? 'bg-[#39FF14] text-[#080612] shadow-[0_0_16px_rgba(57,255,20,0.45)]'
              : 'text-[#94A3B8] hover:text-white'
          }`}
        >
          <Download className="h-5 w-5" />
        </button>
      </nav>
    </div>
  );
}
