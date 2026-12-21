import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  Play,
  Pause,
  Volume2,
  Volume1,
  VolumeX,
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
  Lock,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type { PlaybackPayload, PublicCourseVideo } from '../types/app';
import { formatLessonBadge, formatPlaybackTime } from '../utils/course';

interface VideoPlayerModalProps {
  playback: PlaybackPayload | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onSelectLesson: (video: PublicCourseVideo) => void;
  onChangeQuality: (quality: string) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function VideoPlayerModal({
  playback,
  loading,
  error,
  onClose,
  onSelectLesson,
  onChangeQuality,
}: VideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [hudText, setHudText] = useState<string | null>(null);

  const showHud = (text: string) => {
    setHudText(text);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudText(null), 1100);
  };

  useEffect(() => {
    setMediaError(null);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [playback?.streamUrl]);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted || volume === 0;
    }
  }, [volume, muted]);

  const handleVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(1, Number(nextVal.toFixed(2))));
    setVolume(clamped);
    if (clamped === 0) {
      setMuted(true);
      showHud('Volume 0% (Muted)');
    } else {
      setMuted(false);
      showHud(`Volume ${Math.round(clamped * 100)}%`);
    }
    const el = videoRef.current;
    if (el) {
      el.volume = clamped;
      el.muted = clamped === 0;
    }
  };

  const handleSpeedChange = (nextSpeed: number) => {
    const clamped = Math.max(0.5, Math.min(2, nextSpeed));
    setSpeed(clamped);
    if (videoRef.current) {
      videoRef.current.playbackRate = clamped;
    }
    showHud(`Speed ${clamped}x`);
  };

  useEffect(() => {
    if (!playback && !loading && !error) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isFormControl =
        target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');

      const key = e.key.toLowerCase();
      if (
        key === 'f12' ||
        ((e.ctrlKey || e.metaKey) && (key === 's' || key === 'u' || key === 'p')) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (isFormControl || !playback) return;
      const el = videoRef.current;
      if (!el) return;

      if (key === ' ' || key === 'k') {
        e.preventDefault();
        if (el.paused) el.play().catch(() => {});
        else el.pause();
      } else if (key === 'arrowup') {
        e.preventDefault();
        handleVolumeChange(el.muted ? 0.1 : Math.min(1, el.volume + 0.1));
      } else if (key === 'arrowdown') {
        e.preventDefault();
        handleVolumeChange(Math.max(0, el.volume - 0.1));
      } else if (key === 'm') {
        e.preventDefault();
        const nextMuted = !el.muted;
        el.muted = nextMuted;
        setMuted(nextMuted);
        showHud(nextMuted ? 'Muted' : `Volume ${Math.round((el.volume || 1) * 100)}%`);
      } else if (key === 'arrowright') {
        e.preventDefault();
        if (Number.isFinite(el.duration) && el.duration > 0) {
          el.currentTime = Math.min(el.duration, el.currentTime + 5);
          showHud('+5s');
        }
      } else if (key === 'arrowleft') {
        e.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 5);
        showHud('-5s');
      } else if (key === 'f') {
        e.preventDefault();
        if (!document.fullscreenElement) containerRef.current?.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [playback, loading, error]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.muted || el.volume === 0) {
      const restore = volume > 0 ? volume : 0.8;
      el.volume = restore;
      el.muted = false;
      setVolume(restore);
      setMuted(false);
      showHud(`Volume ${Math.round(restore * 100)}%`);
    } else {
      el.muted = true;
      setMuted(true);
      showHud('Muted');
    }
  };

  const toggleFullscreen = () => {
    const node = containerRef.current;
    if (!node) return;
    if (!document.fullscreenElement) {
      node.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleSeek = (value: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(duration) || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, value));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const isOpen = Boolean(playback || loading || error);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="player-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 bg-[#070512] flex flex-col overflow-y-auto"
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Top player header */}
          <div className="shrink-0 px-4 sm:px-8 h-16 bg-[#100B22] border-b border-[#231A40] flex items-center justify-between gap-4">
            <div className="min-w-0">
              {playback?.video && (
                <>
                  <p className="text-[11px] font-mono text-[#9B82FF] tabular-nums">
                    {formatLessonBadge(playback.video)}
                  </p>
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">
                    {playback.video.title}
                  </h2>
                </>
              )}
              {loading && !playback && (
                <p className="text-sm font-semibold text-white">Preparing protected stream...</p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close video player"
              className="inline-flex items-center gap-2 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] hover:border-[#7C5CFF] text-white text-xs sm:text-sm font-semibold px-4 py-2 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              Close
            </button>
          </div>

          {/* Main stage */}
          <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8">
            <div className="w-full max-w-5xl">
              {loading ? (
                <div className="aspect-video w-full rounded-2xl bg-[#100B22] border border-[#231A40] flex flex-col items-center justify-center">
                  <Loader2 className="w-8 h-8 text-[#7C5CFF] animate-spin mb-3" />
                  <p className="text-sm text-[#A39CB8]">Verifying account access &amp; signing playback URL...</p>
                </div>
              ) : error ? (
                <div className="aspect-video w-full rounded-2xl bg-[#100B22] border border-[#231A40] flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-12 h-12 rounded-full bg-[#2A1525] text-[#FF4D6A] flex items-center justify-center mb-4">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-white">Playback Unavailable</h3>
                  <p className="mt-2 text-sm text-[#A39CB8] max-w-md">{error}</p>
                </div>
              ) : playback ? (
                <>
                  <div
                    ref={containerRef}
                    onContextMenu={(e) => e.preventDefault()}
                    onDragStart={(e) => e.preventDefault()}
                    className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#231A40] select-none"
                  >
                    <video
                      ref={videoRef}
                      src={playback.isExternalStream && playback.externalUrl ? playback.externalUrl : playback.streamUrl}
                      poster={playback.video.thumbnailUrl || undefined}
                      controlsList="nodownload noplaybackrate noremoteplayback"
                      disablePictureInPicture
                      disableRemotePlayback
                      draggable={false}
                      playsInline
                      preload="metadata"
                      onContextMenu={(e) => e.preventDefault()}
                      onDragStart={(e) => e.preventDefault()}
                      onClick={togglePlay}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      onLoadedMetadata={(e) => {
                        setDuration(e.currentTarget.duration || 0);
                        e.currentTarget.playbackRate = speed;
                        e.currentTarget.volume = volume;
                        e.currentTarget.muted = muted || volume === 0;
                      }}
                      onError={() =>
                        setMediaError('Unable to load the video stream. Your access token may have expired or this device was blocked.')
                      }
                      className="w-full h-full object-contain bg-black cursor-pointer"
                    />

                    {/* Subtle dynamic email + device watermark to deter recording/sharing */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-0 overflow-hidden"
                    >
                      <span className="inline-block font-mono text-xs sm:text-sm text-white/30 bg-[#070512]/35 px-2.5 py-1 rounded animate-watermark-drift">
                        {playback.watermarkEmail}
                        {playback.watermarkDevice ? ` · ${playback.watermarkDevice}` : ''}
                      </span>
                    </div>

                    {/* Brief live HUD feedback for volume/speed/seek changes */}
                    {hudText && (
                      <div
                        aria-live="polite"
                        className="pointer-events-none absolute top-4 right-4 bg-[#070512]/90 border border-[#7C5CFF]/60 text-white font-mono text-xs font-semibold px-3 py-1.5 rounded-full"
                      >
                        {hudText}
                      </div>
                    )}

                    {mediaError && (
                      <div className="absolute inset-0 bg-[#070512]/95 flex flex-col items-center justify-center p-6 text-center">
                        <Lock className="w-8 h-8 text-[#FF4D6A] mb-3" />
                        <p className="text-sm font-semibold text-white">{mediaError}</p>
                      </div>
                    )}

                    {/* Custom control bar */}
                    <div className="absolute inset-x-0 bottom-0 bg-[#070512]/92 border-t border-[#231A40] px-4 py-3 flex flex-col gap-2.5">
                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={0.1}
                        value={currentTime}
                        onChange={(e) => handleSeek(Number.parseFloat(e.target.value))}
                        aria-label="Seek video timeline"
                        className="w-full accent-[#7C5CFF] h-1.5 cursor-pointer"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={togglePlay}
                            aria-label={playing ? 'Pause video' : 'Play video'}
                            className="w-9 h-9 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={toggleMute}
                              aria-label={muted || volume === 0 ? 'Unmute video' : 'Mute video'}
                              className="w-8 h-8 rounded-full bg-[#100B22] border border-[#231A40] hover:border-[#7C5CFF] text-[#A39CB8] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            >
                              {muted || volume === 0 ? (
                                <VolumeX className="w-4 h-4 text-[#FF4D6A]" />
                              ) : volume < 0.5 ? (
                                <Volume1 className="w-4 h-4" />
                              ) : (
                                <Volume2 className="w-4 h-4" />
                              )}
                            </button>

                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={muted ? 0 : volume}
                              onChange={(e) => handleVolumeChange(Number.parseFloat(e.target.value))}
                              aria-label="Volume control"
                              className="w-20 sm:w-24 accent-[#7C5CFF] h-1.5 cursor-pointer"
                            />

                            <span className="hidden sm:inline text-[11px] font-mono text-[#A39CB8] tabular-nums w-9">
                              {muted ? '0%' : `${Math.round(volume * 100)}%`}
                            </span>
                          </div>

                          <span className="text-xs font-mono text-[#A39CB8] tabular-nums">
                            {formatPlaybackTime(currentTime)} / {formatPlaybackTime(duration)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3">
                          {/* Playback speed */}
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#A39CB8]">
                            <span className="hidden md:inline">Speed</span>
                            <select
                              aria-label="Playback speed"
                              value={speed}
                              onChange={(e) => handleSpeedChange(Number.parseFloat(e.target.value))}
                              className="rounded-lg bg-[#100B22] border border-[#231A40] text-white text-xs font-mono px-2.5 py-1.5 outline-none focus:border-[#7C5CFF] cursor-pointer"
                            >
                              {SPEED_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}x
                                </option>
                              ))}
                            </select>
                          </label>

                          {/* Quality selector */}
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#A39CB8]">
                            <span className="hidden md:inline">Quality</span>
                            <select
                              aria-label="Streaming quality"
                              value={playback.activeQuality}
                              onChange={(e) => onChangeQuality(e.target.value)}
                              className="rounded-lg bg-[#100B22] border border-[#231A40] text-white text-xs font-medium px-2.5 py-1.5 outline-none focus:border-[#7C5CFF] cursor-pointer"
                            >
                              {playback.qualities.map((q) => (
                                <option key={q} value={q}>
                                  {q}
                                </option>
                              ))}
                            </select>
                          </label>

                          <button
                            type="button"
                            onClick={toggleFullscreen}
                            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                            className="w-8 h-8 rounded-full bg-[#100B22] border border-[#231A40] hover:border-[#7C5CFF] text-[#A39CB8] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {fullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Description & Previous / Next Lesson Controls */}
                  <div className="mt-6 bg-[#100B22] border border-[#231A40] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="min-w-0">
                      <p className="text-sm text-[#A39CB8] leading-relaxed">{playback.video.description}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        disabled={!playback.prevVideo || !playback.prevVideo.isUnlocked}
                        onClick={() => playback.prevVideo && onSelectLesson(playback.prevVideo)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#16102E] hover:bg-[#1E163D] disabled:opacity-40 disabled:cursor-not-allowed border border-[#231A40] text-white text-xs font-semibold px-4 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Previous
                      </button>

                      <button
                        type="button"
                        disabled={!playback.nextVideo || !playback.nextVideo.isUnlocked}
                        onClick={() => playback.nextVideo && onSelectLesson(playback.nextVideo)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold px-4 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Next Lesson
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
