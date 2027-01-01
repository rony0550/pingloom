import { Filter, Kanban, ListFilter, SlidersHorizontal, Tag, Users } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const CRM_TABS = [
  { to: '/dashboard/contacts', label: 'Directory', icon: Users, end: true },
  { to: '/dashboard/contacts/pipeline', label: 'Pipeline', icon: Kanban, end: false },
  { to: '/dashboard/contacts/segments', label: 'Segments', icon: Filter, end: false },
  { to: '/dashboard/contacts/tags', label: 'Tags', icon: Tag, end: false },
  { to: '/dashboard/contacts/custom-fields', label: 'Custom Fields', icon: SlidersHorizontal, end: false },
];

export function CrmSubNav() {
  return (
    <nav
      aria-label="CRM sections"
      className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {CRM_TABS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              isActive
                ? 'bg-emerald-700 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`
          }
        >
          <Icon className="h-3.5 w-3.5" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
