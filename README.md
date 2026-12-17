# SIPSA — Sistema de Previsão e Sazonalidade de Arboviroses

Dashboard em Next.js para visualização e previsão de casos de dengue em Natal/RN, com mapa por bairro, séries históricas (casos e ovitrampas) e previsões via modelo LSTM.

## Pré-requisitos

- Node.js 20+
- Uma instância do [backend SIPSA](#api-backend) rodando (padrão: `http://localhost:8000`)

## Rodando o projeto

```bash
npm install
cp .env.example .env.local   # ajuste NEXT_PUBLIC_API_URL se necessário
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

## API (backend)

O frontend consome a [API SIPSA](https://github.com/SIPSA-PFC/sipsa_backend) pelo cliente em `app/lib/api.ts`,
cujos tipos espelham `src/api/models/schemas.py` do backend. A URL vem de `NEXT_PUBLIC_API_URL`
(veja `.env.example`), com fallback para `http://localhost:8000`. A origem do front precisa estar em
`CORS_ORIGINS` no backend.

**Login:** as rotas de dados exigem token. A tela inicial faz `POST /auth/token` e guarda o token no
`sessionStorage`; um `401` apaga o token e volta para o login. Contas são criadas no backend
(`python -m src.cli create-user <nome>`).

Endpoints usados:

| Endpoint | Onde |
|---|---|
| `POST /auth/token` | login |
| `GET /bairros` | lista de bairros (ids, nomes, distritos, coordenadas) |
| `GET /cidade/casos` | semanas disponíveis (seletor de semana e de ano) |
| `GET /bairros/{id}/casos`, `/bairros/{id}/ovitrampas` | séries do bairro |
| `GET /bairros/{id}/previsao` | previsão e nível de risco do bairro |
| `GET /dashboard` | mapa, alertas e panorama de riscos |
| `GET /resultados` | desempenho do modelo publicado no artigo |

Todas as telas respeitam a **semana de referência** (`as_of`): histórico, previsão e risco usam só
dados observados até ela, e a previsão mostra o observado quando já é conhecido.

O nível de risco vem dos **casos observados** enquanto nenhuma configuração do modelo passar na validação
do backend (`risk_source: "observed"`); nesse caso a previsão aparece como experimental.

## Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | ambiente de desenvolvimento |
| `npm run build` | build de produção |
| `npm run start` | roda o build de produção |
| `npm run lint` | lint (ESLint) |

## Estrutura

- `app/dashboard` — visão geral com mapa e séries por bairro
- `app/relatorios` — relatórios
- `app/lib/api.ts` — cliente e tipos da API
- `app/lib/hooks.ts` — hooks de dados (cancelam a requisição anterior ao trocar filtros) e de sessão
- `app/components` — mapa, sazonalidade e componentes compartilhados
