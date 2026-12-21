import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { CourseGrid } from './components/CourseGrid';
import { MyAccessSection } from './components/MyAccessSection';
import { LockedModal } from './components/LockedModal';
import { AuthModal } from './components/AuthModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { AdminPanel } from './components/AdminPanel';
import { apiRequest, setClientMemoryToken } from './lib/api';
import { getClientDeviceInfo } from './lib/device';
import { consumeGoogleRedirectResult, formatFirebaseAuthError, testConnection } from './lib/firebase';
import type { ClientUser, PlaybackPayload, PublicCourseVideo } from './types/app';

function isAdminPath(): boolean {
  let pathname = window.location.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // keep raw pathname if malformed encoding
  }
  return pathname === '/@admin' || pathname === '/@admin/';
}

export default function App() {
  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() => isAdminPath());
  const [activeSection, setActiveSection] = useState<'home' | 'course' | 'access'>('home');
  const [videos, setVideos] = useState<PublicCourseVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<ClientUser | null>(null);

  const [lockedVideo, setLockedVideo] = useState<PublicCourseVideo | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [playback, setPlayback] = useState<PlaybackPayload | null>(null);
  const [playerLoading, setPlayerLoading] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [authBannerError, setAuthBannerError] = useState<string | null>(null);

  // Run Firebase startup connection check once
  useEffect(() => {
    testConnection();
  }, []);

  // Track SPA popstate navigation between public site and hidden /@admin route
  useEffect(() => {
    const onPopState = () => setOnAdminRoute(isAdminPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        videos: PublicCourseVideo[];
        client: ClientUser | null;
      }>('/api/courses');
      setVideos(data.videos || []);
      setUser(data.client || null);
    } catch (err) {
      console.error('Failed to load catalog:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Complete Google redirect sign-in if returning from same-tab redirect flow
  useEffect(() => {
    if (onAdminRoute) return;
    let active = true;
    (async () => {
      try {
        const result = await consumeGoogleRedirectResult();
        if (!result || !active) return;
        const { deviceId, deviceLabel } = getClientDeviceInfo();
        const res = await apiRequest<{
          authenticated: boolean;
          sessionToken?: string;
          user: ClientUser;
        }>('/api/auth/firebase-login', {
          method: 'POST',
          body: JSON.stringify({ idToken: result.idToken, deviceId, deviceLabel }),
        });
        if (!active) return;
        if (res.sessionToken) setClientMemoryToken(res.sessionToken);
        setUser(res.user);
        setAuthBannerError(null);
        await loadCatalog();
      } catch (err) {
        if (active) {
          setAuthBannerError(formatFirebaseAuthError(err));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [onAdminRoute, loadCatalog]);

  useEffect(() => {
    if (!onAdminRoute) {
      loadCatalog();
    }
  }, [onAdminRoute, loadCatalog]);

  const navigateSection = (section: 'home' | 'course' | 'access') => {
    setActiveSection(section);
    const el = document.getElementById(section);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const requestPlayback = async (video: PublicCourseVideo, quality = 'Auto') => {
    setPlayerError(null);
    setPlayerLoading(true);
    try {
      const data = await apiRequest<PlaybackPayload>(`/api/videos/${encodeURIComponent(video.id)}/playback-token`, {
        method: 'POST',
        body: JSON.stringify({ quality }),
      });
      setPlayback(data);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        setPlayback(null);
        setPlayerLoading(false);
        setLockedVideo(video);
        await loadCatalog();
        return;
      }
      setPlayerError(err instanceof Error ? err.message : 'Unable to start video playback.');
    } finally {
      setPlayerLoading(false);
    }
  };

  const handleSelectVideo = (video: PublicCourseVideo) => {
    if (!video.isUnlocked) {
      setLockedVideo(video);
      return;
    }
    requestPlayback(video);
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setClientMemoryToken(null);
    setPlayback(null);
    setUser(null);
    await loadCatalog();
  };

  const handleExitAdmin = () => {
    window.history.pushState({}, '', '/');
    setOnAdminRoute(false);
  };

  if (onAdminRoute) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <AdminPanel onExitToSite={handleExitAdmin} />
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  const unlockedCount = videos.filter((v) => v.isUnlocked).length;

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <div className="min-h-screen bg-[#070512] text-white flex flex-col">
          <Navbar
            user={user}
            activeSection={activeSection}
            onNavigate={navigateSection}
            onOpenAuth={() => setAuthOpen(true)}
            onLogout={handleLogout}
          />

          <main className="flex-1">
            {authBannerError && (
              <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-4">
                <div
                  role="alert"
                  className="bg-[#2A1525] border border-[#FF4D6A]/40 text-[#FF4D6A] rounded-xl px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-4"
                >
                  <span>{authBannerError}</span>
                  <button
                    type="button"
                    onClick={() => setAuthBannerError(null)}
                    className="text-xs font-semibold underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            <Hero
              user={user}
              totalLessons={videos.length}
              unlockedCount={unlockedCount}
              featuredVideo={videos[0] || null}
              onExploreCourse={() => navigateSection('course')}
              onOpenAuth={() => setAuthOpen(true)}
              onFeaturedClick={() => {
                if (videos[0]) handleSelectVideo(videos[0]);
              }}
            />

            <CourseGrid
              videos={videos}
              loading={loading}
              onSelectVideo={handleSelectVideo}
            />

            <MyAccessSection
              user={user}
              videos={videos}
              onOpenAuth={() => setAuthOpen(true)}
              onSelectVideo={handleSelectVideo}
            />
          </main>

          {/* Clean quiet footer — strictly zero admin links, phone numbers, or WhatsApp links */}
          <footer className="border-t border-[#231A40] py-8 px-4 sm:px-6 bg-[#070512]">
            <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#A39CB8]">
              <p className="font-semibold text-white">Tool Selling Courses</p>
              <p>Course videos are only for approved email accounts.</p>
              <p>&copy; {new Date().getFullYear()} Tool Selling Courses</p>
            </div>
          </footer>

          <LockedModal
            video={lockedVideo}
            user={user}
            onClose={() => setLockedVideo(null)}
            onOpenAuth={() => setAuthOpen(true)}
          />

          <AuthModal
            open={authOpen}
            onClose={() => setAuthOpen(false)}
            onAuthenticated={async (clientUser) => {
              setUser(clientUser);
              await loadCatalog();
            }}
          />

          <VideoPlayerModal
            playback={playback}
            loading={playerLoading}
            error={playerError}
            onClose={() => {
              setPlayback(null);
              setPlayerError(null);
              setPlayerLoading(false);
            }}
            onSelectLesson={(lesson) => handleSelectVideo(lesson)}
            onChangeQuality={(q) => {
              if (playback?.video) {
                requestPlayback(playback.video, q);
              }
            }}
          />
        </div>
      </ErrorBoundary>
    </MotionConfig>
  );
}
