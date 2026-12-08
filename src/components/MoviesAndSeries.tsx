import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Info,
  Loader2,
  Play,
  Search,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import type {
  CinemaStreamResponse,
  OpenVideoItem,
  VideosSearchResponse,
} from '../types/videos.ts';

const TYPE_OPTIONS: Array<{ id: 'all' | 'movies' | 'series'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'TV Series' },
];

const GENRE_OPTIONS = [
  { id: 'all', label: 'All Genres' },
  { id: 'action', label: 'Action & Western' },
  { id: 'scifi', label: 'Sci-Fi & Horror' },
  { id: 'noir', label: 'Mystery & Film Noir' },
  { id: 'comedy', label: 'Comedy' },
  { id: 'animation', label: 'Animation' },
  { id: 'documentary', label: 'Documentaries' },
];

const WATCH_PROGRESS_KEY = 'vellum_cinema_progress_v1';

function loadEpisodeProgress(id: string): number {
  try {
    const raw = localStorage.getItem(WATCH_PROGRESS_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return map[id] || 0;
  } catch {
    return 0;
  }
}

function saveEpisodeProgress(id: string, epIndex: number): void {
  try {
    const raw = localStorage.getItem(WATCH_PROGRESS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[id] = epIndex;
    localStorage.setItem(WATCH_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function formatSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(0)} MB`;
}

export function MoviesAndSeries() {
  const [mediaType, setMediaType] = useState<'all' | 'movies' | 'series'>('movies');
  const [genre, setGenre] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<OpenVideoItem[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Showcase Rows State (Hero, Top 10 Today, Popular Series, Popular Movies)
  const [heroSlides, setHeroSlides] = useState<OpenVideoItem[]>([]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [topTenItems, setTopTenItems] = useState<OpenVideoItem[]>([]);
  const [popularSeries, setPopularSeries] = useState<OpenVideoItem[]>([]);
  const [popularMovies, setPopularMovies] = useState<OpenVideoItem[]>([]);
  const [showcaseLoading, setShowcaseLoading] = useState(true);

  // More Info Modal State
  const [infoItem, setInfoItem] = useState<OpenVideoItem | null>(null);

  // Theater Watch State
  const [activeStream, setActiveStream] = useState<CinemaStreamResponse | null>(null);
  const [loadingStream, setLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [episodeIndex, setEpisodeIndex] = useState(0);

  // Load Hero, Top 10, Popular Series & Popular Movies showcase rows
  useEffect(() => {
    let cancelled = false;
    async function loadShowcase() {
      setShowcaseLoading(true);
      try {
        const [moviesRes, seriesRes] = await Promise.all([
          fetch('/api/cinema?type=movies&page=1'),
          fetch('/api/cinema?type=series&page=1'),
        ]);
        const moviesData = moviesRes.ok
          ? ((await moviesRes.json()) as VideosSearchResponse)
          : { videos: [] };
        const seriesData = seriesRes.ok
          ? ((await seriesRes.json()) as VideosSearchResponse)
          : { videos: [] };

        if (cancelled) return;
        const mList = moviesData.videos || [];
        const sList = seriesData.videos || [];

        setHeroSlides(mList.slice(0, 6));
        // Interleave top movies and series for Top 10 Today
        const mixedTopTen: OpenVideoItem[] = [];
        for (let i = 0; i < 6; i++) {
          if (mList[i]) mixedTopTen.push(mList[i]);
          if (sList[i]) mixedTopTen.push(sList[i]);
        }
        setTopTenItems(mixedTopTen.slice(0, 10));
        setPopularSeries(sList.slice(0, 12));
        setPopularMovies(mList.slice(0, 12));
      } catch {
        // Fallback silently; browse grid still handles errors
      } finally {
        if (!cancelled) setShowcaseLoading(false);
      }
    }
    loadShowcase();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-advance hero carousel every 7 seconds
  useEffect(() => {
    if (heroSlides.length <= 1 || activeStream || infoItem) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, activeStream, infoItem]);

  const fetchCatalog = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          type: mediaType,
          genre,
          page: String(targetPage),
        });
        if (appliedQuery) params.set('q', appliedQuery);

        const res = await fetch(`/api/cinema?${params.toString()}`);
        if (!res.ok) throw new Error('Unable to load movies & series archive.');
        const data = (await res.json()) as VideosSearchResponse;

        setItems((prev) => {
          if (!append) return data.videos;
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...data.videos.filter((i) => !seen.has(i.id))];
        });
        setTotalAvailable(data.totalAvailable);
        setHasMore(data.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load catalog.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [appliedQuery, genre, mediaType]
  );

  useEffect(() => {
    setPage(1);
    fetchCatalog(1, false);
  }, [fetchCatalog]);

  const openTheater = async (item: OpenVideoItem) => {
    setInfoItem(null);
    setLoadingStream(true);
    setStreamError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const res = await fetch(`/api/cinema-stream?id=${encodeURIComponent(item.id)}`);
      const data = (await res.json()) as CinemaStreamResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load video stream.');
      setActiveStream(data);
      const savedIdx = loadEpisodeProgress(item.id);
      const safeIdx = savedIdx < data.episodes.length ? savedIdx : 0;
      setEpisodeIndex(safeIdx);
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'Could not load video.');
    } finally {
      setLoadingStream(false);
    }
  };

  const selectEpisode = (idx: number) => {
    if (!activeStream) return;
    const bounded = Math.max(0, Math.min(activeStream.episodes.length - 1, idx));
    setEpisodeIndex(bounded);
    saveEpisodeProgress(activeStream.id, bounded);
  };

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
    document.getElementById('cinema-browse')?.scrollIntoView({ behavior: 'smooth' });
  };

  const jumpToBrowseType = (nextType: 'movies' | 'series') => {
    setMediaType(nextType);
    setGenre('all');
    document.getElementById('cinema-browse')?.scrollIntoView({ behavior: 'smooth' });
  };

  // Theater Watch View
  if (loadingStream || activeStream) {
    const currentEp = activeStream?.episodes[episodeIndex];
    const hasEpisodes = (activeStream?.episodes.length || 0) > 1;

    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
        <button
          type="button"
          onClick={() => {
            setActiveStream(null);
            setStreamError(null);
          }}
          className="inline-flex items-center gap-2 border border-[#2D224C] bg-[#130E24] px-3.5 py-2 text-xs font-semibold text-[#C084FC] rounded-full hover:border-[#00F0FF] hover:text-[#00F0FF] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Movies &amp; Series</span>
        </button>

        {loadingStream ? (
          <div className="mt-8 flex flex-col items-center justify-center border border-[#221A3A] bg-[#110D1F] py-24 rounded-xl">
            <Loader2 className="h-8 w-8 animate-spin text-[#B86BFF]" />
            <p className="mt-4 text-sm text-[#94A3B8]">Loading stream &amp; episodes...</p>
          </div>
        ) : activeStream ? (
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Video Player Column */}
            <div className={hasEpisodes ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <div className="overflow-hidden border border-[#2D224C] bg-black rounded-xl shadow-[0_0_36px_rgba(184,107,255,0.18)]">
                {currentEp ? (
                  <video
                    key={currentEp.streamUrl}
                    controls
                    autoPlay
                    playsInline
                    onEnded={() => {
                      if (episodeIndex < activeStream.episodes.length - 1) {
                        selectEpisode(episodeIndex + 1);
                      }
                    }}
                    className="aspect-video w-full bg-black"
                    src={currentEp.streamUrl}
                  />
                ) : (
                  <iframe
                    src={activeStream.embedUrl}
                    title={activeStream.title}
                    className="aspect-video w-full bg-black"
                    allowFullScreen
                  />
                )}
              </div>

              {/* Title + Controls Bar */}
              <div className="mt-5 flex flex-wrap items-start justify-between gap-4 border-b border-[#221A3A] pb-6">
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wider text-[#FF2E93]">
                    {activeStream.creator}
                    {activeStream.year ? ` · ${activeStream.year}` : ''}
                    {currentEp?.duration ? ` · ${currentEp.duration}` : ''}
                  </p>
                  <h1 className="mt-1.5 font-serif text-3xl font-semibold text-[#F4F7FF]">
                    {activeStream.title}
                  </h1>
                  {currentEp && hasEpisodes && (
                    <p className="mt-1 text-sm font-medium text-[#00F0FF]">
                      Episode {episodeIndex + 1}: {currentEp.title}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {hasEpisodes && (
                    <>
                      <button
                        type="button"
                        disabled={episodeIndex === 0}
                        onClick={() => selectEpisode(episodeIndex - 1)}
                        className="inline-flex items-center gap-1 border border-[#2D224C] bg-[#130E24] px-3.5 py-2 text-xs font-medium text-[#F4F7FF] rounded-full disabled:opacity-40 hover:border-[#00F0FF]"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={episodeIndex >= activeStream.episodes.length - 1}
                        onClick={() => selectEpisode(episodeIndex + 1)}
                        className="inline-flex items-center gap-1 bg-[#B86BFF] px-4 py-2 text-xs font-semibold text-[#080612] rounded-full disabled:opacity-40 hover:bg-[#CA8EFF]"
                      >
                        <span>Next Episode</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {currentEp && (
                    <a
                      href={currentEp.downloadUrl}
                      download={currentEp.filename}
                      className="inline-flex items-center gap-1.5 border border-[#39FF14]/55 bg-[#39FF14]/12 px-4 py-2 text-xs font-semibold text-[#39FF14] rounded-full hover:bg-[#39FF14]/22"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download MP4</span>
                    </a>
                  )}
                </div>
              </div>

              {activeStream.description && (
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#CBD5E1]">
                  {activeStream.description}
                </p>
              )}
            </div>

            {/* Episodes Rail for Series */}
            {hasEpisodes && (
              <aside className="lg:col-span-4 border border-[#221A3A] bg-[#110D1F] rounded-xl p-4 max-h-[75vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[#221A3A] pb-3 mb-3">
                  <h2 className="font-serif text-xl font-semibold text-[#F4F7FF]">
                    Episodes ({activeStream.episodes.length})
                  </h2>
                  <span className="text-xs text-[#00F0FF] tabular-nums">
                    {episodeIndex + 1} / {activeStream.episodes.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {activeStream.episodes.map((ep) => {
                    const active = ep.index === episodeIndex;
                    const sizeStr = formatSize(ep.sizeBytes);
                    return (
                      <button
                        key={ep.filename}
                        type="button"
                        onClick={() => selectEpisode(ep.index)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          active
                            ? 'border-[#B86BFF] bg-[#B86BFF]/15 text-[#F4F7FF]'
                            : 'border-transparent hover:bg-[#191330] text-[#CBD5E1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#C084FC] tabular-nums">
                            EP {String(ep.index + 1).padStart(2, '0')}
                          </span>
                          <span className="text-[11px] text-[#94A3B8] tabular-nums">
                            {[ep.duration, sizeStr].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium line-clamp-2">{ep.title}</p>
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  const featured = heroSlides[heroIndex] || items[0] || null;

  return (
    <div className="bg-[#080612] pb-8">
      {/* 1. Full-Bleed Featured Hero Carousel (matching screenshot top banner) */}
      {!appliedQuery && (
        <section className="relative w-full overflow-hidden border-b border-[#1E1633] bg-[#0D091A]">
          {featured ? (
            <div className="relative mx-auto max-w-7xl min-h-[340px] sm:min-h-[430px] flex items-end">
              {/* Backdrop Image */}
              <div className="absolute inset-0">
                <img
                  key={featured.id}
                  src={featured.thumbnailUrl}
                  alt={featured.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center opacity-70"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080612] via-[#080612]/65 to-[#080612]/20" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#080612] via-[#080612]/60 to-transparent" />
              </div>

              {/* Hero Text + Buttons */}
              <div className="relative z-10 w-full px-4 sm:px-6 pb-7 pt-24 sm:pb-10">
                <div className="max-w-2xl">
                  <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white drop-shadow-md line-clamp-2">
                    {featured.title}
                  </h1>

                  {/* Star Rating · Year · Movie · Studio */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#E2E8F0]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#FACC15] tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                      {(featured.rating ?? 7.4).toFixed(1)}
                    </span>
                    {featured.year && (
                      <>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="tabular-nums">{featured.year}</span>
                      </>
                    )}
                    <span className="text-[#94A3B8]">·</span>
                    <span>{featured.kind === 'series' ? 'Series' : 'Movie'}</span>
                    {featured.creator && (
                      <>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="truncate max-w-[200px] text-[#CBD5E1]">
                          {featured.creator}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Uppercase Slash Genres */}
                  <p className="mt-2 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-[#C4B5FD]">
                    {(featured.genres && featured.genres.length > 0
                      ? featured.genres
                      : ['Classic Cinema', 'Open Archive']
                    ).join('  /  ')}
                  </p>

                  {/* Action Row + Carousel Dots */}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openTheater(featured)}
                        className="inline-flex items-center gap-2 rounded-full bg-[#B86BFF] px-6 py-2.5 text-sm font-semibold text-[#080612] hover:bg-[#CA8EFF] transition-all shadow-[0_0_24px_rgba(184,107,255,0.45)]"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setInfoItem(featured)}
                        className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#1B1530]/75 backdrop-blur-md px-5 py-2.5 text-sm font-medium text-[#E2D9FF] hover:bg-[#292047] transition-colors"
                      >
                        <Info className="h-4 w-4" />
                        <span>More info</span>
                      </button>
                    </div>

                    {/* Slide Dots */}
                    {heroSlides.length > 1 && (
                      <div className="flex items-center gap-1.5" aria-label="Featured slides">
                        {heroSlides.map((slide, idx) => {
                          const active = idx === heroIndex;
                          return (
                            <button
                              key={slide.id}
                              type="button"
                              aria-label={`Show featured movie ${idx + 1}`}
                              onClick={() => setHeroIndex(idx)}
                              className={`h-1.5 rounded-full transition-all ${
                                active ? 'w-6 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/65'
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-7xl h-[340px] sm:h-[420px] animate-pulse bg-[#110D1F]" />
          )}
        </section>
      )}

      <div className="mx-auto max-w-7xl px-3 sm:px-6 pt-6 space-y-8">
        {streamError && (
          <div className="border border-[#FF2E93]/50 bg-[#FF2E93]/10 px-4 py-3 text-xs text-[#FF85C0] rounded-lg">
            {streamError}
          </div>
        )}

        {/* 2. THE WEEK'S MOST WATCHED / Top 10 Today */}
        {!appliedQuery && (showcaseLoading || topTenItems.length > 0) && (
          <section>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E95B8]">
              THE WEEK&apos;S MOST WATCHED
            </p>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-[#F4F7FF]">Top 10 Today</h2>

            {showcaseLoading ? (
              <div className="mt-3.5 flex gap-3.5 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-[62vw] sm:w-[270px] shrink-0 aspect-[16/10] animate-pulse rounded-xl bg-[#141026]"
                  />
                ))}
              </div>
            ) : (
              <div className="mt-3.5 flex gap-3.5 overflow-x-auto pb-2 snap-x">
                {topTenItems.map((item, idx) => (
                  <button
                    key={`top10-${item.id}`}
                    type="button"
                    onClick={() => openTheater(item)}
                    className="group relative w-[64vw] sm:w-[275px] shrink-0 snap-start aspect-[16/10] overflow-hidden rounded-xl border border-[#221A3A] bg-[#120D22] text-left hover:border-[#B86BFF]/70 transition-colors"
                  >
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/15" />

                    {/* Top-right Gold Rating */}
                    <span className="absolute top-2.5 right-3 inline-flex items-center gap-1 text-xs font-bold text-[#FACC15] drop-shadow tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                      {(item.rating ?? 7.2).toFixed(1)}
                    </span>

                    {/* Bottom-left Big Number + Title */}
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-end gap-2.5">
                      <span className="text-3xl sm:text-4xl font-extrabold italic leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-white line-clamp-1 pb-0.5">
                        {item.title}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3. Popular Series (4-across poster layout on mobile/desktop) */}
        {!appliedQuery && (showcaseLoading || popularSeries.length > 0) && (
          <section>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl sm:text-2xl font-bold text-[#F4F7FF]">Popular Series</h2>
              <button
                type="button"
                onClick={() => jumpToBrowseType('series')}
                className="text-xs font-semibold text-[#C084FC] hover:text-[#00F0FF] transition-colors"
              >
                See all
              </button>
            </div>

            {showcaseLoading ? (
              <div className="mt-3.5 flex gap-2.5 sm:gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="w-[27vw] sm:w-[175px] shrink-0 space-y-2">
                    <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[#141026]" />
                    <div className="h-3 w-3/4 animate-pulse rounded bg-[#141026]" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3.5 flex gap-2.5 sm:gap-4 overflow-x-auto pb-2 snap-x">
                {popularSeries.map((item) => (
                  <button
                    key={`series-${item.id}`}
                    type="button"
                    onClick={() => openTheater(item)}
                    className="group w-[27vw] sm:w-[175px] md:w-[190px] shrink-0 snap-start text-left"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#221A3A] bg-[#120D22] group-hover:border-[#B86BFF]/75 transition-colors">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold text-[#FACC15] drop-shadow tabular-nums">
                        <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
                        {(item.rating ?? 7.0).toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs sm:text-sm font-semibold text-[#F4F7FF] truncate group-hover:text-[#00F0FF] transition-colors">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[10px] sm:text-xs text-[#94A3B8] uppercase tracking-wide truncate tabular-nums">
                      {item.year ? `${item.year} · ` : ''}SERIES
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 4. Popular Movies */}
        {!appliedQuery && (showcaseLoading || popularMovies.length > 0) && (
          <section>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl sm:text-2xl font-bold text-[#F4F7FF]">Popular Movie</h2>
              <button
                type="button"
                onClick={() => jumpToBrowseType('movies')}
                className="text-xs font-semibold text-[#C084FC] hover:text-[#00F0FF] transition-colors"
              >
                See all
              </button>
            </div>

            {showcaseLoading ? (
              <div className="mt-3.5 flex gap-2.5 sm:gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="w-[27vw] sm:w-[175px] shrink-0 space-y-2">
                    <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[#141026]" />
                    <div className="h-3 w-3/4 animate-pulse rounded bg-[#141026]" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3.5 flex gap-2.5 sm:gap-4 overflow-x-auto pb-2 snap-x">
                {popularMovies.map((item) => (
                  <button
                    key={`movie-${item.id}`}
                    type="button"
                    onClick={() => openTheater(item)}
                    className="group w-[27vw] sm:w-[175px] md:w-[190px] shrink-0 snap-start text-left"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#221A3A] bg-[#120D22] group-hover:border-[#00F0FF]/75 transition-colors">
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold text-[#FACC15] drop-shadow tabular-nums">
                        <Star className="h-3 w-3 fill-[#FACC15] text-[#FACC15]" />
                        {(item.rating ?? 7.3).toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs sm:text-sm font-semibold text-[#F4F7FF] truncate group-hover:text-[#00F0FF] transition-colors">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[10px] sm:text-xs text-[#94A3B8] uppercase tracking-wide truncate tabular-nums">
                      {item.year ? `${item.year} · ` : ''}MOVIE
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 5. Search, Genre Tabs & 4-Column Full Catalog */}
        <section id="cinema-browse" className="border-t border-[#221A3A] pt-7">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-xl sm:text-2xl font-bold text-[#F4F7FF]">
                {appliedQuery ? `Results for “${appliedQuery}”` : 'Browse Catalog'}
              </h2>
              {/* Movies / Series Segmented Control */}
              <div className="inline-flex items-center gap-1 p-1 bg-[#120D22] border border-[#251D3D] rounded-full">
                {TYPE_OPTIONS.map((opt) => {
                  const active = mediaType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMediaType(opt.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#B86BFF] text-[#080612]'
                          : 'text-[#94A3B8] hover:text-[#F4F7FF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search Input */}
            <form onSubmit={handleSearch} className="w-full md:max-w-md">
              <div className="flex items-stretch border border-[#2D224C] bg-[#120D22] rounded-full overflow-hidden focus-within:border-[#B86BFF]">
                <div className="flex items-center pl-4 text-[#C084FC]">
                  <Search className="h-4 w-4" aria-hidden="true" />
                </div>
                <input
                  id="cinema-search-input"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search movies, TV series, or directors..."
                  className="w-full bg-transparent px-3 py-2 text-sm text-[#F4F7FF] placeholder:text-[#64748B] focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setAppliedQuery('');
                    }}
                    aria-label="Clear search"
                    className="px-2.5 text-[#94A3B8] hover:text-[#F4F7FF]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="submit"
                  className="bg-[#B86BFF] px-5 text-xs font-semibold text-[#080612] hover:bg-[#CA8EFF] whitespace-nowrap"
                >
                  Search
                </button>
              </div>
            </form>
          </div>

          {/* Genre Tabs */}
          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
            {GENRE_OPTIONS.map((g) => {
              const active = genre === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGenre(g.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#FF2E93] text-white font-semibold shadow-[0_0_14px_rgba(255,46,147,0.3)]'
                      : 'bg-[#120D22] text-[#94A3B8] border border-[#221A3A] hover:text-[#F4F7FF]'
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>

          {/* Results Summary */}
          <div className="mt-4 flex items-center justify-between text-xs text-[#94A3B8] tabular-nums">
            <span>
              {loading
                ? 'Loading cinema catalog...'
                : `${totalAvailable.toLocaleString()} titles available · Showing ${items.length}`}
            </span>
          </div>

          {/* 4-Column Poster Grid */}
          {loading ? (
            <div className="mt-5 grid grid-cols-4 gap-x-2.5 gap-y-4 sm:gap-x-5 sm:gap-y-7 lg:gap-x-6 lg:gap-y-8">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="space-y-2">
                  <div className="aspect-[2/3] w-full animate-pulse rounded-xl bg-[#141026]" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-[#141026]" />
                  <div className="h-2.5 w-1/2 animate-pulse rounded bg-[#141026]" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="mt-8 border border-[#221A3A] bg-[#120D22] p-8 text-center rounded-xl">
              <p className="text-sm text-[#94A3B8]">{error}</p>
              <button
                type="button"
                onClick={() => fetchCatalog(1, false)}
                className="mt-4 bg-[#B86BFF] px-5 py-2 text-xs font-semibold text-[#080612] rounded-full"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="mt-8 border border-[#221A3A] bg-[#120D22] p-12 text-center rounded-xl">
              <Clapperboard className="mx-auto h-10 w-10 text-[#B86BFF]/70" />
              <h3 className="mt-3 font-serif text-2xl font-semibold">No matching titles found</h3>
              <p className="mt-2 text-sm text-[#94A3B8]">
                Try clearing your search or choosing All.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-4 gap-x-2.5 gap-y-5 sm:gap-x-5 sm:gap-y-7 lg:gap-x-6 lg:gap-y-8">
                {items.map((item) => (
                  <article key={item.id} className="group flex flex-col">
                    <button
                      type="button"
                      onClick={() => openTheater(item)}
                      className="text-left focus:outline-none"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#221A3A] bg-[#120D22] group-hover:border-[#B86BFF]/75 transition-colors">
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                        {item.kind === 'series' && (
                          <Tv className="absolute top-2 left-2 h-3.5 w-3.5 text-[#FF2E93] drop-shadow" />
                        )}
                        <span className="absolute bottom-1.5 right-1.5 sm:bottom-2.5 sm:right-2.5 inline-flex items-center gap-0.5 text-[10px] sm:text-xs font-bold text-[#FACC15] drop-shadow tabular-nums">
                          <Star className="h-2.5 w-2.5 sm:h-3 sm:w-3 fill-[#FACC15] text-[#FACC15]" />
                          {(item.rating ?? 7.1).toFixed(1)}
                        </span>
                      </div>

                      <h3 className="mt-1.5 sm:mt-2 text-[11px] sm:text-sm font-semibold leading-tight text-[#F4F7FF] truncate group-hover:text-[#00F0FF] transition-colors">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 text-[9px] sm:text-xs uppercase tracking-wide text-[#94A3B8] truncate tabular-nums">
                        {item.year ? `${item.year} · ` : ''}
                        {item.kind === 'series' ? 'SERIES' : 'MOVIE'}
                      </p>
                    </button>

                    <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] sm:text-xs">
                      <button
                        type="button"
                        onClick={() => setInfoItem(item)}
                        aria-label={`More info about ${item.title}`}
                        className="inline-flex items-center gap-1 text-[#C084FC] hover:text-[#00F0FF]"
                      >
                        <Info className="h-3 w-3" />
                        <span className="hidden sm:inline">Info</span>
                      </button>

                      <a
                        href={`/api/video-download?archiveId=${encodeURIComponent(item.id)}`}
                        download={`${item.id}.mp4`}
                        aria-label={`Download ${item.title} MP4`}
                        className="inline-flex items-center gap-1 text-[#39FF14] hover:underline"
                      >
                        <Download className="h-3 w-3" />
                        <span className="hidden sm:inline">MP4</span>
                      </a>
                    </div>
                  </article>
                ))}
              </div>

              {hasMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      const next = page + 1;
                      setPage(next);
                      fetchCatalog(next, true);
                    }}
                    disabled={loadingMore}
                    className="border border-[#B86BFF]/55 bg-[#120D22] px-8 py-3 text-sm font-semibold text-[#C084FC] rounded-full hover:bg-[#B86BFF]/15 transition-colors"
                  >
                    {loadingMore ? 'Loading more titles...' : 'Load More Movies & Series'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Bottom About Statement */}
        <section className="mt-12 border-t border-[#221A3A] pt-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#FF2E93]">
            Open Cinema Commons · Free Streaming
          </p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
            Watch thousands of classic feature films, mystery serials, sci-fi, comedy, and full
            multi-episode TV series free online or save episodes to your phone.
          </p>
        </section>
      </div>

      {/* More Info Modal */}
      {infoItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setInfoItem(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#2D224C] bg-[#110D1F] shadow-[0_0_40px_rgba(184,107,255,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-56 w-full bg-[#080612]">
              <img
                src={infoItem.thumbnailUrl}
                alt={infoItem.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#110D1F] via-[#110D1F]/35 to-transparent" />
              <button
                type="button"
                onClick={() => setInfoItem(null)}
                aria-label="Close info"
                className="absolute top-3 right-3 rounded-full bg-black/60 p-2 text-white hover:bg-black"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute bottom-3 left-5 right-5">
                <h3 className="text-2xl font-bold text-white line-clamp-2">{infoItem.title}</h3>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#CBD5E1]">
                <span className="inline-flex items-center gap-1 font-bold text-[#FACC15]">
                  <Star className="h-3.5 w-3.5 fill-[#FACC15] text-[#FACC15]" />
                  {(infoItem.rating ?? 7.2).toFixed(1)}
                </span>
                {infoItem.year && <span>· {infoItem.year}</span>}
                <span>· {infoItem.kind === 'series' ? 'Series' : 'Movie'}</span>
                <span>· {infoItem.creator}</span>
              </div>

              {infoItem.genres && infoItem.genres.length > 0 && (
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C084FC]">
                  {infoItem.genres.join(' / ')}
                </p>
              )}

              <p className="text-sm leading-relaxed text-[#CBD5E1]">
                {infoItem.description ||
                  'Available to stream free online or download directly as an MP4 file.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openTheater(infoItem)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#B86BFF] px-6 py-2.5 text-xs font-semibold text-[#080612] hover:bg-[#CA8EFF]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Play Now</span>
                </button>
                <a
                  href={`/api/video-download?archiveId=${encodeURIComponent(infoItem.id)}`}
                  download={`${infoItem.id}.mp4`}
                  className="inline-flex items-center gap-2 rounded-full border border-[#39FF14]/50 bg-[#39FF14]/10 px-5 py-2.5 text-xs font-semibold text-[#39FF14] hover:bg-[#39FF14]/20"
                >
                  <Download className="h-4 w-4" />
                  <span>Download MP4</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
