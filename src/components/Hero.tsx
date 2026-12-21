import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, Play, Lock, Film, ShieldCheck, Smartphone, MonitorPlay } from 'lucide-react';
import type { ClientUser, PublicCourseVideo } from '../types/app';
import { formatLessonBadge } from '../utils/course';

interface HeroProps {
  user: ClientUser | null;
  totalLessons: number;
  unlockedCount: number;
  featuredVideo: PublicCourseVideo | null;
  onExploreCourse: () => void;
  onOpenAuth: () => void;
  onFeaturedClick: () => void;
}

export function Hero({
  user,
  totalLessons,
  unlockedCount,
  featuredVideo,
  onExploreCourse,
  onOpenAuth,
  onFeaturedClick,
}: HeroProps) {
  const [thumbError, setThumbError] = useState(false);
  const hasRealThumb = Boolean(featuredVideo?.thumbnailUrl && !thumbError);

  return (
    <section id="home" className="pt-8 pb-10 sm:pt-12 sm:pb-14 px-4 sm:px-6 scroll-mt-20">
      <div className="mx-auto max-w-5xl text-center">
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="text-xs sm:text-sm font-semibold tracking-wide text-[#9B82FF] mb-3.5"
        >
          Tool Selling Courses · HD &amp; 4K Streaming
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-4xl text-4xl sm:text-5xl md:text-[3.5rem] font-extrabold tracking-tight leading-[1.08] text-white"
          style={{ textWrap: 'balance' }}
        >
          Learn <span className="text-[#7C5CFF]">tool selling</span> with simple step-by-step videos.
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mt-4 max-w-xl text-base sm:text-lg text-[#A39CB8] leading-relaxed"
        >
          Watch easy, day-by-day lessons and extra classes made for beginners. Sign in with your approved Google account to unlock your videos.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="mt-7 flex flex-wrap items-center justify-center gap-4"
        >
          <button
            type="button"
            onClick={onExploreCourse}
            className="inline-flex items-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm sm:text-base font-semibold px-7 py-3 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B82FF]"
          >
            Watch Courses
            <ArrowDown className="w-4 h-4" />
          </button>

          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-full bg-[#100B22] hover:bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] text-white text-sm sm:text-base font-semibold px-7 py-3 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]"
            >
              Continue with Google
            </button>
          )}
        </motion.div>

        {/* Clean featured lesson card only when a real lesson exists; otherwise compact solid info strip so courses appear immediately on screen */}
        {featuredVideo ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mt-10 bg-[#100B22] border border-[#231A40] rounded-2xl p-3 sm:p-4 text-left"
          >
            <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#070512] border border-[#231A40]">
              {hasRealThumb ? (
                <img
                  src={featuredVideo.thumbnailUrl}
                  alt={featuredVideo.title}
                  referrerPolicy="no-referrer"
                  onError={() => setThumbError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#0D091D] text-[#A39CB8]">
                  <Film className="w-12 h-12 text-[#7C5CFF] mb-3" />
                  <span className="text-sm font-semibold text-white">{featuredVideo.title}</span>
                </div>
              )}

              <div className="hidden sm:block absolute inset-0 bg-gradient-to-t from-[#070512]/90 via-[#070512]/20 to-transparent" />

              <div className="hidden sm:flex absolute inset-x-0 bottom-0 p-7 items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-mono tracking-wide text-[#9B82FF] tabular-nums">
                    {formatLessonBadge(featuredVideo)} · {featuredVideo.duration}
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-white tracking-tight">
                    {featuredVideo.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={onFeaturedClick}
                  className="inline-flex items-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer shrink-0"
                >
                  {featuredVideo.isUnlocked ? (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      Watch Video
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      Locked
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex sm:hidden flex-col gap-3 pt-4 px-1">
              <div>
                <p className="text-xs font-mono tracking-wide text-[#9B82FF] tabular-nums">
                  {formatLessonBadge(featuredVideo)} · {featuredVideo.duration}
                </p>
                <h2 className="mt-1 text-lg font-bold text-white tracking-tight">
                  {featuredVideo.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={onFeaturedClick}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer w-full"
              >
                {featuredVideo.isUnlocked ? (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Watch Video
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    Locked
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 px-2 py-1 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#A39CB8]">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 tabular-nums">
                <span className="text-white font-semibold">{totalLessons} Videos</span>
                <span aria-hidden="true">·</span>
                <span>HD &amp; 4K Quality</span>
                <span aria-hidden="true">·</span>
                <span>Device Locked Access</span>
              </div>
              <div className="tabular-nums font-medium">
                {user ? (
                  <span className={unlockedCount > 0 ? 'text-[#22C55E]' : 'text-[#FF4D6A]'}>
                    {unlockedCount} of {totalLessons} unlocked for {user.email}
                  </span>
                ) : (
                  <span>Sign in with Google to check access</span>
                )}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mt-9 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left"
          >
            <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#16102E] border border-[#231A40] text-[#9B82FF] flex items-center justify-center shrink-0">
                <MonitorPlay className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">HD &amp; 4K Player</p>
                <p className="text-xs text-[#A39CB8]">Speed, volume &amp; quality controls</p>
              </div>
            </div>

            <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#16102E] border border-[#231A40] text-[#9B82FF] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Google Sign-In</p>
                <p className="text-xs text-[#A39CB8]">Approved email accounts only</p>
              </div>
            </div>

            <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-4 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#16102E] border border-[#231A40] text-[#9B82FF] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Device Lock</p>
                <p className="text-xs text-[#A39CB8]">Protected against sharing</p>
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
