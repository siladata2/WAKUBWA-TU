import { useState } from 'react';
import { Play } from 'lucide-react';
import type { VideoItem } from '../data/catalog';

interface VideoThumbnailProps {
  video: VideoItem;
  className?: string;
  compact?: boolean;
  posterOnly?: boolean;
}

export function VideoThumbnail({
  video,
  className = '',
  compact = false,
  posterOnly = false,
}: VideoThumbnailProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (video.thumbUrl && !imgFailed) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-[#111518] ${className}`}>
        <img
          src={video.thumbUrl}
          alt={video.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex flex-col justify-between select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 20% 20%, ${video.coverAccent}40 0%, transparent 55%), linear-gradient(135deg, ${video.coverSecondary} 0%, #090B0D 100%)`,
      }}
    >
      {/* Subtle geometric frequency lines */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 180"
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 120 Q 60 75 120 110 T 240 95 T 320 115"
          fill="none"
          stroke={video.coverAccent}
          strokeWidth="2"
        />
        <path
          d="M0 140 Q 80 100 160 130 T 320 135"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.25"
          strokeWidth="1"
        />
      </svg>

      {!posterOnly && (
        <div className={compact ? 'p-2.5 flex items-center justify-between' : 'p-4 flex items-center justify-between'}>
          <span className="text-[10px] font-mono tracking-wider uppercase text-white/70">
            {video.category}
          </span>
          <span
            className="w-6 h-6 rounded-md flex items-center justify-center bg-black/40 border border-white/15 text-white"
            aria-hidden="true"
          >
            <Play className="w-3 h-3 fill-current" />
          </span>
        </div>
      )}

      {!compact && !posterOnly && (
        <div className="p-4 pt-0">
          <p className="font-display font-bold text-white/95 text-sm md:text-base leading-snug line-clamp-2">
            {video.title}
          </p>
        </div>
      )}
    </div>
  );
}
