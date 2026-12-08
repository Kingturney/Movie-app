import { useState } from 'react';

const BINDING_PALETTES = [
  { bg: 'bg-[#0C1824]', text: 'text-[#E6FAFF]', rule: 'border-[#00F0FF]/45', kicker: 'text-[#00F0FF]' },
  { bg: 'bg-[#190C1D]', text: 'text-[#FCE7F3]', rule: 'border-[#FF2E93]/45', kicker: 'text-[#FF2E93]' },
  { bg: 'bg-[#0C1C14]', text: 'text-[#E9FFE5]', rule: 'border-[#39FF14]/40', kicker: 'text-[#39FF14]' },
  { bg: 'bg-[#141026]', text: 'text-[#EDE9FE]', rule: 'border-[#A855F7]/50', kicker: 'text-[#C084FC]' },
  { bg: 'bg-[#1F170A]', text: 'text-[#FEF3C7]', rule: 'border-[#FACC15]/45', kicker: 'text-[#FACC15]' },
  { bg: 'bg-[#0E1629]', text: 'text-[#E0F2FE]', rule: 'border-[#38BDF8]/45', kicker: 'text-[#38BDF8]' },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

interface BookCoverProps {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  sourceLabel: string;
  className?: string;
}

export function BookCover({
  id,
  title,
  author,
  coverUrl,
  sourceLabel,
  className = '',
}: BookCoverProps) {
  const [failed, setFailed] = useState(false);
  const palette = BINDING_PALETTES[hashString(id) % BINDING_PALETTES.length];
  const showImage = Boolean(coverUrl) && !failed;

  return (
    <div
      className={`relative aspect-[3/4] w-full overflow-hidden rounded-sm bg-[#111524] ${className}`}
    >
      {showImage ? (
        <img
          src={coverUrl!}
          alt={`Cover of ${title} by ${author}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
        />
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between p-1.5 sm:p-4 ${palette.bg} ${palette.text}`}
        >
          <div className={`flex h-full flex-col justify-between border ${palette.rule} p-1.5 sm:p-3.5`}>
            <span className={`text-[8px] sm:text-[11px] tracking-widest uppercase truncate ${palette.kicker}`}>
              {sourceLabel}
            </span>
            <div className="my-auto py-1 sm:py-2">
              <p className="font-serif text-[11px] sm:text-lg font-semibold leading-tight sm:leading-snug line-clamp-3 sm:line-clamp-4">
                {title}
              </p>
            </div>
            <div className={`border-t ${palette.rule} pt-1 sm:pt-2`}>
              <p className="text-[9px] sm:text-xs opacity-85 truncate">{author}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
