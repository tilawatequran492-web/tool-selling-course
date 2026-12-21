import { useCallback, useEffect, useState, type FormEvent, type DragEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  Film,
  Users,
  Settings,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Upload,
  Lock,
  Unlock,
  Search,
  LogOut,
  ChevronDown,
  ChevronUp,
  Loader2,
  Check,
  Pencil,
  X,
  Smartphone,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest, setAdminMemoryToken } from '../lib/api';
import type {
  AdminClientRecord,
  AdminOverviewResponse,
  AdminVideoRecord,
  DevicePolicy,
  VideoCategory,
} from '../types/app';
import { filterClientsByQueryAndStatus, formatLessonBadge, isValidCourseEmail } from '../utils/course';

type AdminTab = 'videos' | 'clients' | 'security';

interface VideoFormState {
  id?: string;
  category: VideoCategory;
  customLabel: string;
  dayNumber: number;
  videoNumber: number;
  title: string;
  description: string;
  duration: string;
  resolutionLabel: '1080p HD' | '4K UHD';
  thumbnailUrl: string;
  externalUrl: string;
  isPublished: boolean;
}

const EMPTY_VIDEO_FORM: VideoFormState = {
  category: 'daily',
  customLabel: '',
  dayNumber: 1,
  videoNumber: 1,
  title: '',
  description: '',
  duration: '18:00',
  resolutionLabel: '4K UHD',
  thumbnailUrl: '',
  externalUrl: '',
  isPublished: true,
};

function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 shrink-0 ${
        checked ? 'bg-[#22C55E] border-[#22C55E]' : 'bg-[#070512] border-[#231A40]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function AdminPanel({ onExitToSite }: { onExitToSite: () => void }) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envOverride, setEnvOverride] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  // Auth form states
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard states
  const [activeTab, setActiveTab] = useState<AdminTab>('videos');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Video manager states
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [videoForm, setVideoForm] = useState<VideoFormState>(EMPTY_VIDEO_FORM);
  const [videoBusy, setVideoBusy] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  // Client manager states
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientGlobal, setNewClientGlobal] = useState(false);
  const [newClientMaxDevices, setNewClientMaxDevices] = useState(1);
  const [newClientDevicePolicy, setNewClientDevicePolicy] = useState<DevicePolicy>('replace_old');
  const [clientBusy, setClientBusy] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [clientFilter, setClientFilter] = useState<'all' | 'unlocked' | 'locked' | 'active'>('all');
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);

  // Security password change states
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmNextPw, setConfirmNextPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const flash = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await apiRequest<{
        needsSetup: boolean;
        envOverride: boolean;
        authenticated: boolean;
      }>('/api/admin/status', { scope: 'admin' });
      setNeedsSetup(res.needsSetup);
      setEnvOverride(res.envOverride);
      setAuthenticated(res.authenticated);
    } catch {
      setAuthenticated(false);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const data = await apiRequest<AdminOverviewResponse>('/api/admin/overview', { scope: 'admin' });
      setOverview(data);
      setEnvOverride(data.envOverride);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        setAuthenticated(false);
        setAdminMemoryToken(null);
      } else {
        flash('err', err instanceof Error ? err.message : 'Failed to load dashboard data.');
      }
    } finally {
      setOverviewLoading(false);
    }
  }, [flash]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (authenticated) {
      loadOverview();
    }
  }, [authenticated, loadOverview]);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 8) {
      setAuthError('Master password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ configured: boolean; authenticated: boolean; sessionToken?: string }>(
        '/api/admin/setup',
        {
          scope: 'admin',
          method: 'POST',
          body: JSON.stringify({ password, confirmPassword }),
        }
      );
      if (res.sessionToken) setAdminMemoryToken(res.sessionToken);
      setNeedsSetup(false);
      setAuthenticated(true);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ authenticated: boolean; sessionToken?: string }>('/api/admin/login', {
        scope: 'admin',
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      if (res.sessionToken) setAdminMemoryToken(res.sessionToken);
      setAuthenticated(true);
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await apiRequest('/api/admin/logout', { scope: 'admin', method: 'POST' }).catch(() => {});
    setAdminMemoryToken(null);
    setAuthenticated(false);
    setOverview(null);
  };

  const openCreateVideo = (category: VideoCategory = 'daily') => {
    const dailyCount = (overview?.videos || []).filter((v) => v.category !== 'extra').length;
    const nextIdx = dailyCount + 1;
    setVideoForm({
      ...EMPTY_VIDEO_FORM,
      category,
      customLabel: category === 'extra' ? 'Extra Class' : '',
      dayNumber: nextIdx,
      videoNumber: nextIdx,
    });
    setShowVideoModal(true);
  };

  const openEditVideo = (video: AdminVideoRecord) => {
    setVideoForm({
      id: video.id,
      category: video.category === 'extra' ? 'extra' : 'daily',
      customLabel: video.customLabel || '',
      dayNumber: video.dayNumber,
      videoNumber: video.videoNumber,
      title: video.title,
      description: video.description,
      duration: video.duration,
      resolutionLabel: video.resolutionLabel,
      thumbnailUrl: video.thumbnailUrl,
      externalUrl: video.videoAssetType === 'external' ? video.videoAssetId : '',
      isPublished: video.isPublished,
    });
    setShowVideoModal(true);
  };

  const handleSaveVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoForm.title.trim()) {
      flash('err', 'Lesson title is required.');
      return;
    }
    setVideoBusy(true);
    try {
      if (videoForm.id) {
        await apiRequest(`/api/admin/videos/${videoForm.id}`, {
          scope: 'admin',
          method: 'PUT',
          body: JSON.stringify(videoForm),
        });
        flash('ok', 'Lesson updated successfully.');
      } else {
        await apiRequest('/api/admin/videos', {
          scope: 'admin',
          method: 'POST',
          body: JSON.stringify(videoForm),
        });
        flash('ok', 'New lesson added.');
      }
      setShowVideoModal(false);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save lesson.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    try {
      await apiRequest(`/api/admin/videos/${videoId}`, { scope: 'admin', method: 'DELETE' });
      flash('ok', 'Lesson deleted.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not delete lesson.');
    }
  };

  const handleTogglePublish = async (video: AdminVideoRecord) => {
    try {
      await apiRequest(`/api/admin/videos/${video.id}`, {
        scope: 'admin',
        method: 'PUT',
        body: JSON.stringify({ isPublished: !video.isPublished }),
      });
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update visibility.');
    }
  };

  const commitReorder = async (orderedVideos: AdminVideoRecord[]) => {
    const orderedIds = orderedVideos.map((v) => v.id);
    if (overview) {
      setOverview({ ...overview, videos: orderedVideos.map((v, i) => ({ ...v, sortOrder: i })) });
    }
    try {
      await apiRequest('/api/admin/videos/reorder', {
        scope: 'admin',
        method: 'POST',
        body: JSON.stringify({ orderedIds }),
      });
      flash('ok', 'Lesson order saved.');
    } catch {
      await loadOverview();
    }
  };

  const moveVideo = (index: number, delta: -1 | 1) => {
    if (!overview) return;
    const target = index + delta;
    if (target < 0 || target >= overview.videos.length) return;
    const next = [...overview.videos];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    commitReorder(next);
  };

  const handleDropVideo = (targetId: string, e: DragEvent) => {
    e.preventDefault();
    if (!overview || !draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const next = [...overview.videos];
    const fromIdx = next.findIndex((v) => v.id === draggingId);
    const toIdx = next.findIndex((v) => v.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setDraggingId(null);
    commitReorder(next);
  };

  const handleThumbnailUpload = async (videoId: string, file: File) => {
    setUploadingId(`thumb:${videoId}`);
    try {
      const fd = new FormData();
      fd.append('thumbnail', file);
      await apiRequest(`/api/admin/videos/${videoId}/upload-thumbnail`, {
        scope: 'admin',
        method: 'POST',
        body: fd,
      });
      flash('ok', 'Thumbnail uploaded.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Thumbnail upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleVideoFileUpload = async (videoId: string, file: File) => {
    setUploadingId(`vid:${videoId}`);
    try {
      const fd = new FormData();
      fd.append('video', file);
      await apiRequest(`/api/admin/videos/${videoId}/upload-video`, {
        scope: 'admin',
        method: 'POST',
        body: fd,
      });
      flash('ok', 'Video file uploaded and bound to protected streaming.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Video upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleAddClient = async (e: FormEvent) => {
    e.preventDefault();
    const email = newClientEmail.trim().toLowerCase();
    if (!isValidCourseEmail(email)) {
      flash('err', 'Please enter a valid client email address.');
      return;
    }
    setClientBusy(true);
    try {
      await apiRequest('/api/admin/clients', {
        scope: 'admin',
        method: 'POST',
        body: JSON.stringify({
          email,
          isGloballyUnlocked: newClientGlobal,
          maxDevices: newClientMaxDevices,
          devicePolicy: newClientDevicePolicy,
        }),
      });
      setNewClientEmail('');
      setNewClientGlobal(false);
      setNewClientMaxDevices(1);
      setNewClientDevicePolicy('replace_old');
      flash('ok', `Added ${email}.`);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Could not add client email.');
    } finally {
      setClientBusy(false);
    }
  };

  const handleToggleClientGlobal = async (client: AdminClientRecord) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, {
        scope: 'admin',
        method: 'PATCH',
        body: JSON.stringify({ isGloballyUnlocked: !client.isGloballyUnlocked }),
      });
      flash('ok', !client.isGloballyUnlocked ? `Full course unlocked for ${client.email}.` : `Full course revoked for ${client.email}.`);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update client access.');
    }
  };

  const handleUpdateClientDeviceSettings = async (
    client: AdminClientRecord,
    patch: { maxDevices?: number; devicePolicy?: DevicePolicy }
  ) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, {
        scope: 'admin',
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      flash('ok', `Updated device settings for ${client.email}.`);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update device settings.');
    }
  };

  const handleToggleClientDevice = async (client: AdminClientRecord, deviceId: string, blocked: boolean) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, {
        scope: 'admin',
        method: 'PATCH',
        body: JSON.stringify({ deviceToggle: { deviceId, blocked } }),
      });
      flash('ok', blocked ? 'Device blocked and logged out.' : 'Device unblocked.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update device status.');
    }
  };

  const handleResetClientDevices = async (client: AdminClientRecord) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, {
        scope: 'admin',
        method: 'PATCH',
        body: JSON.stringify({ resetDevices: true }),
      });
      flash('ok', `Cleared all registered devices for ${client.email}.`);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to reset devices.');
    }
  };

  const handleToggleClientVideo = async (client: AdminClientRecord, videoId: string, currentlyUnlocked: boolean) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, {
        scope: 'admin',
        method: 'PATCH',
        body: JSON.stringify({ videoToggle: { videoId, isUnlocked: !currentlyUnlocked } }),
      });
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to update lesson access.');
    }
  };

  const handleDeleteClient = async (client: AdminClientRecord) => {
    try {
      await apiRequest(`/api/admin/clients/${client.id}`, { scope: 'admin', method: 'DELETE' });
      flash('ok', `Revoked and removed ${client.email}.`);
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to remove client.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (nextPw.length < 8) {
      flash('err', 'New password must be at least 8 characters long.');
      return;
    }
    if (nextPw !== confirmNextPw) {
      flash('err', 'New passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      const res = await apiRequest<{ updated: boolean; sessionToken?: string }>('/api/admin/password', {
        scope: 'admin',
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPw,
          newPassword: nextPw,
          confirmPassword: confirmNextPw,
        }),
      });
      if (res.sessionToken) setAdminMemoryToken(res.sessionToken);
      setCurrentPw('');
      setNextPw('');
      setConfirmNextPw('');
      flash('ok', 'Master password updated and older sessions revoked.');
      await loadOverview();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setPwBusy(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#070512] text-white flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-[#7C5CFF] animate-spin" />
      </div>
    );
  }

  // First-run setup or login gate
  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#070512] text-white flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md bg-[#100B22] border border-[#231A40] rounded-2xl p-7 sm:p-8"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#16102E] border border-[#231A40] text-[#9B82FF] flex items-center justify-center mb-5">
            <ShieldCheck className="w-6 h-6" />
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            {needsSetup ? 'Create Admin Password' : 'Admin Login'}
          </h1>
          <p className="mt-2 text-sm text-[#A39CB8] leading-relaxed">
            {needsSetup
              ? 'First-time setup. Pick a strong password to protect your Tool Selling Courses admin panel.'
              : 'Enter your password to manage course videos, approved emails, and settings.'}
          </p>

          {authError && (
            <div role="alert" className="mt-4 bg-[#2A1525] border border-[#FF4D6A]/40 text-[#FF4D6A] rounded-xl px-4 py-3 text-xs font-medium">
              {authError}
            </div>
          )}

          <form onSubmit={needsSetup ? handleSetup : handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                {needsSetup ? 'New Master Password' : 'Master Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoFocus
                minLength={needsSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-3 text-sm outline-none transition-colors"
              />
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="admin-confirm-password" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                  Confirm Master Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter master password"
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-3 text-sm outline-none transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-5 py-3 transition-colors cursor-pointer"
            >
              {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {needsSetup ? 'Create Password & Enter' : 'Unlock Console'}
            </button>
          </form>

          <button
            type="button"
            onClick={onExitToSite}
            className="mt-5 w-full text-xs text-[#A39CB8] hover:text-white transition-colors cursor-pointer"
          >
            Return to public site
          </button>
        </motion.div>
      </div>
    );
  }

  const videos = overview?.videos || [];
  const allClients = overview?.clients || [];
  const filteredClients = filterClientsByQueryAndStatus(allClients, clientSearch, clientFilter);

  return (
    <div className="min-h-screen bg-[#070512] text-white flex flex-col">
      {/* Admin top bar */}
      <header className="sticky top-0 z-30 bg-[#100B22] border-b border-[#231A40] px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#7C5CFF] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm sm:text-base whitespace-nowrap truncate">
            Tool Selling Courses Admin
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onExitToSite}
            className="rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] text-[#A39CB8] hover:text-white text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            View Site
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2A1525] hover:bg-[#3A1A32] border border-[#FF4D6A]/30 text-[#FF4D6A] text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-8 py-8">
        {/* Inline toast notice */}
        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`mb-6 rounded-xl px-4 py-3 text-sm font-medium border flex items-center justify-between ${
                notice.type === 'ok'
                  ? 'bg-[#0D2618] border-[#22C55E]/40 text-[#22C55E]'
                  : 'bg-[#2A1525] border-[#FF4D6A]/40 text-[#FF4D6A]'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Summary metrics row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total Videos', value: videos.length },
            { label: 'Published', value: videos.filter((v) => v.isPublished).length },
            { label: 'Approved Emails', value: allClients.filter((c) => c.isGloballyUnlocked || c.unlockedCount > 0).length },
            { label: 'Active Sessions', value: overview?.activeClientSessions || 0 },
          ].map((stat) => (
            <div key={stat.label} className="bg-[#100B22] border border-[#231A40] rounded-2xl p-5">
              <p className="text-xs text-[#A39CB8] font-medium">{stat.label}</p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-white tabular-nums">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* 3 core tabs */}
        <div role="tablist" aria-label="Admin sections" className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#100B22] border border-[#231A40] rounded-full mb-8">
          {[
            { id: 'videos', label: 'Videos & Courses', icon: Film },
            { id: 'clients', label: 'Client Access', icon: Users },
            { id: 'security', label: 'Security Settings', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id as AdminTab)}
                className={`relative inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-[#7C5CFF] text-white' : 'text-[#A39CB8] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {overviewLoading && !overview ? (
          <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-12 flex justify-center">
            <Loader2 className="w-7 h-7 text-[#7C5CFF] animate-spin" />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {/* TAB 1: VIDEO & COURSE MANAGER */}
            {activeTab === 'videos' && (
              <motion.section
                key="tab-videos"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="text-xl font-bold text-white">Video &amp; Course Manager</h2>
                    <p className="text-xs sm:text-sm text-[#A39CB8] mt-1">
                      Drag rows or use arrows to reorder. Upload custom 16:9 thumbnails and HD/4K MP4 assets directly.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => openCreateVideo('daily')}
                      className="inline-flex items-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Daily Lesson
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateVideo('extra')}
                      className="inline-flex items-center gap-2 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#7C5CFF]/60 text-white text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[#9B82FF]" />
                      Add Extra / Demo
                    </button>
                  </div>
                </div>

                {videos.length === 0 ? (
                  <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-12 text-center">
                    <Film className="w-10 h-10 text-[#9B82FF] mx-auto mb-3" />
                    <h3 className="text-lg font-bold text-white">No lessons yet</h3>
                    <p className="mt-1.5 text-sm text-[#A39CB8] max-w-md mx-auto">
                      All fake/demo videos have been removed. Click Add Daily Lesson or Add Extra / Demo to upload your real videos.
                    </p>
                  </div>
                ) : (
                <div className="space-y-3">
                  {videos.map((video, idx) => (
                    <div
                      key={video.id}
                      draggable
                      onDragStart={() => setDraggingId(video.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropVideo(video.id, e)}
                      className={`bg-[#100B22] border rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center gap-4 transition-colors ${
                        draggingId === video.id ? 'border-[#7C5CFF]' : 'border-[#231A40]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="text-[#A39CB8] cursor-grab hidden sm:inline-flex" aria-hidden="true">
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <div className="w-28 aspect-video rounded-lg overflow-hidden bg-[#070512] border border-[#231A40] shrink-0 flex items-center justify-center">
                          {video.thumbnailUrl ? (
                            <img
                              src={video.thumbnailUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Film className="w-5 h-5 text-[#9B82FF]" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                            <span
                              className={
                                video.category === 'extra'
                                  ? 'bg-[#201447] border border-[#7C5CFF]/50 text-[#D4C9FF] px-2 py-0.5 rounded'
                                  : 'text-[#9B82FF]'
                              }
                            >
                              {formatLessonBadge(video)}
                            </span>
                            <span className="text-[#A39CB8]">· {video.duration}</span>
                            <span className="text-[#A39CB8]">· {video.resolutionLabel}</span>
                            {!video.hasVideo && (
                              <span className="inline-flex items-center gap-1 bg-[#2A1F10] border border-[#F59E0B]/40 text-[#FBBF24] px-2 py-0.5 rounded font-sans font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                Video Missing
                              </span>
                            )}
                            {!video.isPublished && (
                              <span className="bg-[#2A1525] text-[#FF4D6A] px-2 py-0.5 rounded font-sans font-semibold">
                                Hidden
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm sm:text-base font-bold text-white truncate mt-0.5">{video.title}</h3>
                          <p className="text-xs text-[#A39CB8] truncate mt-0.5">{video.description}</p>
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] text-[#A39CB8] hover:text-white text-xs font-medium px-3 py-1.5 cursor-pointer transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingId === `thumb:${video.id}` ? 'Uploading...' : 'Thumbnail'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleThumbnailUpload(video.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <label className="inline-flex items-center gap-1.5 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] text-[#A39CB8] hover:text-white text-xs font-medium px-3 py-1.5 cursor-pointer transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingId === `vid:${video.id}` ? 'Uploading...' : 'Video MP4'}
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleVideoFileUpload(video.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => moveVideo(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${video.title} up`}
                          className="w-8 h-8 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveVideo(idx, 1)}
                          disabled={idx === videos.length - 1}
                          aria-label={`Move ${video.title} down`}
                          className="w-8 h-8 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(video)}
                          aria-label={video.isPublished ? `Hide ${video.title}` : `Show ${video.title}`}
                          title={video.isPublished ? 'Hide lesson' : 'Publish lesson'}
                          className="w-8 h-8 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] flex items-center justify-center cursor-pointer"
                        >
                          {video.isPublished ? <Eye className="w-3.5 h-3.5 text-[#22C55E]" /> : <EyeOff className="w-3.5 h-3.5 text-[#A39CB8]" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditVideo(video)}
                          aria-label={`Edit ${video.title}`}
                          className="w-8 h-8 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVideo(video.id)}
                          aria-label={`Delete ${video.title}`}
                          className="w-8 h-8 rounded-full bg-[#2A1525] border border-[#FF4D6A]/30 text-[#FF4D6A] hover:bg-[#3B1A33] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </motion.section>
            )}

            {/* TAB 2: CLIENT ACCESS & EMAIL LOCK MANAGER */}
            {activeTab === 'clients' && (
              <motion.section
                key="tab-clients"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* Add client email form */}
                <form
                  onSubmit={handleAddClient}
                  className="bg-[#100B22] border border-[#231A40] rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-5">
                      <label htmlFor="new-client-email" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                        Approved Google Email
                      </label>
                      <input
                        id="new-client-email"
                        type="email"
                        required
                        value={newClientEmail}
                        onChange={(e) => setNewClientEmail(e.target.value)}
                        placeholder="client@gmail.com"
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-2.5 text-sm outline-none"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label htmlFor="new-client-max-devices" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                        Max Devices
                      </label>
                      <input
                        id="new-client-max-devices"
                        type="number"
                        min={1}
                        max={20}
                        value={newClientMaxDevices}
                        onChange={(e) => setNewClientMaxDevices(Math.max(1, Math.min(20, Number.parseInt(e.target.value, 10) || 1)))}
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-3 py-2.5 text-sm font-mono outline-none tabular-nums"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label htmlFor="new-client-policy" className="block text-xs font-semibold text-[#A39CB8] mb-2">
                        When New Device Logs In
                      </label>
                      <select
                        id="new-client-policy"
                        value={newClientDevicePolicy}
                        onChange={(e) =>
                          setNewClientDevicePolicy(e.target.value === 'block_new' ? 'block_new' : 'replace_old')
                        }
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-3 py-2.5 text-sm outline-none"
                      >
                        <option value="replace_old">Block old device</option>
                        <option value="block_new">Block new device</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <button
                        type="submit"
                        disabled={clientBusy}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        Add Email
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <ToggleSwitch
                      checked={newClientGlobal}
                      onChange={() => setNewClientGlobal((v) => !v)}
                      label="Unlock full course immediately"
                    />
                    <span className="text-xs text-[#A39CB8]">Unlock full course immediately</span>
                  </div>
                </form>

                {/* Search & status filters */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-[#A39CB8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search client email..."
                      className="w-full rounded-full bg-[#100B22] border border-[#231A40] focus:border-[#7C5CFF] text-white pl-10 pr-4 py-2 text-sm outline-none"
                    />
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-[#100B22] border border-[#231A40] rounded-full self-start">
                    {(['all', 'unlocked', 'locked', 'active'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setClientFilter(f)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                          clientFilter === f ? 'bg-[#7C5CFF] text-white' : 'text-[#A39CB8] hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Client rows */}
                {filteredClients.length === 0 ? (
                  <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-10 text-center">
                    <Users className="w-9 h-9 text-[#9B82FF] mx-auto mb-3" />
                    <h3 className="text-base font-bold text-white">No client emails match</h3>
                    <p className="text-xs text-[#A39CB8] mt-1">
                      Add an exact email address above to grant full-course or lesson-by-lesson access.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredClients.map((client) => {
                      const expanded = expandedClientId === client.id;
                      const isUnlockedAny = client.isGloballyUnlocked || client.unlockedCount > 0;
                      return (
                        <div key={client.id} className="bg-[#100B22] border border-[#231A40] rounded-2xl overflow-hidden">
                          <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="text-sm sm:text-base font-bold text-white truncate">{client.email}</span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                                    isUnlockedAny ? 'bg-[#0D2618] text-[#22C55E]' : 'bg-[#2A1525] text-[#FF4D6A]'
                                  }`}
                                >
                                  {isUnlockedAny ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                                  {client.isGloballyUnlocked
                                    ? 'Full Access'
                                    : client.unlockedCount > 0
                                    ? `${client.unlockedCount} Lessons`
                                    : 'Locked'}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-mono bg-[#16102E] border border-[#231A40] text-[#9B82FF] px-2.5 py-0.5 rounded-full tabular-nums">
                                  <Smartphone className="w-3 h-3" />
                                  {client.devices.filter((d) => !d.blocked).length} / {client.maxDevices} devices
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#A39CB8] tabular-nums">
                                Last login: {client.lastLoginAt ? new Date(client.lastLoginAt).toLocaleString() : 'Never'}
                                {' · '}
                                Rule: {client.devicePolicy === 'block_new' ? 'Block new device' : 'Block old device'}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 shrink-0">
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs text-[#A39CB8]">Full Course</span>
                                <ToggleSwitch
                                  checked={client.isGloballyUnlocked}
                                  onChange={() => handleToggleClientGlobal(client)}
                                  label={`Toggle full course access for ${client.email}`}
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() => setExpandedClientId(expanded ? null : client.id)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#16102E] hover:bg-[#1E163D] border border-[#231A40] text-white text-xs font-semibold px-3.5 py-1.5 cursor-pointer"
                              >
                                Lessons &amp; Devices
                                {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteClient(client)}
                                aria-label={`Revoke and remove ${client.email}`}
                                className="w-8 h-8 rounded-full bg-[#2A1525] border border-[#FF4D6A]/30 text-[#FF4D6A] hover:bg-[#3B1A33] flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {expanded && (
                            <div className="border-t border-[#231A40] bg-[#070512] p-4 sm:p-5 space-y-6">
                              {/* Device Limit & Registered Devices */}
                              <div className="bg-[#100B22] border border-[#231A40] rounded-xl p-4 space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                  <div>
                                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                      <Smartphone className="w-4 h-4 text-[#9B82FF]" />
                                      Device Lock Controls
                                    </h4>
                                    <p className="text-xs text-[#A39CB8] mt-0.5">
                                      Set how many devices can use <span className="text-white">{client.email}</span> and what happens when a new device logs in.
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                                    <label className="inline-flex items-center gap-2 text-xs text-[#A39CB8]">
                                      Max
                                      <select
                                        aria-label={`Max devices for ${client.email}`}
                                        value={client.maxDevices}
                                        onChange={(e) =>
                                          handleUpdateClientDeviceSettings(client, {
                                            maxDevices: Number.parseInt(e.target.value, 10) || 1,
                                          })
                                        }
                                        className="rounded-lg bg-[#070512] border border-[#231A40] text-white text-xs font-mono px-2 py-1.5 outline-none"
                                      >
                                        {[1, 2, 3, 4, 5, 10].map((num) => (
                                          <option key={num} value={num}>
                                            {num}
                                          </option>
                                        ))}
                                      </select>
                                    </label>

                                    <select
                                      aria-label={`Device policy for ${client.email}`}
                                      value={client.devicePolicy}
                                      onChange={(e) =>
                                        handleUpdateClientDeviceSettings(client, {
                                          devicePolicy: e.target.value === 'block_new' ? 'block_new' : 'replace_old',
                                        })
                                      }
                                      className="rounded-lg bg-[#070512] border border-[#231A40] text-white text-xs px-2.5 py-1.5 outline-none"
                                    >
                                      <option value="replace_old">Block old device</option>
                                      <option value="block_new">Block new device</option>
                                    </select>

                                    <button
                                      type="button"
                                      onClick={() => handleResetClientDevices(client)}
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2A1525] border border-[#FF4D6A]/30 text-[#FF4D6A] hover:bg-[#3B1A33] text-xs font-semibold px-3 py-1.5 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Reset Devices
                                    </button>
                                  </div>
                                </div>

                                {client.devices.length === 0 ? (
                                  <p className="text-xs text-[#A39CB8] py-2">No devices registered yet for this email.</p>
                                ) : (
                                  <div className="divide-y divide-[#231A40]">
                                    {client.devices.map((dev) => (
                                      <div key={dev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="text-xs font-semibold text-white">{dev.label}</span>
                                            <span
                                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                                dev.blocked
                                                  ? 'bg-[#2A1525] text-[#FF4D6A]'
                                                  : 'bg-[#0D2618] text-[#22C55E]'
                                              }`}
                                            >
                                              {dev.blocked ? 'Blocked' : 'Active'}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-[#A39CB8] tabular-nums">
                                            Last active: {new Date(dev.lastSeenAt).toLocaleString()}
                                          </p>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => handleToggleClientDevice(client, dev.id, !dev.blocked)}
                                          className={`rounded-full text-xs font-semibold px-3 py-1 cursor-pointer border transition-colors ${
                                            dev.blocked
                                              ? 'bg-[#0D2618] border-[#22C55E]/40 text-[#22C55E]'
                                              : 'bg-[#2A1525] border-[#FF4D6A]/40 text-[#FF4D6A]'
                                          }`}
                                        >
                                          {dev.blocked ? 'Unblock' : 'Block'}
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Individual Lesson Overrides */}
                              <div>
                                <p className="text-xs text-[#A39CB8] mb-3">
                                  Individual lesson overrides for <span className="text-white font-semibold">{client.email}</span>:
                                </p>
                                {videos.length === 0 ? (
                                  <p className="text-xs text-[#A39CB8]">No lessons uploaded yet.</p>
                                ) : (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    {videos.map((v) => {
                                      const individuallyUnlocked = client.unlockedVideoIds.includes(v.id);
                                      const effective = client.isGloballyUnlocked || individuallyUnlocked;
                                      return (
                                        <div
                                          key={v.id}
                                          className="bg-[#100B22] border border-[#231A40] rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                                        >
                                          <div className="min-w-0">
                                            <p className="text-[11px] font-mono text-[#9B82FF] tabular-nums">
                                              {formatLessonBadge(v)}
                                            </p>
                                            <p className="text-xs font-semibold text-white truncate">{v.title}</p>
                                          </div>
                                          <ToggleSwitch
                                            checked={effective}
                                            disabled={client.isGloballyUnlocked}
                                            onChange={() => handleToggleClientVideo(client, v.id, individuallyUnlocked)}
                                            label={`Toggle ${v.title} for ${client.email}`}
                                          />
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.section>
            )}

            {/* TAB 3: SECURITY SETTINGS */}
            {activeTab === 'security' && (
              <motion.section
                key="tab-security"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-2 gap-6"
              >
                <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-6">
                  <h2 className="text-lg font-bold text-white">Change Master Password</h2>
                  <p className="mt-1 text-xs text-[#A39CB8] leading-relaxed">
                    Passwords are stored using salted scrypt hashing on the server. Updating your password immediately revokes older admin sessions.
                  </p>

                  {envOverride && (
                    <div className="mt-4 bg-[#16102E] border border-[#7C5CFF]/40 rounded-xl p-3 text-xs text-[#A39CB8]">
                      Currently controlled by the <span className="font-mono text-white">ADMIN_PASSWORD</span> environment variable. Update it in your environment secrets to rotate.
                    </div>
                  )}

                  <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
                    <div>
                      <label htmlFor="sec-current" className="block text-xs font-semibold text-[#A39CB8] mb-1.5">
                        Current Password
                      </label>
                      <input
                        id="sec-current"
                        type="password"
                        required
                        disabled={envOverride}
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-2.5 text-sm outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label htmlFor="sec-new" className="block text-xs font-semibold text-[#A39CB8] mb-1.5">
                        New Password
                      </label>
                      <input
                        id="sec-new"
                        type="password"
                        required
                        minLength={8}
                        disabled={envOverride}
                        value={nextPw}
                        onChange={(e) => setNextPw(e.target.value)}
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-2.5 text-sm outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label htmlFor="sec-confirm" className="block text-xs font-semibold text-[#A39CB8] mb-1.5">
                        Confirm New Password
                      </label>
                      <input
                        id="sec-confirm"
                        type="password"
                        required
                        minLength={8}
                        disabled={envOverride}
                        value={confirmNextPw}
                        onChange={(e) => setConfirmNextPw(e.target.value)}
                        className="w-full rounded-xl bg-[#070512] border border-[#231A40] focus:border-[#7C5CFF] text-white px-4 py-2.5 text-sm outline-none disabled:opacity-50"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={pwBusy || envOverride}
                      className="inline-flex items-center gap-2 rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-50 text-white text-sm font-semibold px-6 py-2.5 transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      {pwBusy ? 'Updating...' : 'Update Password'}
                    </button>
                  </form>
                </div>

                <div className="bg-[#100B22] border border-[#231A40] rounded-2xl p-6">
                  <h2 className="text-lg font-bold text-white">Active Clients &amp; Last Logins</h2>
                  <p className="mt-1 text-xs text-[#A39CB8]">
                    Verified login timestamps bound to approved email addresses.
                  </p>

                  <div className="mt-5 divide-y divide-[#231A40]">
                    {allClients.length === 0 ? (
                      <p className="text-sm text-[#A39CB8] py-6">No registered clients yet.</p>
                    ) : (
                      allClients.map((c) => (
                        <div key={c.id} className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{c.email}</p>
                            <p className="text-xs text-[#A39CB8] tabular-nums">
                              {c.lastLoginAt ? `Last login: ${new Date(c.lastLoginAt).toLocaleString()}` : 'Never logged in'}
                            </p>
                          </div>
                          <span className={`text-xs font-semibold shrink-0 tabular-nums ${c.activeSessionCount > 0 ? 'text-[#22C55E]' : 'text-[#A39CB8]'}`}>
                            {c.activeSessionCount > 0 ? `${c.activeSessionCount} active` : 'Offline'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="mt-6 rounded-xl bg-[#070512] border border-[#231A40] p-4 text-xs text-[#A39CB8] leading-relaxed">
                    <p className="font-semibold text-white mb-1">Video Protection Note</p>
                    Signed expiring tokens, hidden server paths, device-bound sessions, blocked right-click/save controls, and drifting email+device watermarks strongly prevent casual downloading. For Hollywood-grade Widevine/FairPlay DRM against external screen recording or browser developer tools, consider connecting a dedicated DRM video host (e.g., Bunny Stream DRM / Mux / VdoCipher).
                  </div>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        )}
      </main>

      {/* Add / Edit Video Modal */}
      <AnimatePresence>
        {showVideoModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowVideoModal(false)}
            className="fixed inset-0 z-50 bg-[#070512]/92 flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveVideo}
              className="w-full max-w-lg bg-[#100B22] border border-[#231A40] rounded-2xl p-6 space-y-4 my-8"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-white">
                  {videoForm.id ? 'Edit Lesson' : videoForm.category === 'extra' ? 'Add Extra Class / Demo' : 'Add Daily Lesson'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowVideoModal(false)}
                  aria-label="Close lesson form"
                  className="w-8 h-8 rounded-full bg-[#16102E] border border-[#231A40] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Lesson Type Toggle */}
              <div>
                <label className="block text-xs font-semibold text-[#A39CB8] mb-1.5">Lesson Type</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#070512] border border-[#231A40] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setVideoForm({ ...videoForm, category: 'daily' })}
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      videoForm.category === 'daily' ? 'bg-[#7C5CFF] text-white' : 'text-[#A39CB8] hover:text-white'
                    }`}
                  >
                    Daily Lesson
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setVideoForm({
                        ...videoForm,
                        category: 'extra',
                        customLabel: videoForm.customLabel || 'Extra Class',
                      })
                    }
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      videoForm.category === 'extra' ? 'bg-[#7C5CFF] text-white' : 'text-[#A39CB8] hover:text-white'
                    }`}
                  >
                    Extra Class / Demo
                  </button>
                </div>
              </div>

              {videoForm.category === 'daily' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Day Number</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      required
                      value={videoForm.dayNumber}
                      onChange={(e) => setVideoForm({ ...videoForm, dayNumber: Number.parseInt(e.target.value, 10) || 1 })}
                      className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Video Number</label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={videoForm.videoNumber}
                      onChange={(e) => setVideoForm({ ...videoForm, videoNumber: Number.parseInt(e.target.value, 10) || 1 })}
                      className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#A39CB8] mb-1">
                    Badge Label (e.g., Extra Class, Demo, Bonus)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={videoForm.customLabel}
                    onChange={(e) => setVideoForm({ ...videoForm, customLabel: e.target.value })}
                    placeholder="Extra Class"
                    className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Lesson Title</label>
                <input
                  type="text"
                  required
                  value={videoForm.title}
                  onChange={(e) => setVideoForm({ ...videoForm, title: e.target.value })}
                  placeholder="Day 7 — Final Mastering & Delivery"
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Short Description</label>
                <textarea
                  rows={3}
                  value={videoForm.description}
                  onChange={(e) => setVideoForm({ ...videoForm, description: e.target.value })}
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF] resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Duration</label>
                  <input
                    type="text"
                    value={videoForm.duration}
                    onChange={(e) => setVideoForm({ ...videoForm, duration: e.target.value })}
                    placeholder="22:15"
                    className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white font-mono outline-none focus:border-[#7C5CFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Max Resolution</label>
                  <select
                    value={videoForm.resolutionLabel}
                    onChange={(e) =>
                      setVideoForm({ ...videoForm, resolutionLabel: e.target.value === '1080p HD' ? '1080p HD' : '4K UHD' })
                    }
                    className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                  >
                    <option value="4K UHD">4K UHD</option>
                    <option value="1080p HD">1080p HD</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A39CB8] mb-1">Thumbnail URL (optional — or upload after saving)</label>
                <input
                  type="text"
                  value={videoForm.thumbnailUrl}
                  onChange={(e) => setVideoForm({ ...videoForm, thumbnailUrl: e.target.value })}
                  placeholder="/api/media/thumb/... or https://..."
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A39CB8] mb-1">External Private Stream URL (optional)</label>
                <input
                  type="text"
                  value={videoForm.externalUrl}
                  onChange={(e) => setVideoForm({ ...videoForm, externalUrl: e.target.value })}
                  placeholder="Leave blank to use uploaded server MP4"
                  className="w-full rounded-xl bg-[#070512] border border-[#231A40] px-3 py-2 text-sm text-white outline-none focus:border-[#7C5CFF]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowVideoModal(false)}
                  className="rounded-full bg-[#16102E] border border-[#231A40] text-white text-sm font-semibold px-5 py-2.5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={videoBusy}
                  className="rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-sm font-semibold px-6 py-2.5 cursor-pointer"
                >
                  {videoBusy ? 'Saving...' : 'Save Lesson'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
