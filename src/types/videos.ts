export interface OpenVideoItem {
  id: string;
  title: string;
  creator: string;
  year: string | null;
  downloads: number | null;
  rating?: number;
  genres?: string[];
  description: string;
  thumbnailUrl: string;
  archiveUrl: string;
  kind?: 'movie' | 'series';
}

export interface VideosSearchResponse {
  videos: OpenVideoItem[];
  totalAvailable: number;
  page: number;
  hasMore: boolean;
}

export interface VideoInspectResponse {
  title: string;
  filename: string;
  sizeBytes: number | null;
  downloadUrl: string;
  previewUrl: string;
  sourceLabel: string;
}

export interface CinemaEpisode {
  index: number;
  title: string;
  filename: string;
  streamUrl: string;
  downloadUrl: string;
  sizeBytes: number | null;
  duration?: string;
}

export interface CinemaStreamResponse {
  id: string;
  title: string;
  creator: string;
  year: string | null;
  description: string;
  episodes: CinemaEpisode[];
  embedUrl: string;
}
