# Studio Analytics — Dashboard de Redes Sociais

Painel centralizado de acompanhamento de crescimento e desempenho para criação de conteúdo e marketing de afiliados (**Instagram**, **TikTok**, **YouTube** e **Shopee**), com armazenamento persistente em **SQLite** e **API HTTP local** pronta para integração com o **OpenCode**.

---

## Estrutura do Projeto

```text
├── server.ts                          # Ponto de entrada Express + Vite / produção
├── server/
│   ├── db/
│   │   └── database.ts                # Conexão SQLite, criação automática de tabelas e seed demo
│   ├── services/
│   │   └── analyticsService.ts        # Agregações, séries históricas, crescimento % e metas
│   ├── routes/
│   │   └── api.ts                     # Rotas REST locais (/api/*)
│   └── connectors/
│       └── types.ts                   # Interfaces preparadas para APIs oficiais futuras
├── shared/
│   └── types.ts                       # Tipos TypeScript compartilhados (backend + frontend)
├── src/
│   ├── App.tsx                        # Layout principal, navegação lateral e cabeçalho
│   ├── index.css                      # Estilos globais Tailwind CSS v4
│   ├── services/
│   │   └── api.ts                     # Cliente HTTP do frontend
│   ├── utils/
│   │   └── format.ts                  # Formatação pt-BR (números, R$, datas, origens)
│   └── components/
│       ├── OverviewSection.tsx        # Visão geral (9 KPIs, gráficos e comparativos)
│       ├── PlatformView.tsx           # Seções individuais (Instagram, TikTok, YouTube, Shopee)
│       ├── GoalsSection.tsx           # Cadastro e acompanhamento de metas
│       ├── MetricEntryModal.tsx       # Formulário manual de registro de métricas
│       └── ApiAndHistorySection.tsx   # Documentação da API OpenCode e histórico de atualizações
├── data/
│   └── studio-analytics.db            # Banco SQLite criado automaticamente na inicialização
└── package.json
```

---

## Execução Local (Windows, Linux e macOS)

### Pré-requisitos
- **Node.js 22+** instalado.

### 1. Instalar dependências
```bash
npm install
```

### 2. Iniciar em modo desenvolvimento
```bash
npm run dev
```
O servidor iniciará em **`http://localhost:3000`** e criará automaticamente o banco SQLite em `data/studio-analytics.db`.

### 3. Modo produção (opcional)
```bash
npm run build
npm start
```

---

## Dados de Demonstração vs. Dados Reais

Na primeira inicialização, o banco SQLite é populado com 30 dias de registros **claramente marcados como demonstração** (`is_demo = 1`) para que todos os gráficos e metas funcionem imediatamente.

Para iniciar com seus dados reais:
- Clique em **"Limpar dados de demonstração"** no topo do painel, ou
- Envie `DELETE http://localhost:3000/api/metrics/demo` via OpenCode / HTTP.

---

## API Local para Integração com OpenCode

Base URL: `http://localhost:3000/api`

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifica funcionamento do servidor e conexão com SQLite |
| `GET` | `/api/dashboard?period=30d` | Retorna visão geral, canais, comparativos e metas (`7d`, `30d`, `90d`, `all`) |
| `GET` | `/api/metrics?platform=instagram` | Consulta registros salvos no SQLite |
| `POST` | `/api/metrics` | Registra novas métricas para uma plataforma e atualiza metas vinculadas |
| `POST` | `/api/metrics/batch` | Registra múltiplas plataformas em uma única requisição |
| `DELETE` | `/api/metrics/demo` | Remove os registros iniciais de demonstração |
| `GET` | `/api/videos?platform=instagram` | Lista conteúdos/vídeos por rede com avaliação de desempenho |
| `POST` | `/api/videos/resolve-url` | Identifica automaticamente plataforma, tipo e metadados pelo link |
| `POST` | `/api/videos` | Cadastra um vídeo/Reels/Short com métricas por conteúdo |
| `PUT` | `/api/videos/:id` | Atualiza métricas de um conteúdo específico |
| `GET` | `/api/goals` | Lista todas as metas cadastradas |
| `POST` | `/api/goals` | Cria uma nova meta |
| `PUT` | `/api/goals/:id` | Atualiza progresso, alvo ou status de uma meta |
| `DELETE` | `/api/goals/:id` | Remove uma meta |
| `GET` | `/api/history?granularity=daily` | Retorna série histórica (`daily`, `weekly`, `monthly`) e log de atualizações |
| `GET` | `/api/connectors` | Lista status dos conectores oficiais preparados para versões futuras |

### Exemplo de envio de métricas (`POST /api/metrics`)

**PowerShell (Windows):**
```powershell
Invoke-RestMethod -Uri "http://localhost:3000/api/metrics" -Method Post -ContentType "application/json" -Body (@{
  platform = "instagram"
  recorded_at = "2026-12-17"
  followers = 1480
  new_followers = 22
  reach = 1940
  views = 2680
  likes = 245
  comments = 31
  posts_count = 1
  source = "opencode-api"
  notes = "Reels produto organizador"
} | ConvertTo-Json)
```

**cURL:**
```bash
curl -X POST http://localhost:3000/api/metrics \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "shopee",
    "recorded_at": "2026-12-17",
    "clicks": 112,
    "orders": 5,
    "products_sold": 7,
    "commission": 44.90,
    "revenue": 561.25,
    "source": "opencode-api"
  }'
```

### Exemplo de criação/atualização de metas

```bash
curl -X POST http://localhost:3000/api/goals \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Alcançar 10 mil visualizações",
    "platform": "all",
    "metric_key": "views",
    "target_value": 10000,
    "unit": "visualizações",
    "auto_sync": true
  }'
```
