import type { UnifiedBook } from '../types/books.ts';

export function buildPdfUrl(book: UnifiedBook): string {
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
  return `/api/book-pdf?${params.toString()}`;
}

export async function downloadBookAsPdf(book: UnifiedBook): Promise<void> {
  const url = buildPdfUrl(book);
  const res = await fetch(url);
  if (!res.ok) {
    let message = 'Unable to export PDF for this book.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // Ignore JSON parse failure
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const safeName =
    (book.title
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'vellum_book') + '.pdf';

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}
