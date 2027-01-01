import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Bot,
  Inbox,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  MessagesSquare,
  PanelLeftClose,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { Button } from './ui/button.tsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  {
    to: '/dashboard/whatsapp-accounts',
    label: 'WhatsApp Accounts',
    icon: MessageSquare,
    end: false,
  },
  { to: '/dashboard/ai-bots', label: 'AI Bots', icon: Bot, end: false },
  { to: '/dashboard/knowledge-base', label: 'Knowledge Base', icon: BookOpen, end: false },
  { to: '/dashboard/contacts', label: 'Contacts', icon: Users, end: false },
  { to: '/dashboard/conversations', label: 'Conversations', icon: MessagesSquare, end: false },
  { to: '/dashboard/inbox', label: 'Shared Inbox', icon: Inbox, end: false },
  { to: '/dashboard/team', label: 'Team', icon: Shield, end: false },
  { to: '/dashboard/team-analytics', label: 'Team Analytics', icon: BarChart3, end: false },
  { to: '/dashboard/settings/billing', label: 'Billing', icon: Wallet, end: true },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings, end: false },
];

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { userProfile, tenant, membership, isSuperAdmin, platformNotice, logout, authUser } =
    useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const currentTitle = location.pathname.startsWith('/admin')
    ? 'Admin Panel'
    : NAV_ITEMS.find((item) =>
        item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
      )?.label || 'Dashboard';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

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
      {/* Mobile Fixed Header */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-3.5 h-14 bg-white border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link to="/dashboard" aria-label="Pingloom dashboard" className="shrink-0">
            <BrandLogo size="sm" />
          </Link>
          <span className="text-slate-300 shrink-0" aria-hidden="true">/</span>
          <span className="text-sm font-medium text-slate-700 truncate">{currentTitle}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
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

      {/* Sidebar (fixed on desktop, slide-over drawer on mobile) */}
      <aside
        className={`${
          mobileMenuOpen
            ? 'fixed inset-y-0 left-0 z-50 flex w-[min(17.5rem,85vw)] h-[100dvh] shadow-2xl'
            : 'hidden'
        } lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-[100dvh] lg:shadow-none ${
          collapsed ? 'lg:w-18' : 'lg:w-64'
        } flex-col justify-between bg-white border-r border-slate-200 transition-[width] duration-150`}
      >
        <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
          <div className={`flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-4'} h-14 lg:h-16 border-b border-slate-200 gap-2 shrink-0`}>
            {!collapsed && (
              <Link to="/dashboard" aria-label="Pingloom dashboard" className="px-1 min-w-0">
                <BrandLogo size="md" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 min-h-[40px] min-w-[40px]"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              {collapsed ? (
                <BrandLogo showText={false} size="sm" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto" aria-label="Dashboard navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => {
                    const effectiveActive =
                      item.to === '/dashboard/settings' &&
                      location.pathname.startsWith('/dashboard/settings/billing')
                        ? false
                        : isActive;
                    return `flex items-center ${
                      collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                    } rounded-lg py-2.5 lg:py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      effectiveActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`;
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              );
            })}
            {isSuperAdmin && (
              <div className="pt-2 mt-2 border-t border-slate-100">
                <NavLink
                  to="/admin"
                  title={collapsed ? 'Admin Panel' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center ${
                      collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                    } rounded-lg py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  {!collapsed && <span className="truncate">Admin Panel</span>}
                </NavLink>
              </div>
            )}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-200 space-y-2.5">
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

      {/* Main Content */}
      <div
        className={`min-h-screen min-h-[100dvh] flex flex-col min-w-0 pt-14 lg:pt-16 transition-[padding] duration-150 ${
          collapsed ? 'lg:pl-18' : 'lg:pl-64'
        }`}
      >
        <header
          className={`hidden lg:flex fixed top-0 right-0 z-20 items-center justify-between h-16 px-8 bg-white border-b border-slate-200 transition-[left] duration-150 ${
            collapsed ? 'lg:left-18' : 'lg:left-64'
          }`}
        >
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span>{tenant?.name || 'Workspace'}</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-slate-900">{currentTitle}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>
              Role:{' '}
              <span className="font-medium text-slate-900 capitalize">
                {membership?.role || 'owner'}
              </span>
            </span>
          </div>
        </header>

        {isSuperAdmin && platformNotice?.maintenanceMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2.5 text-xs text-amber-900">
            <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              <strong>Maintenance Mode is active.</strong> Non-admin users currently see the maintenance notice.{' '}
              <Link to="/admin" className="underline font-medium hover:text-amber-950">
                Manage in Admin Panel
              </Link>
            </span>
          </div>
        )}

        {platformNotice?.announcementBanner && platformNotice.announcementBanner.trim() !== '' && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2.5 text-xs text-emerald-900">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>{platformNotice.announcementBanner}</span>
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
