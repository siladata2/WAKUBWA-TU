import Hls from 'hls.js';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Expand,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FREE_PREVIEW_SECONDS, type VideoAspectRatio, type VideoItem } from '../data/catalog';
import { TRANSLATIONS, type Lang } from '../i18n';
import { formatTime } from '../utils/phone';
import { VideoThumbnail } from './VideoThumbnail';

interface VideoPlayerProps {
  lang: Lang;
  video: VideoItem;
  isPaid: boolean;
  freePreviewEnabled: boolean;
  freePreviewSeconds?: number;
  previewEnded: boolean;
  onPreviewEnded: () => void;
  onOpenPay: (forceLock: boolean) => void;
  onPlayStarted?: (video: VideoItem) => void;
}

const EQUALIZER_HEIGHTS = [38, 65, 92, 54, 80, 44, 72, 95, 60, 48, 84, 52];
const SPEEDS = [1, 1.25, 1.5, 2] as const;

export function detectAspectRatio(width: number, height: number): VideoAspectRatio {
  if (!width || !height) return 'landscape';
  if (height > width * 1.05) return 'portrait';
  if (Math.abs(width - height) / Math.max(width, height) <= 0.12) return 'square';
  return 'landscape';
}

export function VideoPlayer({
  lang,
  video,
  isPaid,
  freePreviewEnabled,
  freePreviewSeconds = FREE_PREVIEW_SECONDS,
  previewEnded,
  onPreviewEnded,
  onOpenPay,
  onPlayStarted,
}: VideoPlayerProps) {
  const t = TRANSLATIONS[lang];
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(!isPaid);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(video.durationSec || 0);
  const [detectedRatio, setDetectedRatio] = useState<VideoAspectRatio>(
    video.aspectRatio || 'landscape'
  );
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPopupPlayer, setIsPopupPlayer] = useState(false);
  const [showControls, setShowControls] = useState(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const previewTriggeredRef = useRef(false);
  const controlsTimerRef = useRef<number | null>(null);

  const hasPlayableUrl = Boolean(video.videoUrl);
  const useNativeVideo = Boolean(hasPlayableUrl && !nativeError);

  useEffect(() => {
    setHasStarted(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setIsMuted(!isPaid);
    setVideoDuration(video.durationSec || 0);
    setDetectedRatio(video.aspectRatio || 'landscape');
    setNativeError(null);
    setPlaybackRate(1);
    setShowControls(true);
    lastTickRef.current = null;
    previewTriggeredRef.current = false;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, [video.id, video.durationSec, video.aspectRatio, isPaid]);

  useEffect(() => {
    if (!previewEnded) {
      previewTriggeredRef.current = false;
    }
  }, [previewEnded]);

  // Listen to fullscreen state changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Pre-attach video source / HLS when video changes so play() works synchronously on tap!
  useEffect(() => {
    if (!useNativeVideo || !video.videoUrl || !videoRef.current) return;

    const el = videoRef.current;
    const url = video.videoUrl;
    const isHls = video.sourceType === 'm3u8' || url.toLowerCase().includes('.m3u8');

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (isHls) {
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(url);
        hls.attachMedia(el);
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            setIsBuffering(false);
            setNativeError(t.videoFailed);
          }
        });
      } else if (el.canPlayType('application/vnd.apple.mpegurl')) {
        el.src = url;
      } else {
        setNativeError(t.videoFailed);
      }
    } else {
      el.src = url;
      el.load();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [useNativeVideo, video.videoUrl, video.sourceType, t.videoFailed]);

  // Demo reel fallback when video has no external videoUrl
  useEffect(() => {
    if (hasPlayableUrl || !isPlaying) {
      lastTickRef.current = null;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const effectiveDur = videoDuration > 0 ? videoDuration : 180;
    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const deltaSec = ((now - lastTickRef.current) / 1000) * playbackRate;
      lastTickRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (!isPaid && next >= freePreviewSeconds) {
          setIsPlaying(false);
          if (!previewEnded && !previewTriggeredRef.current) {
            previewTriggeredRef.current = true;
            onPreviewEnded();
          }
          return freePreviewSeconds;
        }
        if (isPaid && next >= effectiveDur) {
          setIsPlaying(false);
          return effectiveDur;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    hasPlayableUrl,
    isPlaying,
    isPaid,
    previewEnded,
    videoDuration,
    freePreviewSeconds,
    playbackRate,
    onPreviewEnded,
  ]);

  const bumpControlsVisibility = () => {
    setShowControls(true);
    if (controlsTimerRef.current) {
      window.clearTimeout(controlsTimerRef.current);
    }
    if (isPlaying) {
      controlsTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 3200);
    }
  };

  const handleStartPlay = () => {
    if (!isPaid && !freePreviewEnabled) {
      onPreviewEnded();
      return;
    }

    if (previewEnded && !isPaid) {
      onOpenPay(true);
      return;
    }

    if (videoDuration > 0 && currentTime >= videoDuration) {
      setCurrentTime(0);
    }

    setNativeError(null);
    setHasStarted(true);
    setIsPlaying(true);
    bumpControlsVisibility();
    onPlayStarted?.(video);

    // Trigger play() synchronously inside user gesture for Android Chrome compatibility
    if (useNativeVideo && videoRef.current) {
      const el = videoRef.current;
      setIsBuffering(true);
      el.muted = isMuted;
      el.playbackRate = playbackRate;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise
          .then(() => {
            setIsBuffering(false);
          })
          .catch(() => {
            el.muted = true;
            setIsMuted(true);
            el.play().catch(() => {
              setIsBuffering(false);
            });
          });
      }
    }
  };

  const togglePlayPause = () => {
    if (!isPaid && (!freePreviewEnabled || previewEnded)) {
      onOpenPay(true);
      return;
    }
    bumpControlsVisibility();
    if (useNativeVideo && videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
        setShowControls(true);
      }
      return;
    }
    setIsPlaying((p) => !p);
  };

  const handleSkip = (deltaSec: number) => {
    if (!isPaid) return;
    bumpControlsVisibility();
    const maxDur = videoDuration > 0 ? videoDuration : 180;
    const next = Math.min(maxDur, Math.max(0, currentTime + deltaSec));
    setCurrentTime(next);
    if (useNativeVideo && videoRef.current) {
      videoRef.current.currentTime = next;
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isPaid) return;
    bumpControlsVisibility();
    const val = Number(e.target.value);
    setCurrentTime(val);
    if (useNativeVideo && videoRef.current) {
      videoRef.current.currentTime = val;
    }
  };

  const toggleMute = () => {
    bumpControlsVisibility();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const cycleSpeed = () => {
    if (!isPaid) return;
    bumpControlsVisibility();
    const idx = SPEEDS.indexOf(playbackRate as (typeof SPEEDS)[number]);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackRate(next);
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
    }
  };

  const toggleFullscreen = async () => {
    bumpControlsVisibility();
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
        return;
      }
      // iOS Safari fallback
      const el = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      if (el?.webkitEnterFullscreen) {
        el.webkitEnterFullscreen();
        return;
      }
    } catch {
      // fallback to pop-up theater mode if fullscreen blocked in iframe
    }
    setIsPopupPlayer((p) => !p);
  };

  const previewLeft = Math.max(0, Math.ceil(freePreviewSeconds - currentTime));
  const effectiveDur = videoDuration > 0 ? videoDuration : 180;
  const progressPct = isPaid
    ? Math.min(100, (currentTime / Math.max(1, effectiveDur)) * 100)
    : Math.min(100, (currentTime / freePreviewSeconds) * 100);

  const isPortrait = detectedRatio === 'portrait';
  const isSquare = detectedRatio === 'square';

  return (
    <div
      className={
        isPopupPlayer && !isFullscreen
          ? 'fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-2 sm:p-6'
          : 'relative w-full'
      }
      onClick={(e) => {
        if (isPopupPlayer && e.target === e.currentTarget) {
          setIsPopupPlayer(false);
        }
      }}
    >
      <div
        ref={stageRef}
        onMouseMove={bumpControlsVisibility}
        onTouchStart={bumpControlsVisibility}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative w-full overflow-hidden bg-black select-none group shadow-md flex items-center justify-center ${
          isPopupPlayer && !isFullscreen
            ? 'max-w-[1060px] max-h-[90dvh] rounded-2xl border border-white/15'
            : 'rounded-xl'
        }`}
      >
        <div
          className={`relative overflow-hidden bg-black ${
            isFullscreen || isPopupPlayer
              ? isPortrait
                ? 'h-[82dvh] aspect-[9/16] mx-auto'
                : 'w-full aspect-video max-h-[86dvh]'
              : isPortrait
              ? 'aspect-[9/16] max-h-[74dvh] sm:max-h-[680px] w-full max-w-[420px] mx-auto'
              : isSquare
              ? 'aspect-square max-h-[68dvh] sm:max-h-[600px] w-full max-w-[600px] mx-auto'
              : 'w-full aspect-video min-h-[235px] sm:min-h-[390px]'
          }`}
        >
          {/* Close Pop-up button when expanded */}
          {isPopupPlayer && !isFullscreen && (
            <button
              type="button"
              onClick={() => setIsPopupPlayer(false)}
              aria-label={t.back}
              className="absolute top-3 right-3 z-30 w-9 h-9 rounded-full bg-black/75 hover:bg-black text-white border border-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Native <video> always mounted for instant Android tap play */}
          {useNativeVideo && (
            <video
              ref={videoRef}
              poster={video.thumbUrl}
              playsInline
              muted={isMuted}
              controlsList="nodownload nofullscreen noremoteplayback"
              disablePictureInPicture
              preload="metadata"
              onWaiting={() => {
                if (hasStarted) setIsBuffering(true);
              }}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
                bumpControlsVisibility();
              }}
              onPause={() => {
                setIsPlaying(false);
                setShowControls(true);
              }}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (el.duration > 0 && Number.isFinite(el.duration)) {
                  setVideoDuration(el.duration);
                }
                if (el.videoWidth && el.videoHeight) {
                  setDetectedRatio(detectAspectRatio(el.videoWidth, el.videoHeight));
                }
              }}
              onTimeUpdate={(e) => {
                if (!hasStarted) return;
                const tVal = e.currentTarget.currentTime;
                setCurrentTime(tVal);
                if (
                  !isPaid &&
                  freePreviewEnabled &&
                  !previewEnded &&
                  !previewTriggeredRef.current &&
                  tVal >= freePreviewSeconds
                ) {
                  previewTriggeredRef.current = true;
                  e.currentTarget.pause();
                  setIsPlaying(false);
                  onPreviewEnded();
                }
              }}
              onSeeking={(e) => {
                if (
                  !isPaid &&
                  !previewEnded &&
                  e.currentTarget.currentTime > freePreviewSeconds + 0.15
                ) {
                  e.currentTarget.currentTime = freePreviewSeconds;
                }
              }}
              onClick={togglePlayPause}
              onError={() => {
                if (hasStarted) {
                  setIsBuffering(false);
                  setNativeError(t.videoFailed);
                }
              }}
              className={`w-full h-full object-contain bg-black cursor-pointer ${
                hasStarted ? 'block' : 'hidden'
              }`}
            />
          )}

          {/* Poster / Demo visual layer */}
          {(!useNativeVideo || !hasStarted) && (
            <div
              onClick={hasStarted && !hasPlayableUrl ? togglePlayPause : undefined}
              className="w-full h-full transition-transform duration-700 ease-out"
              style={{
                transform: isPlaying && !hasPlayableUrl ? 'scale(1.045)' : 'scale(1)',
              }}
            >
              <VideoThumbnail video={video} />
            </div>
          )}

          {/* Scrim for legibility on poster & demo mode */}
          {(!useNativeVideo || !hasStarted) && !nativeError && (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/35 pointer-events-none"
            />
          )}

          {/* Center Buffering Spinner */}
          {useNativeVideo && hasStarted && isBuffering && !(previewEnded && !isPaid) && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/50 text-white pointer-events-none">
              <Loader2 className="w-9 h-9 animate-spin mb-2 text-[#20c691]" />
              <span className="text-xs font-semibold">{t.loadingVideo}</span>
            </div>
          )}

          {/* Demo Equalizer center visual when playing demo item */}
          {hasStarted && !hasPlayableUrl && !(previewEnded && !isPaid) && (
            <div
              onClick={togglePlayPause}
              className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer"
            >
              {!isPlaying ? (
                <div className="w-16 h-16 rounded-full bg-white/95 text-[#ff0000] flex items-center justify-center shadow-lg">
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                </div>
              ) : (
                <div className="flex items-end gap-1.5 h-10 px-4 py-2 rounded-lg bg-black/55">
                  {EQUALIZER_HEIGHTS.map((h, i) => (
                    <span
                      key={i}
                      className="w-1 rounded-full bg-[#20c691] transition-all duration-150"
                      style={{
                        height: `${Math.max(
                          20,
                          Math.round(h * (0.45 + 0.55 * Math.abs(Math.sin(currentTime * 5 + i))))
                        )}%`,
                        opacity: isMuted ? 0.45 : 0.95,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Unified Custom Top Bar + Bottom Control Deck (once started, both native & demo!) */}
          {hasStarted && !nativeError && !(previewEnded && !isPaid) && (
            <>
              {/* Top status strip inside player */}
              <div
                className={`absolute top-0 left-0 right-0 z-10 p-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent transition-opacity duration-200 pointer-events-none ${
                  showControls || !isPlaying ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span className="text-xs font-medium text-white/90 truncate max-w-[65%]">
                  {video.creator}
                </span>

                {!isPaid ? (
                  <span className="text-xs font-mono font-bold tabular-nums text-white bg-black/75 px-3 py-1 rounded-full whitespace-nowrap shrink-0">
                    {t.freePreviewLabel}: {previewLeft}s
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#20c691] bg-black/65 px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.unlocked}
                  </span>
                )}
              </div>

              {/* Bottom Custom Control Bar */}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-0 left-0 right-0 z-20 px-3 pt-6 pb-2.5 sm:px-4 sm:pb-3 bg-gradient-to-t from-black/92 via-black/65 to-transparent transition-opacity duration-200 ${
                  showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Seek Bar / Preview Progress */}
                <div className="mb-2">
                  {isPaid ? (
                    <input
                      type="range"
                      min={0}
                      max={effectiveDur}
                      step={0.5}
                      value={Math.min(currentTime, effectiveDur)}
                      onChange={handleSeek}
                      aria-label="Seek video"
                      className="w-full h-1.5 accent-[#ff0000] bg-white/30 rounded-full cursor-pointer"
                    />
                  ) : (
                    <div className="w-full h-1.5 bg-white/25 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#ff0000] transition-[width] duration-100"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Controls Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    {isPaid && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSkip(-10)}
                          aria-label="Rewind 10s"
                          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSkip(10)}
                          aria-label="Forward 10s"
                          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                      className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      {isMuted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    {/* Duration ONLY appears once user has pressed Play */}
                    <span className="text-[11px] sm:text-xs font-mono tabular-nums text-white/95 ml-1 whitespace-nowrap">
                      {formatTime(currentTime)}
                      {videoDuration > 0 ? ` / ${formatTime(videoDuration)}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => onOpenPay(false)}
                        style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                        className="px-3 py-1.5 rounded-full text-white text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        {t.unlockFull}
                      </button>
                    )}

                    {isPaid && (
                      <button
                        type="button"
                        onClick={cycleSpeed}
                        aria-label="Playback speed"
                        className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-mono font-bold tabular-nums cursor-pointer"
                      >
                        {playbackRate}x
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsPopupPlayer((p) => !p)}
                      aria-label="Pop-up theater player"
                      title="Pop-up Player"
                      className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Expand className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      aria-label="Fullscreen"
                      title="Fullscreen"
                      className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isFullscreen ? (
                        <Minimize className="w-4 h-4" />
                      ) : (
                        <Maximize className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Error state */}
          {nativeError && !(previewEnded && !isPaid) && (
            <div className="absolute inset-0 z-10 bg-black/85 flex flex-col items-center justify-center text-center p-6 text-white">
              <p className="text-sm font-bold mb-1">{t.videoFailed}</p>
              <button
                type="button"
                onClick={handleStartPlay}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="mt-3 px-5 py-2 rounded-full text-xs font-bold text-white cursor-pointer"
              >
                {t.tryAgain}
              </button>
            </div>
          )}

          {/* Initial Poster Play Trigger — NO duration shown until user presses play */}
          {!hasStarted && !(previewEnded && !isPaid) && (
            <button
              type="button"
              onClick={handleStartPlay}
              aria-label={video.title}
              className="absolute inset-0 w-full h-full flex flex-col items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27aa4c]"
            >
              <span className="w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-white/95 text-[#ff0000] flex items-center justify-center shadow-xl transition-transform duration-150 group-hover:scale-105">
                <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" />
              </span>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-black/75 text-xs font-semibold text-white whitespace-nowrap">
                {isPaid
                  ? t.playFullVideo
                  : freePreviewEnabled
                  ? `${t.freePreviewLabel} ${freePreviewSeconds}s`
                  : t.payToWatchFull}
              </span>
            </button>
          )}

          {/* Paywall Gate Overlay */}
          {previewEnded && !isPaid && (
            <div className="absolute inset-0 z-20 bg-black/84 flex flex-col items-center justify-center text-center p-5 text-white">
              <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mb-3">
                <Lock className="w-6 h-6 text-white" />
              </div>
              <h2 className="font-display text-xl md:text-2xl font-bold">{t.videoLocked}</h2>
              <p className="text-sm text-white/85 mt-1.5 max-w-sm">{t.payToWatchFull}</p>
              <button
                type="button"
                onClick={() => onOpenPay(true)}
                style={{ background: 'linear-gradient(135deg, #27aa4c, #20c691)' }}
                className="mt-4 px-8 py-3 rounded-full text-white font-bold text-sm cursor-pointer whitespace-nowrap shadow-lg hover:opacity-95 transition-opacity"
              >
                {t.payNow}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
