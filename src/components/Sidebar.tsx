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

export const Sidebar = memo(function Sidebar({ route, counts, countsKnown, collapsed: collapsedPreference, onToggle, views, activeViewId, defaultViewId }: SidebarProps) {
  // Narrow screens get the icon rail whatever the preference, which still applies on wider ones.
  const narrow = useSyncExternalStore(subscribeNarrowScreen, isNarrowScreen, () => false);
  const collapsed = collapsedPreference || narrow;
  // History does not load alerts (unless the P1 alarm polls them), and the first load takes a moment:
  // until a list has arrived the counts are unknown, so none are shown rather than zeros.
  const showCounts = countsKnown;
  const onAlerts = route.page === 'alerts';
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
          {SECTION_IDS.map((id) => {
            const Icon = ICONS[id];
            // A saved view is highlighted instead of its section.
            const active = onAlerts && route.section === id && activeViewId === null;
            const countTip = showCounts ? ` (${counts[id]})` : '';
            return (
              <li key={id}>
                <a
                  href={`#/${id}`}
                  aria-current={active ? 'page' : undefined}
                  className="nav-item"
                  data-tip={collapsed ? `${SECTIONS[id].label}${countTip}` : undefined}
                  data-tip-always=""
                  onClick={(event) => {
                    event.preventDefault();
                    openSection(id);
                  }}
                >
                  <Icon size={17} aria-hidden className={cn('flex-none', id === 'critical' && counts.critical > 0 && !active && 'text-crit')} />
                  {!collapsed && (
                    <>
                      <span className="min-w-0 flex-1 truncate">{SECTIONS[id].label}</span>
                      {showCounts && (
                        <span className="nav-count" data-alert={id === 'critical' && counts.critical > 0}>
                          {counts[id]}
                        </span>
                      )}
                    </>
                  )}
                </a>
              </li>
            );
          })}
          <li>
            <a href="#/ops" aria-current={route.page === 'ops' ? 'page' : undefined} aria-label="OPS review"
              className="nav-item" data-tip={collapsed ? 'OPS review' : undefined} data-tip-always="">
              <ClipboardList size={17} aria-hidden className="flex-none" />
              {!collapsed && 'OPS review'}
            </a>
          </li>
          <li>
            <a href="#/visualizations" aria-current={route.page === 'visualizations' ? 'page' : undefined} aria-label="Visualizations"
              className="nav-item" data-tip={collapsed ? 'Visualizations' : undefined} data-tip-always="">
              <BarChart3 size={17} aria-hidden className="flex-none" />
              {!collapsed && 'Visualizations'}
            </a>
          </li>
          <li>
            <a
              href="#/history"
              aria-current={route.page === 'history' ? 'page' : undefined}
              aria-label="Alert history"
              className="nav-item"
              data-tip={collapsed ? 'Alert history' : undefined}
              data-tip-always=""
            >
              <CalendarDays size={17} aria-hidden className="flex-none" />
              {!collapsed && 'Alert history'}
            </a>
          </li>
          <li>
            <a href="#/workflows" aria-current={route.page === 'workflows' ? 'page' : undefined} aria-label="Workflows"
              className="nav-item" data-tip={collapsed ? 'Workflows' : undefined} data-tip-always="">
              <Workflow size={17} aria-hidden className="flex-none" />
              {!collapsed && 'Workflows'}
            </a>
          </li>
          <li>
            <a href="#/notifications" aria-current={route.page === 'notifications' ? 'page' : undefined} aria-label="Alert notifications"
              className="nav-item" data-tip={collapsed ? 'Alert notifications' : undefined} data-tip-always="">
              <Bell size={17} aria-hidden className="flex-none" />
              {!collapsed && 'Alert notifications'}
            </a>
          </li>
        </ul>

        {views.length > 0 && (
          <>
            {/* Collapsed, the group heading is a thin line; with names, the group's name. */}
            {collapsed ? <hr className="mx-3 my-2 border-line" /> : <h2 className="label px-2.5 pb-1 pt-3">Saved views</h2>}
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              {views.map((view) => {
                const active = onAlerts && activeViewId === view.id;
                return (
                  <li key={view.id}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      className="nav-item"
                      data-tip={collapsed ? view.name : undefined}
                      data-tip-always=""
                      onClick={() => applyView(view.id)}
                    >
                      {defaultViewId === view.id ? (
                        <Star size={16} aria-label="Default view" className={cn('flex-none fill-current', !active && 'text-warn')} />
                      ) : (
                        <Bookmark size={16} aria-hidden className="flex-none" />
                      )}
                      {!collapsed && (
                        <span className="min-w-0 flex-1 truncate text-left" data-tip={view.name}>
                          {view.name}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <div className="grid flex-none gap-0.5 border-t border-line pt-2">
        <a
          href="#/settings"
          aria-current={route.page === 'settings' ? 'page' : undefined}
          className="nav-item"
          data-tip={collapsed ? 'Settings' : undefined}
          data-tip-always=""
        >
          <Settings size={17} aria-hidden className="flex-none" />
          {!collapsed && 'Settings'}
        </a>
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
