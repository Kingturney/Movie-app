import { Bookmark, BookOpen, Download, Headphones, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { ReadingProgress, UnifiedBook } from '../types/books.ts';
import { downloadBookAsPdf } from '../utils/pdfDownload.ts';
import { BookCover } from './BookCover.tsx';

interface BookCardProps {
  book: UnifiedBook;
  isSaved: boolean;
  progress?: ReadingProgress;
  onSelect: (book: UnifiedBook) => void;
  onReadNow: (book: UnifiedBook) => void;
  onToggleSave: (book: UnifiedBook) => void;
}

export function BookCard({
  book,
  isSaved,
  progress,
  onSelect,
  onReadNow,
  onToggleSave,
}: BookCardProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const primaryAuthor = book.authors.map((a) => a.name).join(', ') || 'Unknown Author';

  const metaParts: string[] = [book.sourceLabel];
  if (book.publishYear) metaParts.push(book.publishYear);
  else if (book.hasAudio && book.totalTime) metaParts.push(book.totalTime);
  else if (book.language && book.language !== 'en') metaParts.push(book.language.toUpperCase());

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadBookAsPdf(book);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF unavailable');
      setTimeout(() => setPdfError(null), 4000);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <article className="group flex flex-col">
      <button
        type="button"
        onClick={() => onSelect(book)}
        className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00F0FF] focus-visible:ring-offset-4 focus-visible:ring-offset-[#07080F] rounded-sm"
      >
        <div className="relative">
          <BookCover
            id={book.id}
            title={book.title}
            author={primaryAuthor}
            coverUrl={book.coverUrl}
            sourceLabel={book.sourceLabel}
            className="border border-[#222A42] group-hover:border-[#00F0FF]/55 transition-colors"
          />
          {progress && (
            <div className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
              <div
                className="h-full bg-[#00F0FF] shadow-[0_0_8px_#00F0FF]"
                style={{ width: `${Math.max(8, Math.min(100, progress.scrollPercent || 15))}%` }}
              />
            </div>
          )}
        </div>

        <div className="mt-2 sm:mt-3.5 hidden sm:flex items-center gap-1.5 text-xs text-[#94A3B8] truncate">
          {metaParts.map((part, idx) => (
            <span key={part + idx} className="inline-flex items-center gap-1.5 truncate">
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span className="truncate">{part}</span>
            </span>
          ))}
        </div>

        <h3 className="mt-1.5 sm:mt-1 font-serif text-xs sm:text-base lg:text-xl font-semibold leading-tight sm:leading-snug tracking-[0.01em] text-[#F4F7FF] line-clamp-2 group-hover:text-[#00F0FF] transition-colors">
          {book.title}
        </h3>

        <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs lg:text-sm text-[#94A3B8] truncate">
          {primaryAuthor}
        </p>
      </button>

      {pdfError && <p className="mt-1 text-[10px] text-[#FF2E93] line-clamp-1">{pdfError}</p>}

      <div className="mt-2 sm:mt-3 flex items-center justify-between gap-1 pt-1.5 sm:pt-2.5 border-t border-[#1E253B]">
        <button
          type="button"
          onClick={() => onReadNow(book)}
          aria-label={book.hasAudio && !book.hasFullText ? `Listen to ${book.title}` : `Read ${book.title}`}
          className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#00F0FF] hover:text-[#7DF9FF] transition-colors py-1 pr-0.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00F0FF] rounded-sm"
        >
          {book.hasAudio && !book.hasFullText ? (
            <>
              <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Listen</span>
            </>
          ) : (
            <>
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{progress ? 'Continue' : 'Read'}</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {book.hasFullText && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              aria-label={`Download ${book.title} as PDF`}
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium py-1 px-1 sm:px-2 rounded-sm text-[#39FF14] hover:bg-[#39FF14]/12 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14]"
            >
              {downloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden md:inline">{downloadingPdf ? 'PDF...' : 'PDF'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleSave(book)}
            aria-label={isSaved ? `Remove ${book.title} from shelf` : `Save ${book.title} to shelf`}
            className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium py-1 px-1 sm:px-2 rounded-sm transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2E93] ${
              isSaved
                ? 'text-[#FF2E93] bg-[#FF2E93]/12'
                : 'text-[#94A3B8] hover:text-[#F4F7FF] hover:bg-[#171C2E]'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
            <span className="hidden md:inline">{isSaved ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
