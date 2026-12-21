import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Loader2, ShieldCheck, ArrowRight } from 'lucide-react';
import { apiRequest, setClientMemoryToken } from '../lib/api';
import { getClientDeviceInfo } from '../lib/device';
import {
  formatFirebaseAuthError,
  getFirebaseAuthErrorCode,
  isRunningInIframe,
  signInWithGooglePopup,
  signInWithGoogleRedirect,
} from '../lib/firebase';
import { isValidCourseEmail } from '../utils/course';
import type { ClientUser } from '../types/app';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: ClientUser) => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path fill="#34A853" d="M3.5 7.4l3.2 2.4C7.6 7.9 9.6 6.4 12 6.4c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z" />
      <path fill="#FBBC05" d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.4-4l-3.2 2.5c1.6 3.1 4.8 5.2 8.6 5.2z" />
      <path fill="#4285F4" d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.2-1 2.2-2 2.9l2.9 2.4c1.7-1.6 2.8-4 2.8-7.6z" />
    </svg>
  );
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [emailHint, setEmailHint] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [redirectBusy, setRedirectBusy] = useState(false);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAndClose = () => {
    setError(null);
    setShowRedirectFallback(false);
    onClose();
  };

  const handleRedirectLogin = async () => {
    setError(null);
    const trimmed = emailHint.trim().toLowerCase();
    if (trimmed && !isValidCourseEmail(trimmed)) {
      setError('Please enter a valid Google email address, or leave it blank.');
      return;
    }
    setRedirectBusy(true);
    try {
      await signInWithGoogleRedirect(trimmed || undefined);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
      setRedirectBusy(false);
    }
  };

  const handleGoogleLogin = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setShowRedirectFallback(false);

    const trimmed = emailHint.trim().toLowerCase();
    if (trimmed && !isValidCourseEmail(trimmed)) {
      setError('Please enter a valid Google email address, or leave it blank.');
      return;
    }

    setGoogleBusy(true);
    try {
      const { idToken } = await signInWithGooglePopup(trimmed || undefined);
      const { deviceId, deviceLabel } = getClientDeviceInfo();
      const res = await apiRequest<{
        authenticated: boolean;
        sessionToken?: string;
        user: ClientUser;
      }>('/api/auth/firebase-login', {
        method: 'POST',
        body: JSON.stringify({ idToken, deviceId, deviceLabel }),
      });
      if (res.sessionToken) setClientMemoryToken(res.sessionToken);
      onAuthenticated(res.user);
      resetAndClose();
    } catch (err) {
      const code = getFirebaseAuthErrorCode(err);
      const popupBlocked =
        code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';

      if (popupBlocked && !isRunningInIframe()) {
        // Seamlessly switch to same-tab Google redirect on normal browser windows
        try {
          await signInWithGoogleRedirect(trimmed || undefined);
          return;
        } catch (redirErr) {
          setError(formatFirebaseAuthError(redirErr));
          setShowRedirectFallback(true);
          return;
        }
      }

      if (popupBlocked) {
        setShowRedirectFallback(true);
      }
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="auth-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={resetAndClose}
          className="fixed inset-0 z-50 bg-[#070512]/92 flex items-center justify-center p-4"
        >
          <motion.div
            key="auth-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#100B22] border border-[#231A40] rounded-2xl p-6 sm:p-8 relative"
          >
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Close sign in dialog"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] text-[#A39CB8] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-[#16102E] border border-[#231A40] text-[#9B82FF] flex items-center justify-center mb-5">
              <ShieldCheck className="w-5 h-5" />
            </div>

            <h2 id="auth-modal-title" className="text-2xl font-bold text-white tracking-tight">
              Continue with Google
            </h2>
            <p className="mt-2 text-sm text-[#A39CB8] leading-relaxed">
              Type your Google email (optional) and sign in with Google. Only approved accounts can watch unlocked videos, locked to your registered device(s).
            </p>

            {error && (
              <div role="alert" className="mt-4 bg-[#2A1525] border border-[#FF4D6A]/40 text-[#FF4D6A] rounded-xl px-4 py-3 text-xs font-medium leading-relaxed">
                {error}
              </div>
            )}

            <form onSubmit={handleGoogleLogin} className="mt-6 space-y-3.5">
              <div>
                <label htmlFor="client-email-hint" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                  Your Google Email (Optional)
                </label>
                <input
                  id="client-email-hint"
                  type="email"
                  value={emailHint}
                  onChange={(e) => setEmailHint(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white placeholder-[#A39CB8]/50 px-4 py-3 text-sm outline-none transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={googleBusy || redirectBusy}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-5 py-3.5 transition-colors cursor-pointer"
              >
                {googleBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleIcon />}
                {googleBusy ? 'Signing in with Google...' : 'Continue with Google'}
              </button>

              {showRedirectFallback && (
                <button
                  type="button"
                  disabled={googleBusy || redirectBusy}
                  onClick={handleRedirectLogin}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#7C5CFF]/60 disabled:opacity-60 text-white text-xs font-semibold px-5 py-3 transition-colors cursor-pointer"
                >
                  {redirectBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
                  {redirectBusy ? 'Redirecting to Google...' : 'Sign in in this tab (No Popup)'}
                </button>
              )}

              <p className="text-[11px] text-[#A39CB8] text-center leading-relaxed pt-1">
                Your Google account automatically binds to this device according to your access limit.
              </p>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
