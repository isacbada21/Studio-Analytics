import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bot,
  Brain,
  Calendar,
  CalendarClock,
  Compass,
  Cpu,
  FileBarChart2,
  FileText,
  Film,
  FolderKanban,
  History,
  Image,
  Instagram,
  LayoutGrid,
  Lightbulb,
  Package,
  Plug,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  Users,
  Video,
  Youtube,
} from 'lucide-react';

export type NavGroupId =
  | 'overview'
  | 'content'
  | 'social'
  | 'products'
  | 'sales'
  | 'growth'
  | 'reports'
  | 'ai'
  | 'automation'
  | 'integrations';

export type NavPageId =
  | 'overview'
  | 'content-ideas'
  | 'content-planning'
  | 'content-scripts'
  | 'content-videos'
  | 'content-assets'
  | 'content-publications'
  | 'content-calendar'
  | 'social-instagram'
  | 'social-tiktok'
  | 'social-youtube'
  | 'social-facebook'
  | 'products-catalog'
  | 'products-mining'
  | 'sales-dashboard'
  | 'sales-shopee'
  | 'sales-audience'
  | 'growth-goals'
  | 'growth-evolution'
  | 'reports-hub'
  | 'ai-center'
  | 'ai-memory'
  | 'ai-config'
  | 'agent-tasks'
  | 'automation-schedules'
  | 'integrations-status'
  | 'integrations-api'
  | 'integrations-connectors'
  | 'integrations-history'
  | 'integrations-security';

export interface NavSubItem {
  id: NavPageId;
  label: string;
  icon: LucideIcon;
}

export interface NavGroup {
  id: NavGroupId;
  label: string;
  icon: LucideIcon;
  directPageId?: NavPageId;
  items?: NavSubItem[];
}

export const NAVIGATION_TREE: NavGroup[] = [
  {
    id: 'overview',
    label: 'Visão geral',
    icon: LayoutGrid,
    directPageId: 'overview',
  },
  {
    id: 'content',
    label: 'Conteúdo',
    icon: FolderKanban,
    items: [
      { id: 'content-ideas', label: 'Ideias', icon: Lightbulb },
      { id: 'content-planning', label: 'Planejamento', icon: SlidersHorizontal },
      { id: 'content-scripts', label: 'Roteiros', icon: FileText },
      { id: 'content-videos', label: 'Vídeos', icon: Film },
      { id: 'content-assets', label: 'Imagens e materiais', icon: Image },
      { id: 'content-publications', label: 'Publicações', icon: Send },
      { id: 'content-calendar', label: 'Calendário editorial', icon: Calendar },
    ],
  },
  {
    id: 'social',
    label: 'Redes sociais',
    icon: Share2,
    items: [
      { id: 'social-instagram', label: 'Instagram', icon: Instagram },
      { id: 'social-tiktok', label: 'TikTok', icon: Video },
      { id: 'social-youtube', label: 'YouTube', icon: Youtube },
      { id: 'social-facebook', label: 'Facebook', icon: Share2 },
    ],
  },
  {
    id: 'products',
    label: 'Produtos',
    icon: Package,
    items: [
      { id: 'products-catalog', label: 'Catálogo de produtos', icon: Package },
      { id: 'products-mining', label: 'Mineração de produtos', icon: Compass },
    ],
  },
  {
    id: 'sales',
    label: 'Vendas',
    icon: ShoppingBag,
    items: [
      { id: 'sales-dashboard', label: 'Painel comercial', icon: ShoppingBag },
      { id: 'sales-shopee', label: 'Shopee Afiliados', icon: TrendingUp },
      { id: 'sales-audience', label: 'Clientes e audiência', icon: Users },
    ],
  },
  {
    id: 'growth',
    label: 'Metas e crescimento',
    icon: Target,
    items: [
      { id: 'growth-goals', label: 'Metas personalizadas', icon: Target },
      { id: 'growth-evolution', label: 'Evolução dos canais', icon: TrendingUp },
    ],
  },
  {
    id: 'reports',
    label: 'Relatórios',
    icon: FileBarChart2,
    directPageId: 'reports-hub',
  },
  {
    id: 'ai',
    label: 'Central de IA',
    icon: Sparkles,
    items: [
      { id: 'ai-center', label: 'Análises inteligentes', icon: Sparkles },
      { id: 'ai-memory', label: 'Memória persistente', icon: Brain },
      { id: 'ai-config', label: 'Configuração NVIDIA API', icon: Cpu },
    ],
  },
  {
    id: 'automation',
    label: 'OpenCode e automações',
    icon: Bot,
    items: [
      { id: 'agent-tasks', label: 'Tarefas do OpenCode', icon: Bot },
      { id: 'automation-schedules', label: 'Agendamentos', icon: CalendarClock },
    ],
  },
  {
    id: 'integrations',
    label: 'API e integrações',
    icon: Terminal,
    items: [
      { id: 'integrations-status', label: 'Monitoramento e saúde', icon: Activity },
      { id: 'integrations-api', label: 'API local e OpenCode', icon: Terminal },
      { id: 'integrations-connectors', label: 'Conectores e módulos', icon: Plug },
      { id: 'integrations-history', label: 'Histórico de logs', icon: History },
      { id: 'integrations-security', label: 'Segurança e acessos', icon: ShieldCheck },
    ],
  },
];

export function findNavContext(pageId: NavPageId): {
  group: NavGroup;
  subItem: NavSubItem | null;
} {
  for (const group of NAVIGATION_TREE) {
    if (group.directPageId === pageId) {
      return { group, subItem: null };
    }
    const found = group.items?.find((item) => item.id === pageId);
    if (found) {
      return { group, subItem: found };
    }
  }
  return { group: NAVIGATION_TREE[0], subItem: null };
}
