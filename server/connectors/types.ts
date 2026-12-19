import type {
  PlatformConnectorInfo,
  PlatformModuleDescriptor,
} from '../../shared/types.ts';

export interface OfficialConnectorConfig {
  providerId: string;
  accessToken?: string;
  accountId?: string;
}

export interface PlatformConnector {
  readonly info: PlatformConnectorInfo;
  isConfigured(): boolean;
}

class ConfiguredLocalConnector implements PlatformConnector {
  readonly info: PlatformConnectorInfo;

  constructor(info: PlatformConnectorInfo) {
    this.info = info;
  }

  isConfigured(): boolean {
    return true;
  }
}

class UnconfiguredPlatformConnector implements PlatformConnector {
  readonly info: PlatformConnectorInfo;

  constructor(info: PlatformConnectorInfo) {
    this.info = info;
  }

  isConfigured(): boolean {
    return false;
  }
}

export const PLATFORM_CONNECTORS: readonly PlatformConnector[] = [
  // Automation & Local API (Active today)
  new ConfiguredLocalConnector({
    id: 'opencode-api',
    name: 'OpenCode API Local',
    category: 'automation',
    officialApiName: 'HTTP REST Local (Express + SQLite)',
    status: 'active',
    targetModule: 'integrations',
    capabilities: [
      'Ingestão de métricas diárias e em lote',
      'Cadastro e atualização de vídeos por link',
      'Leitura de dashboard, metas e séries históricas',
    ],
    dataContract: ['metrics_snapshots', 'content_videos', 'goals', 'update_logs'],
    documentationUrl: '',
    notes: 'Canal ativo hoje para automação local com OpenCode e scripts HTTP.',
  }),

  // Commerce & Affiliate Platforms (Prepared for future APIs)
  new UnconfiguredPlatformConnector({
    id: 'shopee',
    name: 'Shopee Afiliados',
    category: 'commerce',
    officialApiName: 'Shopee Affiliate Open API',
    status: 'not_configured',
    targetModule: 'sales',
    capabilities: [
      'Cliques e pedidos confirmados',
      'Produtos vendidos por item',
      'Comissões, receita e taxa de conversão',
    ],
    dataContract: [
      'metrics_snapshots (shopee)',
      'affiliate_products',
      'product_performance_snapshots',
    ],
    documentationUrl: 'https://affiliate.shopee.com.br/',
    notes: 'Conector reservado para sincronização futura de vendas e desempenho por produto.',
  }),
  new UnconfiguredPlatformConnector({
    id: 'mercadolivre',
    name: 'Mercado Livre Afiliados',
    category: 'commerce',
    officialApiName: 'Mercado Libre Affiliates & Orders API',
    status: 'not_configured',
    targetModule: 'products',
    capabilities: [
      'Catálogo de produtos divulgados',
      'Pedidos atribuídos e comissões',
      'Monitoramento de disponibilidade e preço',
    ],
    dataContract: ['affiliate_products', 'product_performance_snapshots'],
    documentationUrl: 'https://developers.mercadolivre.com.br/',
    notes: 'Estrutura preparada para expansão multi-marketplace no módulo de produtos e vendas.',
  }),
  new UnconfiguredPlatformConnector({
    id: 'amazon',
    name: 'Amazon Associados',
    category: 'commerce',
    officialApiName: 'Amazon Creators & PA-API',
    status: 'not_configured',
    targetModule: 'products',
    capabilities: [
      'Cliques em links de afiliado',
      'Itens enviados e comissão estimada',
      'Ranking de produtos por conversão',
    ],
    dataContract: ['affiliate_products', 'product_performance_snapshots'],
    documentationUrl: 'https://webservices.amazon.com/paapi5/documentation/',
    notes: 'Conector previsto para consolidar vendas de afiliados fora da Shopee.',
  }),

  // Social Media Platforms
  new UnconfiguredPlatformConnector({
    id: 'instagram',
    name: 'Instagram',
    category: 'social',
    officialApiName: 'Instagram Graph API (Meta)',
    status: 'not_configured',
    targetModule: 'social',
    capabilities: ['Seguidores', 'Alcance', 'Visualizações', 'Curtidas', 'Comentários', 'Reels'],
    dataContract: ['metrics_snapshots (instagram)', 'content_videos'],
    documentationUrl: 'https://developers.facebook.com/docs/instagram-api',
    notes: 'Preparado para futura integração OAuth com conta Profissional/Criador.',
  }),
  new UnconfiguredPlatformConnector({
    id: 'tiktok',
    name: 'TikTok',
    category: 'social',
    officialApiName: 'TikTok Display & Research API',
    status: 'not_configured',
    targetModule: 'social',
    capabilities: ['Seguidores', 'Visualizações', 'Curtidas', 'Compartilhamentos', 'Vídeos'],
    dataContract: ['metrics_snapshots (tiktok)', 'content_videos'],
    documentationUrl: 'https://developers.tiktok.com/',
    notes: 'Conector reservado para sincronização futura com TikTok for Developers.',
  }),
  new UnconfiguredPlatformConnector({
    id: 'youtube',
    name: 'YouTube',
    category: 'social',
    officialApiName: 'YouTube Data API v3 & Analytics API',
    status: 'not_configured',
    targetModule: 'social',
    capabilities: ['Inscritos', 'Visualizações', 'Curtidas', 'Vídeos publicados', 'Shorts'],
    dataContract: ['metrics_snapshots (youtube)', 'content_videos'],
    documentationUrl: 'https://developers.google.com/youtube/v3',
    notes: 'Conector reservado para leitura automática de canal; oEmbed público já auxilia na leitura de links.',
  }),
  new UnconfiguredPlatformConnector({
    id: 'facebook',
    name: 'Facebook',
    category: 'social',
    officialApiName: 'Meta Graph API (Pages & Reels)',
    status: 'not_configured',
    targetModule: 'social',
    capabilities: ['Seguidores da página', 'Alcance', 'Visualizações de Reels', 'Engajamento'],
    dataContract: ['metrics_snapshots', 'content_videos'],
    documentationUrl: 'https://developers.facebook.com/docs/pages-api/',
    notes: 'Módulo de navegação e contrato de integração reservados para expansão futura.',
  }),
];

export const PLATFORM_MODULES: readonly PlatformModuleDescriptor[] = [
  {
    id: 'overview',
    order: 1,
    title: 'Dashboard geral',
    description: 'Visão consolidada de toda a operação, audiência, vendas e metas.',
    status: 'active',
    todaySupport: 'Métricas consolidadas, gráficos de evolução e progresso das metas em tempo real.',
    futureCapability: 'Alertas automáticos de oportunidade e anomalias entre canais e produtos.',
    preparedTables: ['metrics_snapshots', 'goals'],
  },
  {
    id: 'sales',
    order: 2,
    title: 'Dashboard de vendas',
    description: 'Acompanhamento de vendas, faturamento, comissões, pedidos e conversões.',
    status: 'active',
    todaySupport: 'Painel de Vendas e comissões (Shopee) via lançamento manual e OpenCode API.',
    futureCapability: 'Sincronização automática multi-plataforma (Shopee, Mercado Livre, Amazon).',
    preparedTables: ['metrics_snapshots', 'product_performance_snapshots'],
  },
  {
    id: 'products',
    order: 3,
    title: 'Inteligência de produtos',
    description: 'Análise do que vende, o que não converte, produtos em alta e retorno por vídeo.',
    status: 'prepared',
    todaySupport: 'Tabelas relacionais no SQLite criadas para catálogo de produtos e snapshots de venda.',
    futureCapability: 'Ranking automático de campeões de venda e identificação de itens com baixo desempenho.',
    preparedTables: ['affiliate_products', 'product_performance_snapshots'],
  },
  {
    id: 'social',
    order: 4,
    title: 'Redes sociais',
    description: 'Audiência, alcance, desempenho por vídeo, engajamento e crescimento por rede.',
    status: 'active',
    todaySupport: 'Instagram, TikTok e YouTube ativos com métricas e rastreio individual por link; Facebook reservado.',
    futureCapability: 'Coleta automática via APIs oficiais da Meta, TikTok e YouTube.',
    preparedTables: ['metrics_snapshots', 'content_videos'],
  },
  {
    id: 'content',
    order: 5,
    title: 'Central de conteúdo',
    description: 'Fluxo completo de ideias, roteiros, produção, calendário e publicações.',
    status: 'partial',
    todaySupport: 'Vídeos produzidos ativo com leitura de links; tabela de pipeline preparada para ideias, roteiros e calendário.',
    futureCapability: 'Conexão direta entre roteiro, vídeo publicado e comissão gerada por produto.',
    preparedTables: ['content_videos', 'content_pipeline_items'],
  },
  {
    id: 'integrations',
    order: 6,
    title: 'Integrações',
    description: 'APIs locais, plataformas comerciais, redes sociais e automações externas.',
    status: 'partial',
    todaySupport: 'API HTTP local para OpenCode, registro de auditoria e diagnóstico do servidor ativos.',
    futureCapability: 'Ativação modular de conectores OAuth/API e relatórios automáticos agendados.',
    preparedTables: ['update_logs', 'app_meta'],
  },
];

export function listConnectors(): PlatformConnectorInfo[] {
  return PLATFORM_CONNECTORS.map((connector) => connector.info);
}

export function listPlatformModules(): PlatformModuleDescriptor[] {
  return [...PLATFORM_MODULES];
}
