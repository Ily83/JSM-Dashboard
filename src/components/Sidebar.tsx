import { memo, useSyncExternalStore } from 'react';
import { Activity, BarChart3, Bell, Bookmark, CalendarDays, CheckCheck, CircleCheck, ClipboardList, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Settings, Siren, Star, Workflow, type LucideIcon } from 'lucide-react';
import { SECTIONS, SECTION_IDS, type SectionId } from '../config/sections';
import { cn } from '../lib/cn';
import type { Route } from '../lib/router';
import { applyView, openSection, type SavedView } from '../state/views';

const ICONS: Record<SectionId, LucideIcon> = {
  all: LayoutDashboard,
  critical: Siren,
  active: Activity,
  acknowledged: CheckCheck,
  resolved: CircleCheck,
};

const PAGES: ReadonlyArray<{ page: Route['page']; label: string; icon: LucideIcon }> = [
  { page: 'ops', label: 'OPS review', icon: ClipboardList },
  { page: 'visualizations', label: 'Visualizations', icon: BarChart3 },
  { page: 'history', label: 'Alert history', icon: CalendarDays },
  { page: 'workflows', label: 'Workflows', icon: Workflow },
  { page: 'notifications', label: 'Alert notifications', icon: Bell },
];

interface SidebarProps {
  route: Route;
  counts: Record<SectionId, number>;
  /** False until the alert list has been loaded once: counts are unknown, not zero. */
  countsKnown: boolean;
  collapsed: boolean;
  onToggle: () => void;
  views: SavedView[];
  activeViewId: string | null;
  defaultViewId: string | null;
}

/** Below Tailwind's `md` breakpoint (48rem), as `max-md:` in class names. */
const NARROW_SCREEN = '(width < 48rem)';

function subscribeNarrowScreen(onChange: () => void): () => void {
  const media = globalThis.matchMedia(NARROW_SCREEN);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

const isNarrowScreen = () => globalThis.matchMedia(NARROW_SCREEN).matches;

/** The icon rail shows no text, so the tooltip and the accessible name say what an icon is for. */
const railLabel = (collapsed: boolean, label: string) => (collapsed ? { 'data-tip': label, 'aria-label': label } : {});

function PageLink({ page, label, icon: Icon, active, collapsed }: Readonly<(typeof PAGES)[number] & { active: boolean; collapsed: boolean }>) {
  return (
    <a href={`#/${page}`} aria-current={active ? 'page' : undefined} className="nav-item" data-tip-always="" {...railLabel(collapsed, label)}>
      <Icon size={17} aria-hidden className="flex-none" />
      {!collapsed && label}
    </a>
  );
}

function SectionLink({ id, count, active, collapsed }: Readonly<{ id: SectionId; count: number | null; active: boolean; collapsed: boolean }>) {
  const Icon = ICONS[id];
  const { label } = SECTIONS[id];
  const alarming = id === 'critical' && !!count;
  return (
    <a
      href={`#/${id}`}
      aria-current={active ? 'page' : undefined}
      className="nav-item"
      data-tip-always=""
      {...railLabel(collapsed, count === null ? label : `${label} (${count})`)}
      onClick={(event) => {
        event.preventDefault();
        openSection(id);
      }}
    >
      <Icon size={17} aria-hidden className={cn('flex-none', alarming && !active && 'text-crit')} />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && count !== null && <span className="nav-count" data-alert={alarming}>{count}</span>}
    </a>
  );
}

function SavedViewButton({ view, active, isDefault, collapsed }: Readonly<{ view: SavedView; active: boolean; isDefault: boolean; collapsed: boolean }>) {
  return (
    <button type="button" aria-current={active ? 'page' : undefined} className="nav-item" data-tip-always="" {...railLabel(collapsed, isDefault ? `${view.name} (default view)` : view.name)} onClick={() => applyView(view.id)}>
      {isDefault ? (
        <Star size={16} aria-label="Default view" className={cn('flex-none fill-current', !active && 'text-warn')} />
      ) : (
        <Bookmark size={16} aria-hidden className="flex-none" />
      )}
      {!collapsed && <span className="min-w-0 flex-1 truncate text-left" data-tip={view.name}>{view.name}</span>}
    </button>
  );
}

export const Sidebar = memo(function Sidebar({ route, counts, countsKnown, collapsed: collapsedPreference, onToggle, views, activeViewId, defaultViewId }: SidebarProps) {
  // Narrow screens get the icon rail whatever the preference, which still applies on wider ones.
  const narrow = useSyncExternalStore(subscribeNarrowScreen, isNarrowScreen, () => false);
  const collapsed = collapsedPreference || narrow;
  const onAlerts = route.page === 'alerts';
  const myCustomers = views.find((view) => view.id === 'starter-my-customers');
  const otherViews = views.filter((view) => view.id !== 'starter-my-customers');
  const savedView = (view: SavedView) => (
    <li key={view.id}>
      <SavedViewButton view={view} active={onAlerts && activeViewId === view.id} isDefault={defaultViewId === view.id} collapsed={collapsed} />
    </li>
  );
  return (
    <nav aria-label="Main" className="rail" data-collapsed={collapsed}>
      <div className={cn('flex h-11 flex-none items-center gap-2.5', collapsed ? 'justify-center' : 'px-2')}>
        <span className="flex size-7 flex-none items-center justify-center rounded-ctl bg-(image:--sel) text-(--on-sel)">
          <Siren size={15} aria-hidden />
        </span>
        {!collapsed && (
          <span className="grid min-w-0 leading-tight">
            <span className="truncate text-body font-semibold">Alert Center</span>
            <span className="truncate text-label text-subtle">Jira Operations</span>
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
          {myCustomers && savedView(myCustomers)}
          {SECTION_IDS.map((id) => (
            <li key={id}>
              {/* A saved view is highlighted instead of its section. History does not load alerts (unless the P1 alarm polls
                  them), and the first load takes a moment: until then the counts are unknown, so none are shown. */}
              <SectionLink id={id} count={countsKnown ? counts[id] : null} active={onAlerts && route.section === id && activeViewId === null} collapsed={collapsed} />
            </li>
          ))}
          {PAGES.map((item) => (
            <li key={item.page}>
              <PageLink {...item} active={route.page === item.page} collapsed={collapsed} />
            </li>
          ))}
        </ul>

        {otherViews.length > 0 && (
          <>
            {/* Collapsed, the group heading is a thin line; with names, the group's name. */}
            {collapsed ? <hr className="mx-3 my-2 border-line" /> : <h2 className="label px-2.5 pb-1 pt-3">Saved views</h2>}
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              {otherViews.map(savedView)}
            </ul>
          </>
        )}
      </div>

      <div className="grid flex-none gap-0.5 border-t border-line pt-2">
        <PageLink page="settings" label="Settings" icon={Settings} active={route.page === 'settings'} collapsed={collapsed} />
        {/* No toggle where the rail is forced: it would change nothing on this screen. */}
        {!narrow && (
          <button type="button" onClick={onToggle} aria-expanded={!collapsed} className="nav-item" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={17} aria-hidden /> : <PanelLeftClose size={17} aria-hidden className="flex-none" />}
            {!collapsed && 'Collapse'}
          </button>
        )}
      </div>
    </nav>
  );
});
