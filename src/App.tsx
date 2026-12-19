import { useCallback, useEffect, useState } from 'react';
import { Menu, Plus, RefreshCw, X } from 'lucide-react';
import type { DashboardResponse, PeriodFilter, PlatformId } from '../shared/types.ts';
import {
  findNavContext,
  type NavGroup,
  type NavGroupId,
  type NavPageId,
} from './config/navigation.ts';
import { clearDemoMetrics, fetchDashboard } from './services/api.ts';
import { SidebarNav } from './components/SidebarNav.tsx';
import { OverviewSection } from './components/OverviewSection.tsx';
import { VideoTrackerSection } from './components/VideoTrackerSection.tsx';
import { PlatformView } from './components/PlatformView.tsx';
import { GoalsSection } from './components/GoalsSection.tsx';
import { ApiAndHistorySection } from './components/ApiAndHistorySection.tsx';
import { ContentHubSection } from './components/ContentHubSection.tsx';
import { ProductsSection } from './components/ProductsSection.tsx';
import { ProductMiningSection } from './components/ProductMiningSection.tsx';
import { SalesDashboardSection } from './components/SalesDashboardSection.tsx';
import { AudienceSection } from './components/AudienceSection.tsx';
import { ReportsSection } from './components/ReportsSection.tsx';
import { AiCenterSection } from './components/AiCenterSection.tsx';
import { AutomationSection } from './components/AutomationSection.tsx';
import { MetricEntryModal } from './components/MetricEntryModal.tsx';

const PERIOD_OPTIONS: Array<{ key: PeriodFilter; label: string }> = [
  { key: '7d', label: '7 dias' },
  { key: '30d', label: '30 dias' },
  { key: '90d', label: '90 dias' },
  { key: 'all', label: 'Tudo' },
];

const INITIAL_EXPANDED_GROUPS: Record<NavGroupId, boolean> = {
  overview: false,
  content: true,
  social: true,
  products: false,
  sales: false,
  growth: false,
  reports: false,
  ai: false,
  automation: false,
  integrations: false,
};

function mapPlatformToPageId(platform: PlatformId): NavPageId {
  switch (platform) {
    case 'instagram':
      return 'social-instagram';
    case 'tiktok':
      return 'social-tiktok';
    case 'youtube':
      return 'social-youtube';
    case 'facebook':
      return 'social-facebook';
    case 'shopee':
      return 'sales-shopee';
  }
}

function mapPageIdToPlatform(pageId: NavPageId): PlatformId | null {
  switch (pageId) {
    case 'social-instagram':
      return 'instagram';
    case 'social-tiktok':
      return 'tiktok';
    case 'social-youtube':
      return 'youtube';
    case 'social-facebook':
      return 'facebook';
    case 'sales-shopee':
      return 'shopee';
    default:
      return null;
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] =
    useState<Record<NavGroupId, boolean>>(INITIAL_EXPANDED_GROUPS);

  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPlatform, setModalPlatform] = useState<PlatformId>('instagram');
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      setError(null);
      try {
        const data = await fetchDashboard(period);
        setDashboard(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Não foi possível carregar o painel.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  // Poll every 15s so updates pushed externally by OpenCode appear automatically without restarting
  useEffect(() => {
    const interval = setInterval(() => {
      loadDashboard(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [loadDashboard]);

  const navigateToPage = useCallback((pageId: NavPageId) => {
    const { group } = findNavContext(pageId);
    setActivePage(pageId);
    if (!group.directPageId) {
      setExpandedGroups((prev) =>
        prev[group.id] ? prev : { ...prev, [group.id]: true }
      );
    }
    setMobileMenuOpen(false);
  }, []);

  const handleToggleGroup = useCallback((groupId: NavGroupId) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }, []);

  const handleExpandAndSelectGroup = useCallback(
    (group: NavGroup) => {
      setSidebarCollapsed(false);
      if (group.directPageId) {
        navigateToPage(group.directPageId);
      } else {
        setExpandedGroups((prev) => ({
          ...prev,
          [group.id]: true,
        }));
      }
    },
    [navigateToPage]
  );

  const handleOpenMetricModal = (platform?: PlatformId) => {
    if (platform) {
      setModalPlatform(platform);
    } else {
      setModalPlatform(mapPageIdToPlatform(activePage) ?? 'instagram');
    }
    setModalOpen(true);
  };

  const handleClearDemo = async () => {
    setClearingDemo(true);
    try {
      await clearDemoMetrics(true);
      setConfirmClearDemo(false);
      await loadDashboard(true);
    } finally {
      setClearingDemo(false);
    }
  };

  const navContext = findNavContext(activePage);
  const activePlatformView = mapPageIdToPlatform(activePage);

  const renderMainContent = (data: DashboardResponse) => {
    switch (activePage) {
      case 'overview':
        return (
          <OverviewSection
            dashboard={data}
            onSelectPlatform={(p) => navigateToPage(mapPlatformToPageId(p))}
            onNavigateGoals={() => navigateToPage('growth-goals')}
            onNavigatePage={(page) => navigateToPage(page)}
          />
        );
      case 'content-ideas':
        return (
          <ContentHubSection
            section="ideas"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'content-planning':
        return (
          <ContentHubSection
            section="planning"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'content-scripts':
        return (
          <ContentHubSection
            section="scripts"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'content-videos':
        return <VideoTrackerSection onDataChanged={() => loadDashboard(true)} />;
      case 'content-assets':
        return (
          <ContentHubSection
            section="assets"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'content-publications':
        return (
          <ContentHubSection
            section="publications"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'content-calendar':
        return (
          <ContentHubSection
            section="calendar"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'social-instagram':
      case 'social-tiktok':
      case 'social-youtube':
      case 'social-facebook':
      case 'sales-shopee':
        return activePlatformView ? (
          <PlatformView
            platform={activePlatformView}
            dashboard={data}
            onAddMetric={(p) => handleOpenMetricModal(p)}
            onNavigateVideos={() => navigateToPage('content-videos')}
            onNavigateProducts={() => navigateToPage('products-catalog')}
            onDataChanged={() => loadDashboard(true)}
          />
        ) : null;
      case 'products-catalog':
        return <ProductsSection onDataChanged={() => loadDashboard(true)} />;
      case 'products-mining':
        return (
          <ProductMiningSection
            onDataChanged={() => loadDashboard(true)}
            onNavigateAiConfig={() => navigateToPage('ai-config')}
            onNavigateCatalog={() => navigateToPage('products-catalog')}
          />
        );
      case 'sales-dashboard':
        return (
          <SalesDashboardSection
            onAddShopeeMetric={() => handleOpenMetricModal('shopee')}
            onNavigateProducts={() => navigateToPage('products-catalog')}
          />
        );
      case 'sales-audience':
        return <AudienceSection />;
      case 'growth-goals':
        return (
          <GoalsSection
            goals={data.goals}
            onChanged={() => loadDashboard(true)}
          />
        );
      case 'growth-evolution':
        return (
          <ReportsSection
            key="growth-evolution"
            initialType="platform"
            onNavigateAiReports={() => navigateToPage('ai-center')}
          />
        );
      case 'reports-hub':
        return (
          <ReportsSection
            key="reports-hub"
            initialType="weekly"
            onNavigateAiReports={() => navigateToPage('ai-center')}
          />
        );
      case 'ai-center':
        return (
          <AiCenterSection
            view="center"
            onDataChanged={() => loadDashboard(true)}
            onNavigateView={(v) =>
              navigateToPage(
                v === 'center' ? 'ai-center' : v === 'memory' ? 'ai-memory' : 'ai-config'
              )
            }
          />
        );
      case 'ai-memory':
        return (
          <AiCenterSection
            view="memory"
            onDataChanged={() => loadDashboard(true)}
            onNavigateView={(v) =>
              navigateToPage(
                v === 'center' ? 'ai-center' : v === 'memory' ? 'ai-memory' : 'ai-config'
              )
            }
          />
        );
      case 'ai-config':
        return (
          <AiCenterSection
            view="config"
            onDataChanged={() => loadDashboard(true)}
            onNavigateView={(v) =>
              navigateToPage(
                v === 'center' ? 'ai-center' : v === 'memory' ? 'ai-memory' : 'ai-config'
              )
            }
          />
        );
      case 'agent-tasks':
        return (
          <AutomationSection
            view="tasks"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'automation-schedules':
        return (
          <AutomationSection
            view="schedules"
            onDataChanged={() => loadDashboard(true)}
          />
        );
      case 'integrations-status':
        return (
          <ApiAndHistorySection
            logs={data.recentLogs}
            view="status"
            onTokenChanged={() => loadDashboard(true)}
          />
        );
      case 'integrations-api':
        return (
          <ApiAndHistorySection
            logs={data.recentLogs}
            view="local-api"
            onTokenChanged={() => loadDashboard(true)}
          />
        );
      case 'integrations-connectors':
        return (
          <ApiAndHistorySection
            logs={data.recentLogs}
            view="connectors"
            onTokenChanged={() => loadDashboard(true)}
          />
        );
      case 'integrations-history':
        return (
          <ApiAndHistorySection
            logs={data.recentLogs}
            view="history"
            onTokenChanged={() => loadDashboard(true)}
          />
        );
      case 'integrations-security':
        return (
          <ApiAndHistorySection
            logs={data.recentLogs}
            view="security"
            onTokenChanged={() => loadDashboard(true)}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-black/[0.06] bg-[#F5F5F7] sticky top-0 h-screen transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <SidebarNav
          activePage={activePage}
          expandedGroups={expandedGroups}
          collapsed={sidebarCollapsed}
          lastUpdatedAt={dashboard?.lastUpdatedAt ?? null}
          lastUpdateSource={dashboard?.lastUpdateSource ?? null}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onToggleGroup={handleToggleGroup}
          onSelectPage={navigateToPage}
          onExpandAndSelectGroup={handleExpandAndSelectGroup}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/25 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[272px] max-w-[84vw] bg-[#F5F5F7] h-full border-r border-black/[0.08] z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3.5 right-3 z-20 p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05]"
              aria-label="Fechar menu"
            >
              <X className="w-4 h-4" />
            </button>
            <SidebarNav
              activePage={activePage}
              expandedGroups={expandedGroups}
              collapsed={false}
              lastUpdatedAt={dashboard?.lastUpdatedAt ?? null}
              lastUpdateSource={dashboard?.lastUpdateSource ?? null}
              onToggleGroup={handleToggleGroup}
              onSelectPage={navigateToPage}
              onExpandAndSelectGroup={handleExpandAndSelectGroup}
            />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-[#F5F5F7]/85 backdrop-blur-md border-b border-black/[0.06]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-[#1D1D1F] hover:bg-black/[0.05]"
                aria-label="Abrir menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm truncate">
                <span className="text-[#6E6E73] hidden sm:inline">
                  STUDIO OS
                </span>
                <span className="text-[#86868B] hidden sm:inline">/</span>
                {navContext.subItem ? (
                  <>
                    <span className="text-[#6E6E73] hidden md:inline">
                      {navContext.group.label}
                    </span>
                    <span className="text-[#86868B] hidden md:inline">/</span>
                    <h1 className="font-semibold text-[#1D1D1F] truncate">
                      {navContext.subItem.label}
                    </h1>
                  </>
                ) : (
                  <h1 className="font-semibold text-[#1D1D1F] truncate">
                    {navContext.group.label}
                  </h1>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className="hidden sm:flex items-center gap-1 p-1 bg-black/[0.04] rounded-xl"
                role="group"
                aria-label="Período"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPeriod(opt.key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      period === opt.key
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => loadDashboard(true)}
                disabled={refreshing}
                className="p-2 rounded-xl bg-white border border-black/[0.08] text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors"
                title="Recarregar dados"
                aria-label="Recarregar dados"
              >
                <RefreshCw
                  className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#0071E3]' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => handleOpenMetricModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Atualizar métricas</span>
              </button>
            </div>
          </div>
        </header>

        {/* Workspace Body */}
        <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-6 space-y-6">
          {/* Mobile Period Selector */}
          <div className="flex sm:hidden items-center gap-1 p-1 bg-black/[0.04] rounded-xl overflow-x-auto">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  period === opt.key
                    ? 'bg-white text-[#1D1D1F] shadow-xs'
                    : 'text-[#6E6E73]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Transparent Demo Data Notice */}
          {dashboard?.hasDemoData && (
            <div className="bg-white rounded-2xl border border-black/[0.08] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-[#6E6E73]">
                <span className="font-semibold text-[#1D1D1F]">
                  Dados de demonstração ativos:
                </span>{' '}
                os números iniciais são exemplos fictícios salvos no SQLite. Registre seus dados reais manualmente ou via OpenCode.
              </p>

              {!confirmClearDemo ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearDemo(true)}
                  className="text-xs font-medium text-[#0071E3] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Limpar dados de demonstração
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleClearDemo}
                    disabled={clearingDemo}
                    className="px-3 py-1 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap"
                  >
                    {clearingDemo ? 'Removendo...' : 'Confirmar limpeza'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearDemo(false)}
                    className="px-2.5 py-1 text-xs text-[#6E6E73] hover:text-[#1D1D1F]"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          )}

          {loading && !dashboard ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 bg-white rounded-2xl border border-black/[0.06] animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div className="bg-white rounded-2xl border border-[#DC2626]/20 p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#DC2626]">{error}</p>
              <button
                type="button"
                onClick={() => loadDashboard(false)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D1D1F] rounded-xl"
              >
                Tentar novamente
              </button>
            </div>
          ) : dashboard ? (
            renderMainContent(dashboard)
          ) : null}
        </main>
      </div>

      <MetricEntryModal
        isOpen={modalOpen}
        initialPlatform={modalPlatform}
        onClose={() => setModalOpen(false)}
        onSaved={() => loadDashboard(true)}
      />
    </div>
  );
}
