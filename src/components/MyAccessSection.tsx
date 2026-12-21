import { Lock, Play, ShieldCheck, Smartphone } from 'lucide-react';
import type { ClientUser, PublicCourseVideo } from '../types/app';
import { calculateUnlockProgress, formatLessonBadge } from '../utils/course';

interface MyAccessSectionProps {
  user: ClientUser | null;
  videos: PublicCourseVideo[];
  onOpenAuth: () => void;
  onSelectVideo: (video: PublicCourseVideo) => void;
}

export function MyAccessSection({ user, videos, onOpenAuth, onSelectVideo }: MyAccessSectionProps) {
  const progress = calculateUnlockProgress(videos);

  return (
    <section id="access" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-[#231A40] scroll-mt-20">
      <div className="mx-auto max-w-6xl">
        <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-6 sm:p-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-8 border-b border-[#231A40]">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#9B82FF] mb-2">
                My Access
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {user ? user.email : 'Check your course access'}
              </h2>
              <p className="mt-2 text-sm text-[#A39CB8] max-w-xl leading-relaxed">
                {user
                  ? user.isApproved
                    ? 'Your Google account is approved. Click any unlocked video below to start watching.'
                    : 'You are signed in, but no videos are unlocked for this Google email yet.'
                  : 'Sign in with your approved Google email to check your unlocked videos and device limit.'}
              </p>

              {user && typeof user.maxDevices === 'number' && (
                <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-mono text-[#9B82FF] tabular-nums">
                  <Smartphone className="w-3.5 h-3.5" />
                  Devices: {user.activeDeviceCount || 1} / {user.maxDevices}
                </p>
              )}
            </div>

            {!user ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-6 py-3 transition-colors cursor-pointer shrink-0 self-start lg:self-auto"
              >
                <ShieldCheck className="w-4 h-4" />
                Continue with Google
              </button>
            ) : (
              <div className="min-w-[220px]">
                <div className="flex items-center justify-between text-xs font-mono mb-2 tabular-nums">
                  <span className="text-[#A39CB8]">Unlocked</span>
                  <span className={progress.unlocked > 0 ? 'text-[#22C55E] font-semibold' : 'text-[#FF4D6A] font-semibold'}>
                    {progress.unlocked} / {progress.total} ({progress.percent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#070512] border border-[#231A40] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${progress.unlocked > 0 ? 'bg-[#22C55E]' : 'bg-[#FF4D6A]'}`}
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {videos.length === 0 ? (
            <div className="mt-6 rounded-xl bg-[#070512] border border-[#231A40] px-5 py-8 text-center">
              <p className="text-sm font-semibold text-white">No course videos uploaded yet</p>
              <p className="mt-1 text-xs text-[#A39CB8]">
                Once lessons or extra classes are added, their lock status will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
              {videos.map((video) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => onSelectVideo(video)}
                  className="w-full text-left bg-[#070512] hover:bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] rounded-xl px-4 py-3.5 flex items-center justify-between gap-4 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[#9B82FF] tabular-nums">
                      {formatLessonBadge(video)} · {video.duration}
                    </p>
                    <p className="text-sm font-semibold text-white truncate mt-0.5">{video.title}</p>
                  </div>

                  {video.isUnlocked ? (
                    <span className="inline-flex items-center gap-1.5 bg-[#0D2618] text-[#22C55E] text-xs font-semibold px-3 py-1.5 rounded-full shrink-0">
                      <Play className="w-3 h-3 fill-current" />
                      Watch
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 bg-[#2A1525] text-[#FF4D6A] text-xs font-semibold px-3 py-1.5 rounded-full shrink-0">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
