import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Mail, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react';
import { apiRequest, setClientMemoryToken } from '../lib/api';
import { getClientDeviceInfo } from '../lib/device';
import { isValidCourseEmail } from '../utils/course';
import type { ClientUser } from '../types/app';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: ClientUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAndClose = () => {
    setStep('email');
    setCode('');
    setPreviewCode(null);
    setError(null);
    onClose();
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = email.trim().toLowerCase();
    if (!isValidCourseEmail(normalized)) {
      setError('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{
        sent: boolean;
        email: string;
        deliveryMode: 'email' | 'preview';
        previewCode?: string;
      }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ email: normalized }),
      });
      setEmail(res.email);
      setPreviewCode(res.deliveryMode === 'preview' && res.previewCode ? res.previewCode : null);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    setBusy(true);
    try {
      const { deviceId, deviceLabel } = getClientDeviceInfo();
      const res = await apiRequest<{
        authenticated: boolean;
        sessionToken?: string;
        user: ClientUser;
      }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: cleanCode,
          deviceId,
          deviceLabel,
        }),
      });
      if (res.sessionToken) setClientMemoryToken(res.sessionToken);
      onAuthenticated(res.user);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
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
              {step === 'email' ? <Mail className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>

            <h2 id="auth-modal-title" className="text-2xl font-bold text-white tracking-tight">
              {step === 'email' ? 'Login with Email Code' : 'Enter Verification Code'}
            </h2>
            <p className="mt-2 text-sm text-[#A39CB8] leading-relaxed">
              {step === 'email'
                ? 'Only admin-approved emails can receive a 6-digit login code. Enter your email below.'
                : `Enter the 6-digit code sent for ${email}. Your session binds to this device.`}
            </p>

            {error && (
              <div role="alert" className="mt-4 bg-[#2A1525] border border-[#FF4D6A]/40 text-[#FF4D6A] rounded-xl px-4 py-3 text-xs font-medium leading-relaxed">
                {error}
              </div>
            )}

            {step === 'email' ? (
              <form onSubmit={handleRequestOtp} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="client-email-input" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                    Approved Email Address
                  </label>
                  <input
                    id="client-email-input"
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white placeholder-[#A39CB8]/50 px-4 py-3 text-sm outline-none transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-5 py-3.5 transition-colors cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  {busy ? 'Sending Code...' : 'Get Login Code'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
                {previewCode && (
                  <div className="bg-[#16102E] border border-[#7C5CFF]/40 rounded-xl px-4 py-3 text-xs text-[#A39CB8] leading-relaxed">
                    <p className="font-semibold text-[#9B82FF] mb-1">Your Login Code</p>
                    <p>
                      Email delivery is not configured yet. Tap your code{' '}
                      <button
                        type="button"
                        onClick={() => setCode(previewCode)}
                        className="font-mono text-white font-bold underline decoration-[#7C5CFF] cursor-pointer"
                      >
                        {previewCode}
                      </button>{' '}
                      to fill it in.
                    </p>
                  </div>
                )}

                <div>
                  <label htmlFor="client-otp-input" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                    6-Digit Verification Code
                  </label>
                  <input
                    id="client-otp-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white placeholder-[#A39CB8]/40 px-4 py-3 text-center font-mono text-xl tracking-[0.45em] outline-none transition-colors tabular-nums"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-5 py-3.5 transition-colors cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {busy ? 'Verifying...' : 'Verify & Sign In'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setCode('');
                    setPreviewCode(null);
                    setError(null);
                  }}
                  className="w-full text-xs text-[#A39CB8] hover:text-white py-1.5 transition-colors cursor-pointer"
                >
                  Use a different email address
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
