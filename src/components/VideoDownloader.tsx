import { Download, Film, Link2, Loader2, Play, Search, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import type {
  OpenVideoItem,
  VideoInspectResponse,
  VideosSearchResponse,
} from '../types/videos.ts';

const VIDEO_TABS = [
  { id: 'all', label: 'All Open Videos' },
  { id: 'feature_films', label: 'Feature Films' },
  { id: 'scifi', label: 'Sci-Fi & Horror' },
  { id: 'animation', label: 'Animation' },
  { id: 'silent', label: 'Silent Classics' },
  { id: 'documentary', label: 'Documentaries' },
  { id: 'classic_tv', label: 'Classic TV' },
];

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return 'MP4 Video';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function VideoDownloader() {
  const [urlInput, setUrlInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<VideoInspectResponse | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);

  const [videos, setVideos] = useState<OpenVideoItem[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewVideo, setPreviewVideo] = useState<VideoInspectResponse | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  const fetchVideos = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          category,
          page: String(targetPage),
        });
        if (appliedQuery) params.set('q', appliedQuery);

        const res = await fetch(`/api/videos?${params.toString()}`);
        if (!res.ok) throw new Error('Unable to load public-domain video archive.');
        const data = (await res.json()) as VideosSearchResponse;

        setVideos((prev) => {
          if (!append) return data.videos;
          const existing = new Set(prev.map((v) => v.id));
          return [...prev, ...data.videos.filter((v) => !existing.has(v.id))];
        });
        setTotalAvailable(data.totalAvailable);
        setHasMore(data.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch videos.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [appliedQuery, category]
  );

  useEffect(() => {
    setPage(1);
    fetchVideos(1, false);
  }, [fetchVideos]);

  const handleInspectUrl = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setInspecting(true);
    setInspectError(null);
    setInspectResult(null);

    try {
      const res = await fetch(`/api/video-inspect?url=${encodeURIComponent(trimmed)}`);
      const data = (await res.json()) as VideoInspectResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not inspect video link.');
      }
      setInspectResult(data);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Unable to inspect video URL.');
    } finally {
      setInspecting(false);
    }
  };

  const handlePreviewArchiveVideo = async (video: OpenVideoItem) => {
    setLoadingPreviewId(video.id);
    try {
      const res = await fetch(`/api/video-inspect?archiveId=${encodeURIComponent(video.id)}`);
      const data = (await res.json()) as VideoInspectResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Preview unavailable.');
      setPreviewVideo(data);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Preview unavailable.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleVideoSearch = (e: FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  };

  return (
    <div className="mx-auto max-w-7xl px-3 sm:px-6 py-8 sm:py-10">
      {/* Direct URL Downloader */}
      <section className="border-b border-[#1E253B] pb-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#F4F7FF]">
          Video Downloader
        </h1>

        {/* Paste Direct Video URL */}
        <form onSubmit={handleInspectUrl} className="mt-5 max-w-3xl">
          <div className="flex flex-col sm:flex-row items-stretch border border-[#2A3454] bg-[#0E111D] rounded-sm focus-within:border-[#39FF14] focus-within:shadow-[0_0_24px_rgba(57,255,20,0.15)] transition-shadow">
            <label htmlFor="video-url-input" className="sr-only">
              Paste direct MP4, WebM, or Internet Archive video link
            </label>
            <div className="flex items-center pl-4 pt-3 sm:pt-0 text-[#39FF14]">
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <input
              id="video-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste a direct .mp4 / .webm URL or archive.org/details/... video link"
              className="w-full bg-transparent px-3 py-3.5 text-sm text-[#F4F7FF] placeholder:text-[#64748B] focus:outline-none"
            />
            {urlInput && (
              <button
                type="button"
                onClick={() => {
                  setUrlInput('');
                  setInspectResult(null);
                  setInspectError(null);
                }}
                aria-label="Clear video URL"
                className="px-3 text-[#94A3B8] hover:text-[#F4F7FF]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={inspecting}
              className="bg-[#39FF14] px-6 py-3.5 text-sm font-semibold text-[#07080F] hover:bg-[#6BFF4F] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {inspecting ? 'Checking...' : 'Prepare Download'}
            </button>
          </div>
        </form>

        {inspectError && (
          <div className="mt-4 max-w-3xl border border-[#FF2E93]/50 bg-[#FF2E93]/10 px-4 py-3 text-xs text-[#FF85C0] rounded-sm">
            {inspectError}
          </div>
        )}

        {inspectResult && (
          <div className="mt-6 max-w-3xl border border-[#39FF14]/45 bg-[#0E111D] p-5 rounded-sm flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-[#39FF14]">
                {inspectResult.sourceLabel} · {formatBytes(inspectResult.sizeBytes)}
              </p>
              <p className="mt-1 font-serif text-xl font-semibold text-[#F4F7FF] truncate">
                {inspectResult.title}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewVideo(inspectResult)}
                className="inline-flex items-center gap-1.5 border border-[#00F0FF]/50 px-3.5 py-2 text-xs font-semibold text-[#00F0FF] rounded-sm hover:bg-[#00F0FF]/12"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Watch</span>
              </button>
              <a
                href={inspectResult.downloadUrl}
                download={inspectResult.filename}
                className="inline-flex items-center gap-1.5 bg-[#39FF14] px-4 py-2 text-xs font-semibold text-[#07080F] rounded-sm hover:bg-[#6BFF4F]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save MP4 to Phone</span>
              </a>
            </div>
          </div>
        )}
      </section>

      {/* Public-Domain Video Browser */}
      <section className="pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-3xl font-semibold text-[#F4F7FF]">
              Free Public-Domain Videos
            </h2>
            <p className="mt-1 text-sm text-[#94A3B8] tabular-nums">
              {loading
                ? 'Loading open moving image archive...'
                : `${totalAvailable.toLocaleString()} MP4 videos available`}
            </p>
          </div>

          <form onSubmit={handleVideoSearch} className="w-full sm:w-80">
            <div className="flex items-stretch border border-[#2A3454] bg-[#0E111D] rounded-sm focus-within:border-[#00F0FF]">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search films, cartoons, sci-fi..."
                className="w-full bg-transparent px-3 py-2 text-xs text-[#F4F7FF] placeholder:text-[#64748B] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search videos"
                className="px-3 text-[#00F0FF] hover:text-[#66F7FF]"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>

        <div className="mt-6 flex items-center gap-1.5 overflow-x-auto border-b border-[#1E253B] pb-3">
          {VIDEO_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FF2E93] text-white font-semibold shadow-[0_0_14px_rgba(255,46,147,0.3)]'
                    : 'text-[#94A3B8] hover:bg-[#14192B] hover:text-[#F4F7FF]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="mt-8 grid grid-cols-4 gap-x-2.5 gap-y-4 sm:gap-x-5 sm:gap-y-7 lg:gap-x-6 lg:gap-y-8">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="space-y-2 sm:space-y-3">
                <div className="aspect-video w-full animate-pulse rounded-sm bg-[#121728]" />
                <div className="h-3 sm:h-4 w-3/4 animate-pulse rounded-sm bg-[#121728]" />
                <div className="h-2.5 sm:h-3 w-1/2 animate-pulse rounded-sm bg-[#121728]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 border border-[#222A42] bg-[#0E111D] p-8 text-center rounded-sm">
            <p className="text-sm text-[#94A3B8]">{error}</p>
            <button
              type="button"
              onClick={() => fetchVideos(1, false)}
              className="mt-4 bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#07080F] rounded-sm"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="mt-8 grid grid-cols-4 gap-x-2.5 gap-y-4 sm:gap-x-5 sm:gap-y-7 lg:gap-x-6 lg:gap-y-8">
              {videos.map((video) => (
                <article
                  key={video.id}
                  className="group flex flex-col border border-[#1E253B] bg-[#0E111D] rounded-sm overflow-hidden hover:border-[#00F0FF]/50 transition-colors"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#121728]">
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <Film
                      className="absolute top-1.5 right-1.5 sm:top-3 sm:right-3 h-3 w-3 sm:h-4 sm:w-4 text-[#00F0FF]/80"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-2 sm:p-4">
                    <div>
                      <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#94A3B8] truncate">
                        <span className="truncate">{video.creator}</span>
                        {video.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{video.year}</span>
                          </>
                        )}
                      </div>
                      <h3 className="sm:mt-1.5 font-serif text-[11px] sm:text-base lg:text-xl font-semibold leading-tight sm:leading-snug text-[#F4F7FF] line-clamp-2">
                        {video.title}
                      </h3>
                      {video.description && (
                        <p className="mt-1.5 hidden sm:line-clamp-2 text-xs text-[#94A3B8]">
                          {video.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-2 sm:mt-4 flex items-center justify-between gap-1 pt-1.5 sm:pt-3 border-t border-[#1E253B]">
                      <button
                        type="button"
                        onClick={() => handlePreviewArchiveVideo(video)}
                        disabled={loadingPreviewId === video.id}
                        aria-label={`Watch ${video.title}`}
                        className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-semibold text-[#00F0FF] hover:text-[#7DF9FF] py-1 whitespace-nowrap"
                      >
                        {loadingPreviewId === video.id ? (
                          <Loader2 className="h-3 w-3 sm:h-3.5 sm:w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {loadingPreviewId === video.id ? 'Loading...' : 'Watch'}
                        </span>
                      </button>

                      <a
                        href={`/api/video-download?archiveId=${encodeURIComponent(video.id)}`}
                        download={`${video.id}.mp4`}
                        aria-label={`Download ${video.title} MP4`}
                        className="inline-flex items-center gap-1 bg-[#39FF14]/15 border border-[#39FF14]/50 px-1.5 py-1 sm:px-3 sm:py-1.5 text-[10px] sm:text-xs font-semibold text-[#39FF14] rounded-sm hover:bg-[#39FF14]/25 transition-colors whitespace-nowrap"
                      >
                        <Download className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        <span className="hidden md:inline">Download MP4</span>
                      </a>
                    </div>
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
                    fetchVideos(next, true);
                  }}
                  disabled={loadingMore}
                  className="border border-[#00F0FF]/55 bg-[#0E111D] px-8 py-3 text-sm font-semibold text-[#00F0FF] rounded-sm hover:bg-[#00F0FF]/12"
                >
                  {loadingMore ? 'Loading more videos...' : 'Load More Videos'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Bottom About Statement */}
      <section className="mt-14 border-t border-[#1E253B] pt-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#FF2E93]">
          Open Moving Image Archive · Direct MP4
        </p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#94A3B8]">
          Save public-domain films, animations, documentaries, or direct MP4/WebM video links
          straight to your phone. Supports open-access Internet Archive links and direct MP4/WebM
          files; YouTube and DRM-protected streaming sites are not supported.
        </p>
      </section>

      {/* Inline Video Player Modal */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewVideo(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-3xl border border-[#2A3454] bg-[#0E111D] rounded-sm overflow-hidden shadow-[0_0_40px_rgba(0,240,255,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#1E253B] px-5 py-3.5">
              <div className="min-w-0">
                <p className="font-serif text-lg font-semibold text-[#F4F7FF] truncate">
                  {previewVideo.title}
                </p>
                <p className="text-xs text-[#94A3B8]">
                  {previewVideo.sourceLabel} · {formatBytes(previewVideo.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                aria-label="Close video preview"
                className="p-1.5 text-[#94A3B8] hover:text-[#F4F7FF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <video
              controls
              autoPlay
              playsInline
              className="w-full max-h-[65vh] bg-black"
              src={previewVideo.previewUrl}
            />
            <div className="flex items-center justify-end gap-3 border-t border-[#1E253B] px-5 py-3.5">
              <a
                href={previewVideo.downloadUrl}
                download={previewVideo.filename}
                className="inline-flex items-center gap-2 bg-[#39FF14] px-4 py-2 text-xs font-semibold text-[#07080F] rounded-sm hover:bg-[#6BFF4F]"
              >
                <Download className="h-4 w-4" />
                <span>Download MP4 to Phone</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
