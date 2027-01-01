import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Building2,
  LogOut,
  Menu,
  PanelLeftClose,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { Button } from './ui/button.tsx';

export type AdminSection = 'overview' | 'workspaces' | 'users' | 'settings' | 'admins' | 'audit';

export const ADMIN_NAV_ITEMS: {
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'workspaces', label: 'Workspaces', icon: Building2 },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'settings', label: 'Platform Settings', icon: Settings2 },
  { id: 'admins', label: 'Admins', icon: ShieldCheck },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText },
];

interface AdminLayoutProps {
  activeSection: AdminSection;
  onSelectSection: (section: AdminSection) => void;
  children: React.ReactNode;
}

export function AdminLayout({ activeSection, onSelectSection, children }: AdminLayoutProps) {
  const { userProfile, logout, authUser } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();

  const currentLabel =
    ADMIN_NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Overview';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const displayName = userProfile?.fullName || authUser?.displayName || 'Account';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Mobile Fixed Header — same light theme as user navbar */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-3.5 h-14 bg-white border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onSelectSection('overview')}
            aria-label="Admin panel overview"
            className="shrink-0 flex items-center gap-2"
          >
            <BrandLogo size="sm" />
          </button>
          <span className="text-slate-300 shrink-0" aria-hidden="true">/</span>
          <span className="text-sm font-medium text-slate-700 truncate">{currentLabel}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle admin navigation menu"
          aria-expanded={mobileMenuOpen}
          className="inline-flex items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 min-h-[44px] min-w-[44px] shrink-0"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Admin Sidebar — exact same light palette, borders & sizing as user sidebar */}
      <aside
        aria-label="Admin panel sidebar"
        className={`${
          mobileMenuOpen
            ? 'fixed inset-y-0 left-0 z-50 flex w-[min(17.5rem,85vw)] h-[100dvh] shadow-2xl'
            : 'hidden'
        } lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-[100dvh] lg:shadow-none ${
          collapsed ? 'lg:w-18' : 'lg:w-64'
        } flex-col justify-between bg-white border-r border-slate-200 transition-[width] duration-150`}
      >
        <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
          {/* Sidebar Brand Header */}
          <div
            className={`flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-4'
            } h-14 lg:h-16 border-b border-slate-200 gap-2 shrink-0`}
          >
            {!collapsed && (
              <Link
                to="/dashboard"
                aria-label="Pingloom dashboard"
                className="px-1 min-w-0"
              >
                <BrandLogo size="md" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close admin menu"
              className="lg:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 min-h-[40px] min-w-[40px]"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
              title={collapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
              className="hidden lg:inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              {collapsed ? (
                <BrandLogo showText={false} size="sm" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Admin Sections Navigation */}
          <nav
            className="flex-1 p-2.5 space-y-0.5 overflow-y-auto"
            aria-label="Admin console sections"
          >
            {!collapsed && (
              <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Admin Panel
              </p>
            )}
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    onSelectSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                  } rounded-lg py-2.5 lg:py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-slate-100">
              <Link
                to="/dashboard"
                title={collapsed ? 'Back to Dashboard' : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } rounded-lg py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap`}
              >
                <ArrowLeft className="h-4 w-4 shrink-0 text-emerald-700" />
                {!collapsed && <span className="truncate">Back to Dashboard</span>}
              </Link>
            </div>
          </nav>
        </div>

        {/* Account Footer — matches user sidebar */}
        <div className="p-3 border-t border-slate-200 space-y-2.5 shrink-0">
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2.5 px-1'}`}>
            {userProfile?.avatarUrl ? (
              <img
                src={userProfile.avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700 shrink-0">
                {initials}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 truncate">{displayName}</p>
                <p className="text-xs text-slate-500 truncate">
                  {userProfile?.email || authUser?.email}
                </p>
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            title={collapsed ? 'Sign out' : undefined}
            className={`w-full ${collapsed ? 'px-0 justify-center' : 'justify-start'}`}
            onClick={() => void handleLogout()}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`min-h-screen min-h-[100dvh] flex flex-col min-w-0 pt-14 lg:pt-16 transition-[padding] duration-150 ${
          collapsed ? 'lg:pl-18' : 'lg:pl-64'
        }`}
      >
        {/* Desktop Fixed Navbar — same style as user navbar */}
        <header
          className={`hidden lg:flex fixed top-0 right-0 z-20 items-center justify-between h-16 px-8 bg-white border-b border-slate-200 transition-[left] duration-150 ${
            collapsed ? 'lg:left-18' : 'lg:left-64'
          }`}
        >
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span>Admin Panel</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-slate-900">{currentLabel}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>
              Role: <span className="font-medium text-slate-900">Super Admin</span>
            </span>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
