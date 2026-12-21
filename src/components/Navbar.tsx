import { User, LogOut } from 'lucide-react';
import type { ClientUser } from '../types/app';

interface NavbarProps {
  user: ClientUser | null;
  activeSection: 'home' | 'course' | 'access';
  onNavigate: (section: 'home' | 'course' | 'access') => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Navbar({ user, activeSection, onNavigate, onOpenAuth, onLogout }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 pt-4 px-4 sm:px-6 bg-[#070512]">
      <div className="mx-auto max-w-6xl bg-[#100B22] border border-[#231A40] rounded-full px-5 sm:px-6 h-14 flex items-center justify-between gap-6">
        {/* Zone 1: Clean single-element brand wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('home');
          }}
          className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] rounded"
        >
          Tool Selling <span className="text-[#9B82FF]">Courses</span>
        </a>

        {/* Zone 2: Minimal navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-sm font-medium">
          {[
            { id: 'home', label: 'Home' },
            { id: 'course', label: 'Courses' },
            { id: 'access', label: 'My Access' },
          ].map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(link.id as 'home' | 'course' | 'access');
                }}
                className={`whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] rounded ${
                  isActive ? 'text-white' : 'text-[#A39CB8] hover:text-white'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('access')}
                className="inline-flex items-center gap-2 rounded-full bg-[#16102E] border border-[#231A40] hover:border-[#7C5CFF] text-white text-xs sm:text-sm font-semibold px-4 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]"
              >
                <User className="w-3.5 h-3.5 text-[#9B82FF]" />
                <span className="max-w-[140px] truncate">{user.email}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="w-9 h-9 rounded-full bg-[#100B22] border border-[#231A40] hover:border-[#FF4D6A] text-[#A39CB8] hover:text-[#FF4D6A] flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-full bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-sm font-semibold px-5 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B82FF]"
            >
              Login
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
