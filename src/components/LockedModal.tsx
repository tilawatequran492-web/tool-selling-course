import { AnimatePresence, motion } from 'framer-motion';
import { Lock, X, ShieldCheck } from 'lucide-react';
import type { ClientUser, PublicCourseVideo } from '../types/app';
import { formatLessonBadge } from '../utils/course';

interface LockedModalProps {
  video: PublicCourseVideo | null;
  user: ClientUser | null;
  onClose: () => void;
  onOpenAuth: () => void;
}

export function LockedModal({ video, user, onClose, onOpenAuth }: LockedModalProps) {
  return (
    <AnimatePresence>
      {video && (
        <motion.div
          key="locked-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#070512]/92 flex items-center justify-center p-4"
        >
          <motion.div
            key="locked-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="locked-modal-title"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#100B22] border border-[#231A40] rounded-2xl p-6 sm:p-8 relative"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close locked modal"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] text-[#A39CB8] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-[#2A1525] border border-[#FF4D6A]/30 text-[#FF4D6A] flex items-center justify-center mb-5 animate-lock-shake">
              <Lock className="w-6 h-6" />
            </div>

            <p className="text-xs font-mono tracking-wide text-[#9B82FF] tabular-nums">
              {formatLessonBadge(video)}
            </p>
            <h2 id="locked-modal-title" className="mt-1.5 text-xl sm:text-2xl font-bold text-white tracking-tight">
              {video.title}
            </h2>

            <p className="mt-3 text-sm text-[#A39CB8] leading-relaxed">
              This video is locked. Only approved Google accounts can watch it.
            </p>

            {user && (
              <div className="mt-4 bg-[#16102E] border border-[#231A40] rounded-xl px-4 py-3 text-xs text-[#A39CB8]">
                Logged in as <span className="text-white font-semibold">{user.email}</span>. This email does not have access to this video yet.
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-5 py-3 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {user ? 'Try Another Google Account' : 'Continue with Google'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] text-white text-sm font-semibold px-5 py-3 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
