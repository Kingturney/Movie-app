import { Bookmark, BookOpen, Download, ExternalLink, Headphones, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { UnifiedBook } from '../types/books.ts';
import { downloadBookAsPdf } from '../utils/pdfDownload.ts';
import { BookCover } from './BookCover.tsx';

interface BookDetailModalProps {
  book: UnifiedBook | null;
  isSaved: boolean;
  onClose: () => void;
  onReadNow: (book: UnifiedBook) => void;
  onToggleSave: (book: UnifiedBook) => void;
}

export function BookDetailModal({
  book,
  isSaved,
  onClose,
  onReadNow,
  onToggleSave,
}: BookDetailModalProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setPdfError(null);
    setDownloadingPdf(false);
  }, [book?.id]);

  useEffect(() => {
    if (!book) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [book, onClose]);

  if (!book) return null;

  const authorLine =
    book.authors.map((a) => (a.lifespan ? `${a.name} (${a.lifespan})` : a.name)).join(', ') ||
    'Unknown Author';

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadBookAsPdf(book);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate PDF for this book.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-detail-title"
    >
      <div
        className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-[#0E111D] border border-[#2A3454] rounded-sm shadow-[0_0_45px_rgba(0,240,255,0.12)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#1E253B] bg-[#0E111D]/95 px-6 py-4 backdrop-blur-sm">
          <span className="text-xs font-medium tracking-wider uppercase text-[#00F0FF]">
            {book.mergedSources.join(' · ')}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close book details"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-[#94A3B8] hover:bg-[#192036] hover:text-[#F4F7FF] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 sm:grid-cols-12 sm:p-8">
          <div className="sm:col-span-4">
            <BookCover
              id={book.id}
              title={book.title}
              author={book.authors[0]?.name || 'Unknown'}
              coverUrl={book.coverUrl}
              sourceLabel={book.sourceLabel}
              className="border border-[#2A3454]"
            />
          </div>

          <div className="sm:col-span-8 flex flex-col justify-between">
            <div>
              <h2
                id="book-detail-title"
                className="font-serif text-3xl sm:text-4xl font-semibold leading-tight text-[#F4F7FF]"
              >
                {book.title}
              </h2>
              <p className="mt-2 text-base text-[#CBD5E1]">{authorLine}</p>

              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-[#1E253B] py-4 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wider text-[#64748B]">Archive</dt>
                  <dd className="mt-0.5 font-medium text-[#F4F7FF]">{book.sourceLabel}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wider text-[#64748B]">Language</dt>
                  <dd className="mt-0.5 font-medium text-[#F4F7FF] uppercase">{book.language}</dd>
                </div>
                {book.publishYear && (
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-[#64748B]">Published</dt>
                    <dd className="mt-0.5 font-medium text-[#F4F7FF] tabular-nums">
                      {book.publishYear}
                    </dd>
                  </div>
                )}
                {book.downloads !== null && (
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-[#64748B]">Downloads</dt>
                    <dd className="mt-0.5 font-medium text-[#F4F7FF] tabular-nums">
                      {book.downloads.toLocaleString()}
                    </dd>
                  </div>
                )}
                {book.totalTime && (
                  <div>
                    <dt className="text-xs uppercase tracking-wider text-[#64748B]">Audio Length</dt>
                    <dd className="mt-0.5 font-medium text-[#F4F7FF] tabular-nums">
                      {book.totalTime}
                    </dd>
                  </div>
                )}
              </dl>

              {book.subjects.length > 0 && (
                <div className="mt-4 text-xs text-[#94A3B8]">
                  <span className="font-medium text-[#E2E8F0]">Subjects: </span>
                  {book.subjects.join(' · ')}
                </div>
              )}

              <p className="mt-4 text-sm leading-relaxed text-[#CBD5E1]">
                {book.summary ||
                  'Open-access literary work available to read online, download as a mobile-friendly PDF, or explore at the public archive.'}
              </p>

              {pdfError && (
                <p className="mt-4 border border-[#FF2E93]/40 bg-[#FF2E93]/10 px-3 py-2 text-xs text-[#FF85C0] rounded-sm">
                  {pdfError}
                </p>
              )}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onReadNow(book)}
                className="inline-flex items-center gap-2 bg-[#00F0FF] px-5 py-2.5 text-sm font-semibold text-[#07080F] rounded-sm hover:bg-[#66F7FF] transition-colors shadow-[0_0_20px_rgba(0,240,255,0.28)] whitespace-nowrap shrink-0"
              >
                {book.hasAudio && !book.hasFullText ? (
                  <>
                    <Headphones className="h-4 w-4" aria-hidden="true" />
                    <span>Open Audio Player</span>
                  </>
                ) : (
                  <>
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                    <span>Read Online Now</span>
                  </>
                )}
              </button>

              {book.hasFullText && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="inline-flex items-center gap-2 border border-[#39FF14]/60 bg-[#39FF14]/12 px-4 py-2.5 text-sm font-semibold text-[#39FF14] rounded-sm hover:bg-[#39FF14]/22 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {downloadingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleSave(book)}
                className={`inline-flex items-center gap-2 border px-4 py-2.5 text-sm font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  isSaved
                    ? 'border-[#FF2E93]/60 bg-[#FF2E93]/15 text-[#FF2E93]'
                    : 'border-[#2A3454] bg-[#14192B] text-[#E2E8F0] hover:border-[#FF2E93]/50'
                }`}
              >
                <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>

              {book.readMeta.epubUrl && (
                <a
                  href={book.readMeta.epubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#2A3454] px-3.5 py-2.5 text-sm text-[#CBD5E1] rounded-sm hover:border-[#00F0FF]/50 hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>EPUB</span>
                </a>
              )}

              {book.readMeta.webUrl && (
                <a
                  href={book.readMeta.webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm text-[#94A3B8] hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Source</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
