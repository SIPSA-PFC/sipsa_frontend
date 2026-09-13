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

O frontend consome a [API SIPSA](https://github.com/SIPSA-PFC/sipsa_backend) (casos, ovitrampas e previsões) através do cliente em `app/lib/api.ts`. A URL vem da variável de ambiente `NEXT_PUBLIC_API_URL` (veja `.env.example`), com fallback para `http://localhost:8000` em desenvolvimento.

Endpoints usados: `/casos/{bairro}`, `/ovitrampas/{bairro}`, `/predicao/{bairro}`.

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
- `app/lib/api.ts` — cliente da API externa e lista de bairros de Natal
- `app/mock` — dados mockados usados antes da integração com a API real
