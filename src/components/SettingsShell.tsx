import React from 'react';
import { NavLink } from 'react-router-dom';
import { DashboardLayout } from './DashboardLayout.tsx';

const SETTINGS_TABS = [
  { to: '/dashboard/settings/profile', label: 'Profile' },
  { to: '/dashboard/settings/business', label: 'Business' },
  { to: '/dashboard/settings/billing', label: 'Billing' },
  { to: '/dashboard/settings/security', label: 'Security' },
  { to: '/dashboard/settings/notifications', label: 'Notifications' },
];

export function SettingsShell({ children }: { children: React.ReactNode }) {
  return (
    <DashboardLayout>
      <div className="space-y-4 sm:space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
            Settings
          </h1>
          <p className="hidden sm:block mt-1 text-sm text-slate-600">
            Manage your personal profile, business workspace details, security, and alert
            preferences.
          </p>
        </div>

        <nav
          aria-label="Settings sections"
          className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {SETTINGS_TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  isActive
                    ? 'border-emerald-700 text-emerald-800'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>

        {children}
      </div>
    </DashboardLayout>
  );
}
