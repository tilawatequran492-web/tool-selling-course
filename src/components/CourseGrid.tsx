import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Play, CheckCircle2, Layers, Sparkles } from 'lucide-react';
import type { PublicCourseVideo } from '../types/app';
import { formatLessonBadge } from '../utils/course';

interface CourseGridProps {
  videos: PublicCourseVideo[];
  loading: boolean;
  onSelectVideo: (video: PublicCourseVideo) => void;
}

function LessonCard({
  video,
  index,
  onSelect,
}: {
  video: PublicCourseVideo;
  index: number;
  onSelect: (video: PublicCourseVideo) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [shaking, setShaking] = useState(false);
  const badgeLabel = formatLessonBadge(video);
  const isExtra = video.category === 'extra';

  const handleClick = () => {
    if (!video.isUnlocked) {
      setShaking(false);
      window.requestAnimationFrame(() => {
        setShaking(true);
        window.setTimeout(() => setShaking(false), 600);
      });
    }
    onSelect(video);
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.06, 0.3), ease: [0.16, 1, 0.3, 1] }}
    >
      <button
        type="button"
        onClick={handleClick}
        aria-label={`${badgeLabel}: ${video.title} (${video.isUnlocked ? 'Unlocked' : 'Locked'})`}
        className="group w-full h-full text-left bg-[#100B22] hover:bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]"
      >
        {/* 16:9 thumbnail frame */}
        <div className="relative aspect-video w-full bg-[#070512] overflow-hidden border-b border-[#231A40]">
          {video.thumbnailUrl && !imgFailed ? (
            <img
              src={video.thumbnailUrl}
              alt={`${video.title} thumbnail`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full bg-[#0C081C] flex items-center justify-center relative">
              <svg
                aria-hidden="true"
                className="w-full h-full absolute inset-0 opacity-40"
                viewBox="0 0 400 225"
                fill="none"
              >
                <defs>
                  <pattern id={`grid-${video.id}`} width="28" height="28" patternUnits="userSpaceOnUse">
                    <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#231A40" strokeWidth="1" />
                  </pattern>
                </defs>
                <rect width="400" height="225" fill={`url(#grid-${video.id})`} />
                <circle cx="200" cy="112" r="76" stroke="#231A40" strokeWidth="1.5" />
                <circle cx="200" cy="112" r="52" stroke="#7C5CFF" strokeWidth="1.5" strokeDasharray="6 6" />
                <circle cx="200" cy="112" r="32" stroke="#9B82FF" strokeWidth="1" opacity="0.6" />
                <path d="M 60 112 L 124 112 M 276 112 L 340 112" stroke="#231A40" strokeWidth="1.5" />
              </svg>
            </div>
          )}

          {/* Subtle dark bottom scrim for crisp badge readability */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#070512]/80 via-transparent to-[#070512]/30" />

          {/* Top-left day/video or extra class badge */}
          <span
            className={`absolute top-3 left-3 font-mono text-[11px] font-medium px-2.5 py-1 rounded-md tabular-nums ${
              isExtra
                ? 'bg-[#201447] border border-[#7C5CFF]/60 text-[#D4C9FF]'
                : 'bg-[#070512] border border-[#231A40] text-[#FFFFFF]'
            }`}
          >
            {badgeLabel}
          </span>

          {/* Top-right lock/unlock state indicator */}
          {video.isUnlocked ? (
            <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 bg-[#0D2618] border border-[#22C55E]/35 text-[#22C55E] text-[11px] font-semibold px-2.5 py-1 rounded-md">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Unlocked
            </span>
          ) : (
            <span
              className={`absolute top-3 right-3 inline-flex items-center gap-1.5 bg-[#2A1525] border border-[#FF4D6A]/35 text-[#FF4D6A] text-[11px] font-semibold px-2.5 py-1 rounded-md ${
                shaking ? 'animate-lock-shake' : ''
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Locked
            </span>
          )}

          {/* Bottom-right duration */}
          <span className="absolute bottom-3 right-3 bg-[#070512] border border-[#231A40] text-[#A39CB8] font-mono text-[11px] px-2 py-0.5 rounded tabular-nums">
            {video.duration}
          </span>

          {/* Center play / lock cue on hover */}
          <div className="absolute inset-0 flex items-center justify-center">
            {video.isUnlocked ? (
              <span className="w-12 h-12 rounded-full bg-[#7C5CFF] text-white flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </span>
            ) : (
              <span
                className={`w-12 h-12 rounded-full bg-[#100B22] border border-[#231A40] group-hover:border-[#FF4D6A] text-[#FF4D6A] flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
                  shaking ? 'animate-lock-shake' : ''
                }`}
              >
                <Lock className="w-5 h-5" />
              </span>
            )}
          </div>
        </div>

        {/* Content body */}
        <div className="p-5 flex-1 flex flex-col">
          <h3 className="text-base sm:text-lg font-bold text-white leading-snug tracking-tight group-hover:text-[#9B82FF] transition-colors">
            {video.title}
          </h3>
          <p className="mt-2 text-sm text-[#A39CB8] leading-relaxed line-clamp-2 flex-1">
            {video.description}
          </p>
          <div className="mt-4 pt-3 border-t border-[#231A40] flex items-center justify-between text-xs text-[#A39CB8]">
            <span>{video.resolutionLabel}</span>
            <span className={video.isUnlocked ? 'text-[#22C55E] font-semibold' : 'text-[#A39CB8]'}>
              {video.isUnlocked ? (video.hasVideo ? 'Watch now' : 'Video uploading soon') : 'Login to unlock'}
            </span>
          </div>
        </div>
      </button>
    </motion.article>
  );
}

export function CourseGrid({ videos, loading, onSelectVideo }: CourseGridProps) {
  const dailyVideos = videos.filter((v) => v.category !== 'extra');
  const extraVideos = videos.filter((v) => v.category === 'extra');

  return (
    <section id="course" className="py-12 sm:py-16 px-4 sm:px-6 border-t border-[#231A40] scroll-mt-20">
      <div className="mx-auto max-w-6xl space-y-16">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#9B82FF] mb-2">
                All Lessons
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                Course <span className="text-[#7C5CFF]">videos</span>
              </h2>
            </div>
            <p className="text-sm text-[#A39CB8] max-w-sm">
              All videos are locked by default. Log in with an admin-approved email code to unlock and watch them.
            </p>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="bg-[#100B22] border border-[#231A40] rounded-2xl overflow-hidden animate-pulse">
                  <div className="aspect-video bg-[#16102E]" />
                  <div className="p-5 space-y-3">
                    <div className="h-5 bg-[#16102E] rounded w-3/4" />
                    <div className="h-4 bg-[#16102E] rounded w-full" />
                    <div className="h-4 bg-[#16102E] rounded w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : videos.length === 0 ? (
            <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-12 text-center">
              <Layers className="w-10 h-10 text-[#9B82FF] mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white">No videos uploaded yet</h3>
              <p className="mt-1.5 text-sm text-[#A39CB8] max-w-md mx-auto">
                Real course videos and extra classes will appear here as soon as they are uploaded.
              </p>
            </div>
          ) : dailyVideos.length === 0 ? (
            <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-10 text-center">
              <Layers className="w-8 h-8 text-[#9B82FF] mx-auto mb-2.5" />
              <h3 className="text-base font-bold text-white">No daily lessons yet</h3>
              <p className="mt-1 text-xs text-[#A39CB8]">See extra classes &amp; demos below.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {dailyVideos.map((video, idx) => (
                <LessonCard key={video.id} video={video} index={idx} onSelect={onSelectVideo} />
              ))}
            </div>
          )}
        </div>

        {/* Separate Extra Classes & Demos Section */}
        {!loading && extraVideos.length > 0 && (
          <div className="pt-12 border-t border-[#231A40]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#9B82FF] mb-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  Bonus &amp; Special Sessions
                </p>
                <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  Extra Classes &amp; <span className="text-[#7C5CFF]">Demos</span>
                </h3>
              </div>
              <p className="text-sm text-[#A39CB8] max-w-sm">
                Separate extra classes, live recordings, and demo videos outside the daily schedule.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {extraVideos.map((video, idx) => (
                <LessonCard key={video.id} video={video} index={idx} onSelect={onSelectVideo} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
