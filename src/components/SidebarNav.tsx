import React from 'react';
import {
  BarChart3,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import {
  NAVIGATION_TREE,
  type NavGroup,
  type NavGroupId,
  type NavPageId,
} from '../config/navigation.ts';
import { formatDateTimeBR, formatSourceLabel } from '../utils/format.ts';

interface SidebarNavProps {
  activePage: NavPageId;
  expandedGroups: Record<NavGroupId, boolean>;
  collapsed: boolean;
  lastUpdatedAt: string | null;
  lastUpdateSource: string | null;
  onToggleCollapse?: () => void;
  onToggleGroup: (groupId: NavGroupId) => void;
  onSelectPage: (pageId: NavPageId) => void;
  onExpandAndSelectGroup: (group: NavGroup) => void;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activePage,
  expandedGroups,
  collapsed,
  lastUpdatedAt,
  lastUpdateSource,
  onToggleCollapse,
  onToggleGroup,
  onSelectPage,
  onExpandAndSelectGroup,
}) => {
  return (
    <div className="flex flex-col h-full bg-[#F5F5F7]">
      {/* Brand + Collapse Toggle */}
      <div
        className={`h-16 px-4 flex items-center shrink-0 border-b border-black/[0.06] ${
          collapsed ? 'justify-center' : 'justify-between gap-2'
        }`}
      >
        {!collapsed && (
          <button
            type="button"
            onClick={() => onSelectPage('overview')}
            className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none"
          >
            <div className="w-8 h-8 rounded-xl bg-[#1D1D1F] text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#1D1D1F] font-display whitespace-nowrap truncate">
              STUDIO OS
            </span>
          </button>
        )}

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors shrink-0"
            title={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Scrollable Accordion Navigation */}
      <nav
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
        aria-label="Navegação principal"
      >
        {NAVIGATION_TREE.map((group) => {
          const GroupIcon = group.icon;
          const isDirect = Boolean(group.directPageId);
          const isDirectActive = isDirect && activePage === group.directPageId;
          const hasActiveChild =
            group.items?.some((item) => item.id === activePage) ?? false;
          const isExpanded = Boolean(expandedGroups[group.id]);

          if (isDirect && group.directPageId) {
            return (
              <button
                key={group.id}
                type="button"
                title={collapsed ? group.label : undefined}
                onClick={() => onSelectPage(group.directPageId!)}
                className={`w-full flex items-center rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap ${
                  collapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
                } ${
                  isDirectActive
                    ? 'bg-white text-[#1D1D1F] shadow-xs border border-black/[0.06]'
                    : 'text-[#515154] hover:text-[#1D1D1F] hover:bg-black/[0.04]'
                }`}
              >
                <GroupIcon
                  className={`w-4 h-4 shrink-0 ${
                    isDirectActive ? 'text-[#0071E3]' : 'text-[#86868B]'
                  }`}
                />
                {!collapsed && <span className="truncate">{group.label}</span>}
              </button>
            );
          }

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                title={collapsed ? group.label : undefined}
                aria-expanded={collapsed ? undefined : isExpanded}
                onClick={() => {
                  if (collapsed) {
                    onExpandAndSelectGroup(group);
                  } else {
                    onToggleGroup(group.id);
                  }
                }}
                className={`w-full flex items-center rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap ${
                  collapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
                } ${
                  hasActiveChild
                    ? 'text-[#1D1D1F] bg-black/[0.04]'
                    : 'text-[#515154] hover:text-[#1D1D1F] hover:bg-black/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GroupIcon
                    className={`w-4 h-4 shrink-0 ${
                      hasActiveChild ? 'text-[#0071E3]' : 'text-[#86868B]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{group.label}</span>}
                </span>
                {!collapsed && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#86868B] shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </button>

              {!collapsed && group.items && (
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isExpanded
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pl-4 ml-3 border-l border-black/[0.07] py-1 space-y-0.5">
                      {group.items.map((sub) => {
                        const SubIcon = sub.icon;
                        const isActive = activePage === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => onSelectPage(sub.id)}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors whitespace-nowrap ${
                              isActive
                                ? 'bg-white text-[#1D1D1F] font-medium shadow-xs border border-black/[0.06]'
                                : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.03]'
                            }`}
                          >
                            <SubIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-[#0071E3]' : 'text-[#86868B]'
                              }`}
                            />
                            <span className="truncate">{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Timestamp */}
      {!collapsed && (
        <div className="px-4 py-3.5 border-t border-black/[0.06] space-y-0.5 text-[11px] text-[#6E6E73] shrink-0">
          <div>Última atualização</div>
          <div className="text-[#1D1D1F] font-medium tabular-nums">
            {formatDateTimeBR(lastUpdatedAt)}
          </div>
          {lastUpdateSource && (
            <div>Origem: {formatSourceLabel(lastUpdateSource)}</div>
          )}
        </div>
      )}
    </div>
  );
};
