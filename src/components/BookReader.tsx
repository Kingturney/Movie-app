import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Headphones,
  List,
  Loader2,
  Minus,
  Plus,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReaderSettings, ReaderTheme } from '../hooks/useLibraryStorage.ts';
import type { BookContentResponse, ReadingProgress, UnifiedBook } from '../types/books.ts';
import { downloadBookAsPdf } from '../utils/pdfDownload.ts';

interface BookReaderProps {
  book: UnifiedBook;
  initialProgress?: ReadingProgress;
  settings: ReaderSettings;
  onUpdateSettings: (next: ReaderSettings) => void;
  onUpdateProgress: (book: UnifiedBook, chapterIndex: number, scrollPercent: number) => void;
  onClose: () => void;
}

const THEME_CLASSES: Record<
  ReaderTheme,
  {
    page: string;
    bar: string;
    text: string;
    muted: string;
    border: string;
    panel: string;
    accentBtn: string;
    progressBar: string;
  }
> = {
  neon: {
    page: 'bg-[#07080F]',
    bar: 'bg-[#07080F]/95',
    text: 'text-[#F1F5F9]',
    muted: 'text-[#94A3B8]',
    border: 'border-[#222A42]',
    panel: 'bg-[#101423]',
    accentBtn: 'bg-[#00F0FF] text-[#07080F] font-semibold hover:bg-[#66F7FF]',
    progressBar: 'bg-[#00F0FF] shadow-[0_0_8px_#00F0FF]',
  },
  night: {
    page: 'bg-[#141416]',
    bar: 'bg-[#141416]/95',
    text: 'text-[#E7E5E4]',
    muted: 'text-[#A8A29E]',
    border: 'border-[#2C2C30]',
    panel: 'bg-[#202024]',
    accentBtn: 'bg-[#E7E5E4] text-[#141416] font-semibold hover:bg-white',
    progressBar: 'bg-[#A855F7]',
  },
  paper: {
    page: 'bg-[#FAF8F4]',
    bar: 'bg-[#FAF8F4]/95',
    text: 'text-[#1C1917]',
    muted: 'text-[#6B655E]',
    border: 'border-[#E5E0D8]',
    panel: 'bg-[#F2EFE9]',
    accentBtn: 'bg-[#1E3A5F] text-white font-medium hover:bg-[#162D4A]',
    progressBar: 'bg-[#1E3A5F]',
  },
  sepia: {
    page: 'bg-[#F4ECD8]',
    bar: 'bg-[#F4ECD8]/95',
    text: 'text-[#2D2418]',
    muted: 'text-[#73624C]',
    border: 'border-[#DFD3B8]',
    panel: 'bg-[#EAE0C8]',
    accentBtn: 'bg-[#78350F] text-white font-medium hover:bg-[#5C280B]',
    progressBar: 'bg-[#9A3412]',
  },
};

export function BookReader({
  book,
  initialProgress,
  settings,
  onUpdateSettings,
  onUpdateProgress,
  onClose,
}: BookReaderProps) {
  const [content, setContent] = useState<BookContentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chapterIndex, setChapterIndex] = useState(initialProgress?.chapterIndex || 0);
  const [showToc, setShowToc] = useState(false);
  const [showTypography, setShowTypography] = useState(false);
  const [activeAudioIndex, setActiveAudioIndex] = useState(0);
  const [showEmbedViewer, setShowEmbedViewer] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const articleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      id: book.id,
      source: book.source,
      title: book.title,
      author: book.authors.map((a) => a.name).join(', ') || 'Unknown Author',
    });
    if (book.readMeta.textUrl) params.set('textUrl', book.readMeta.textUrl);
    if (book.readMeta.gutenbergId) params.set('gutenbergId', String(book.readMeta.gutenbergId));
    if (book.readMeta.archiveId) params.set('archiveId', book.readMeta.archiveId);
    if (book.readMeta.librivoxId) params.set('librivoxId', book.readMeta.librivoxId);
    if (book.readMeta.poet) params.set('poet', book.readMeta.poet);
    if (book.readMeta.poemTitle) params.set('poemTitle', book.readMeta.poemTitle);
    if (book.readMeta.epubUrl) params.set('epubUrl', book.readMeta.epubUrl);
    if (book.readMeta.htmlUrl) params.set('htmlUrl', book.readMeta.htmlUrl);
    if (book.readMeta.webUrl) params.set('webUrl', book.readMeta.webUrl);

    fetch(`/api/book-content?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load manuscript');
        return (await res.json()) as BookContentResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setContent(data);
        const safeIndex =
          initialProgress && initialProgress.chapterIndex < data.chapters.length
            ? initialProgress.chapterIndex
            : 0;
        setChapterIndex(safeIndex);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load this edition.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [book]);

  const totalChapters = content?.chapters.length || 0;
  const currentChapter = content?.chapters[chapterIndex];
  const progressPercent = useMemo(() => {
    if (totalChapters <= 1) return 100;
    return Math.round(((chapterIndex + 1) / totalChapters) * 100);
  }, [chapterIndex, totalChapters]);

  useEffect(() => {
    if (!content) return;
    onUpdateProgress(book, chapterIndex, progressPercent);
  }, [book, chapterIndex, content, onUpdateProgress, progressPercent]);

  const goToChapter = (nextIndex: number) => {
    if (!content) return;
    const bounded = Math.max(0, Math.min(content.chapters.length - 1, nextIndex));
    setChapterIndex(bounded);
    setShowToc(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadBookAsPdf(book);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF unavailable for this edition.');
      setTimeout(() => setPdfError(null), 5000);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const theme = THEME_CLASSES[settings.theme] || THEME_CLASSES.neon;
  const fontClass = settings.fontMode === 'serif' ? 'font-serif' : 'font-sans';

  return (
    <div className={`min-h-screen transition-colors duration-200 ${theme.page} ${theme.text}`}>
      {/* Sticky Top Reader Bar */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-sm ${theme.bar} ${theme.border}`}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 hover:opacity-80 ${theme.panel}`}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Library</span>
            </button>
            <div className="min-w-0">
              <p className="font-serif text-base sm:text-lg font-semibold truncate">{book.title}</p>
              {currentChapter && (
                <p className={`text-xs truncate ${theme.muted}`}>{currentChapter.title}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {book.hasFullText && (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                aria-label="Download book as PDF"
                className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  settings.theme === 'neon' || settings.theme === 'night'
                    ? 'border-[#39FF14]/50 text-[#39FF14] hover:bg-[#39FF14]/15'
                    : `${theme.border} hover:opacity-80`
                }`}
              >
                {downloadingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{downloadingPdf ? 'PDF...' : 'PDF'}</span>
              </button>
            )}

            {totalChapters > 1 && (
              <button
                type="button"
                onClick={() => {
                  setShowToc((v) => !v);
                  setShowTypography(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${theme.border} ${
                  showToc ? theme.panel : ''
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Chapters</span>
                <span className="tabular-nums opacity-75">
                  {chapterIndex + 1}/{totalChapters}
                </span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowTypography((v) => !v);
                  setShowToc(false);
                }}
                aria-label="Typography and theme settings"
                className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${theme.border} ${
                  showTypography ? theme.panel : ''
                }`}
              >
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Display</span>
              </button>

              {showTypography && (
                <div
                  className={`absolute right-0 mt-2 w-64 rounded-sm border p-4 shadow-xl z-50 ${theme.page} ${theme.border}`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-current/10">
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      Reading Display
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTypography(false)}
                      aria-label="Close display settings"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 space-y-4">
                    <div>
                      <p className={`text-xs mb-2 ${theme.muted}`}>Surface</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['neon', 'night', 'paper', 'sepia'] as ReaderTheme[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onUpdateSettings({ ...settings, theme: t })}
                            className={`rounded-sm border py-1.5 text-xs font-medium capitalize transition-colors ${
                              settings.theme === t
                                ? theme.accentBtn + ' border-transparent'
                                : `${theme.border} hover:opacity-80`
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className={`text-xs mb-2 ${theme.muted}`}>Typeface</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, fontMode: 'serif' })}
                          className={`rounded-sm border py-1.5 font-serif text-sm transition-colors ${
                            settings.fontMode === 'serif'
                              ? theme.accentBtn + ' border-transparent'
                              : theme.border
                          }`}
                        >
                          Editorial Serif
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, fontMode: 'sans' })}
                          className={`rounded-sm border py-1.5 font-sans text-xs font-medium transition-colors ${
                            settings.fontMode === 'sans'
                              ? theme.accentBtn + ' border-transparent'
                              : theme.border
                          }`}
                        >
                          Clean Sans
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-xs ${theme.muted}`}>Text Size</span>
                        <span className="text-xs font-medium tabular-nums">
                          {settings.fontSize}px
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              fontSize: Math.max(15, settings.fontSize - 1),
                            })
                          }
                          aria-label="Decrease font size"
                          className={`flex-1 inline-flex items-center justify-center rounded-sm border py-1.5 ${theme.border}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              fontSize: Math.min(26, settings.fontSize + 1),
                            })
                          }
                          aria-label="Increase font size"
                          className={`flex-1 inline-flex items-center justify-center rounded-sm border py-1.5 ${theme.border}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Thin Progress Line */}
        {!loading && totalChapters > 0 && (
          <div className="h-[2px] w-full bg-current/10">
            <div
              className={`h-full transition-all duration-300 ${theme.progressBar}`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Table of Contents Slide-Over */}
      {showToc && content && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setShowToc(false)}
            aria-hidden="true"
          />
          <aside
            className={`relative z-10 h-full w-80 max-w-[85vw] overflow-y-auto border-r p-6 shadow-xl ${theme.page} ${theme.border}`}
          >
            <div className="flex items-center justify-between pb-4 border-b border-current/10">
              <h2 className="font-serif text-xl font-semibold">Table of Contents</h2>
              <button
                type="button"
                onClick={() => setShowToc(false)}
                aria-label="Close chapters"
                className="p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1">
              {content.chapters.map((ch) => (
                <button
                  key={ch.index}
                  type="button"
                  onClick={() => goToChapter(ch.index)}
                  className={`w-full text-left px-3 py-2 rounded-sm text-sm transition-colors ${
                    ch.index === chapterIndex
                      ? theme.accentBtn
                      : `hover:bg-current/5 ${theme.text}`
                  }`}
                >
                  <span className="tabular-nums opacity-60 mr-2 text-xs">
                    {String(ch.index + 1).padStart(2, '0')}
                  </span>
                  <span>{ch.title}</span>
                </button>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Reader Body */}
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14" ref={articleRef}>
        {pdfError && (
          <div className="mx-auto mb-6 max-w-2xl border border-[#FF2E93]/40 bg-[#FF2E93]/10 px-4 py-2.5 text-xs text-[#FF85C0] rounded-sm">
            {pdfError}
          </div>
        )}

        {loading ? (
          <div className="mx-auto max-w-2xl space-y-6 py-12">
            <div className="h-8 w-2/3 animate-pulse rounded-sm bg-current/10" />
            <div className="h-4 w-1/3 animate-pulse rounded-sm bg-current/10" />
            <div className="space-y-3 pt-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-4 w-full animate-pulse rounded-sm bg-current/10" />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className={`mx-auto max-w-xl border p-8 rounded-sm text-center ${theme.border}`}>
            <h2 className="font-serif text-2xl font-semibold">Unable to retrieve full text</h2>
            <p className={`mt-2 text-sm ${theme.muted}`}>{error}</p>
            {book.readMeta.webUrl && (
              <a
                href={book.readMeta.webUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-sm ${theme.accentBtn}`}
              >
                <ExternalLink className="h-4 w-4" />
                <span>Open on {book.sourceLabel}</span>
              </a>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-2xl">
            {/* Audiobook Player Strip if LibriVox tracks exist */}
            {content && content.audioTracks.length > 0 && (
              <section
                className={`mb-10 border p-5 rounded-sm ${theme.panel} ${theme.border}`}
                aria-label="Audiobook player"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <Headphones className="h-4 w-4 text-[#FF2E93]" aria-hidden="true" />
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      LibriVox Audiobook · {content.audioTracks.length} Recordings
                    </span>
                  </div>
                  <span className={`text-xs tabular-nums ${theme.muted}`}>
                    Track {activeAudioIndex + 1} of {content.audioTracks.length}
                  </span>
                </div>

                <p className="font-serif text-lg font-semibold mb-3">
                  {content.audioTracks[activeAudioIndex]?.title}
                </p>

                <audio
                  key={content.audioTracks[activeAudioIndex]?.listenUrl}
                  controls
                  className="w-full"
                  src={content.audioTracks[activeAudioIndex]?.listenUrl}
                />

                {content.audioTracks.length > 1 && (
                  <div className="mt-4 max-h-44 overflow-y-auto border-t border-current/10 pt-3 space-y-1">
                    {content.audioTracks.map((track) => (
                      <button
                        key={track.index}
                        type="button"
                        onClick={() => setActiveAudioIndex(track.index)}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 text-left text-xs rounded-sm transition-colors ${
                          track.index === activeAudioIndex
                            ? theme.accentBtn
                            : 'hover:bg-current/5'
                        }`}
                      >
                        <span className="truncate">
                          {track.index + 1}. {track.title}
                        </span>
                        <span className="tabular-nums opacity-75 shrink-0">{track.duration}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Full Text Chapters */}
            {currentChapter ? (
              <article>
                <header className={`pb-6 mb-8 border-b ${theme.border}`}>
                  <p className={`text-xs uppercase tracking-widest ${theme.muted}`}>
                    {content.sourceLabel} · {book.authors.map((a) => a.name).join(', ')}
                  </p>
                  <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold leading-tight">
                    {currentChapter.title}
                  </h1>
                  {content.totalWords > 0 && (
                    <p className={`mt-2 text-xs tabular-nums ${theme.muted}`}>
                      Chapter {chapterIndex + 1} of {totalChapters} ·{' '}
                      {content.totalWords.toLocaleString()} words indexed
                    </p>
                  )}
                </header>

                {currentChapter.isVerse ? (
                  <div
                    className={`${fontClass} space-y-1.5 leading-[1.9]`}
                    style={{ fontSize: `${settings.fontSize}px` }}
                  >
                    {currentChapter.paragraphs.map((line, i) =>
                      line.trim() === '' ? (
                        <div key={i} className="h-4" />
                      ) : (
                        <p key={i}>{line}</p>
                      )
                    )}
                  </div>
                ) : (
                  <div
                    className={`${fontClass} space-y-6 leading-[1.82]`}
                    style={{ fontSize: `${settings.fontSize}px` }}
                  >
                    {currentChapter.paragraphs.map((paragraph, i) => (
                      <p
                        key={i}
                        className={
                          i === 0 && paragraph.length > 80
                            ? 'first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:font-serif first-letter:text-5xl first-letter:font-semibold first-letter:leading-none'
                            : ''
                        }
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                )}

                {/* Chapter Pagination */}
                <footer
                  className={`mt-14 flex flex-wrap items-center justify-between gap-4 border-t pt-8 ${theme.border}`}
                >
                  <button
                    type="button"
                    disabled={chapterIndex === 0}
                    onClick={() => goToChapter(chapterIndex - 1)}
                    className={`inline-flex items-center gap-2 border px-4 py-2.5 text-sm font-medium rounded-sm transition-colors disabled:opacity-35 ${theme.border}`}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Previous Chapter</span>
                  </button>

                  <span className={`text-xs tabular-nums ${theme.muted}`}>
                    {chapterIndex + 1} / {totalChapters}
                  </span>

                  <button
                    type="button"
                    disabled={chapterIndex >= totalChapters - 1}
                    onClick={() => goToChapter(chapterIndex + 1)}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-sm transition-colors disabled:opacity-35 ${theme.accentBtn}`}
                  >
                    <span>Next Chapter</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </footer>
              </article>
            ) : content?.embedUrl ? (
              <div className="space-y-4">
                <div className={`border p-6 rounded-sm ${theme.panel} ${theme.border}`}>
                  <h2 className="font-serif text-2xl font-semibold">{book.title}</h2>
                  <p className={`mt-2 text-sm ${theme.muted}`}>
                    This scanned archival edition is preserved on the Internet Archive. You can
                    read the digitized pages directly below or open the original volume.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setShowEmbedViewer(true)}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-sm rounded-sm ${theme.accentBtn}`}
                    >
                      Load Digitized Page Viewer
                    </button>
                    {content.downloadUrls.web && (
                      <a
                        href={content.downloadUrls.web}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-2 border px-4 py-2 text-sm font-medium rounded-sm ${theme.border}`}
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Open Archive Page</span>
                      </a>
                    )}
                  </div>
                </div>
                {showEmbedViewer && (
                  <iframe
                    src={content.embedUrl}
                    title={book.title}
                    className="h-[75vh] w-full border border-[#222A42] rounded-sm bg-white"
                    allowFullScreen
                  />
                )}
              </div>
            ) : (
              <div className={`border p-8 rounded-sm text-center ${theme.border}`}>
                <h2 className="font-serif text-2xl font-semibold">
                  {content?.audioTracks.length
                    ? 'Audio Edition Ready Above'
                    : 'External Archive Edition'}
                </h2>
                <p className={`mt-2 text-sm ${theme.muted}`}>
                  {content?.audioTracks.length
                    ? 'Use the LibriVox player above to listen to every chapter free online.'
                    : 'Plain-text transcription was not provided for this edition, but you can read or download it directly from the source archive.'}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  {content?.downloadUrls.epub && (
                    <a
                      href={content.downloadUrls.epub}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm rounded-sm ${theme.accentBtn}`}
                    >
                      <Download className="h-4 w-4" />
                      <span>Download EPUB</span>
                    </a>
                  )}
                  {content?.downloadUrls.web && (
                    <a
                      href={content.downloadUrls.web}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-2 border px-4 py-2.5 text-sm font-medium rounded-sm ${theme.border}`}
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Open Source Page</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
