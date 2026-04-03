# Deploy Research — PrizeFlow NFC-e

Status: EXPLORE

Base avaliada: [prize-flow](/Users/marcelssl/Documents/DEV/repos/prize-flow)

Data: 2026-03-18

---

## Contexto

O backend atual do `prize-flow` já nasce como arquitetura multi-processo simples:

- API NestJS (`npm run start:api`)
- worker NestJS (`npm run start:worker`)
- Postgres
- storage de uploads em filesystem local (`UPLOAD_DIR`)
- fila em Postgres via `pg-boss`

Arquivos de referência locais:

- [package.json](/Users/marcelssl/Documents/DEV/repos/prize-flow/package.json)
- [.env.example](/Users/marcelssl/Documents/DEV/repos/prize-flow/.env.example)
- [main-api.ts](/Users/marcelssl/Documents/DEV/repos/prize-flow/src/main-api.ts)
- [main-worker.ts](/Users/marcelssl/Documents/DEV/repos/prize-flow/src/main-worker.ts)

Isso significa que o deploy precisa cobrir quatro blocos:

1. banco de dados
2. API pública
3. worker privado/background
4. frontend leve

---

## Requisitos concretos do projeto

### Backend

- Node `>=24.10.0`
- Prisma
- Postgres
- `pg-boss`
- processamento com `sharp`, OCR e QR

### Persistência

Hoje o app escreve arquivos em `UPLOAD_DIR="./data/uploads"`.

Implicação:

- em plataforma com disco efêmero, uploads somem em restart/deploy
- ou precisamos de volume persistente
- ou migramos uploads para object storage

### Processamento

O projeto usa worker separado. Isso é tecnicamente compatível com deploy em plataformas que suportam:

- mais de um serviço por projeto
- comandos de start distintos por serviço
- networking privado
- variáveis de ambiente por serviço

---

## Critérios de avaliação

Para o MVP, os critérios mais relevantes são:

- simplicidade operacional
- suporte a API + worker separados
- Postgres gerenciado ou fácil de subir
- facilidade de configurar env vars
- suporte a volume ou storage alternativo
- custo inicial baixo
- deploy rápido sem reescrever arquitetura

---

## Opção 1: Railway

### Encaixe

Railway encaixa muito bem no shape atual do projeto.

Motivos:

- suporta múltiplos services no mesmo projeto
- permite deploy a partir de GitHub repo, diretório local ou Docker image
- tem variáveis por serviço
- tem volumes persistentes
- tem healthchecks
- permite adicionar Postgres como service do projeto

### Como mapear o projeto

- `api` service
  - comando: `npm run start:api`
- `worker` service
  - comando: `npm run start:worker`
- `postgres` service
- `frontend` service opcional
  - ou hospedar frontend em outra plataforma

### Pontos fortes

- é a opção mais direta para manter a arquitetura atual
- API e worker podem ser services separados
- o serviço recebe `PORT` injetado pela plataforma
- volumes resolvem o `UPLOAD_DIR` se quisermos manter filesystem no MVP

### Pontos de atenção

- storage local em volume funciona para MVP, mas não é o modelo ideal de longo prazo
- se o worker escalar horizontalmente, filesystem local compartilhado deixa de ser boa base

### Leitura prática

Se a meta for colocar o sistema no ar rápido com mínima mudança estrutural, Railway é forte candidato a default.

---

## Opção 2: Render

### Encaixe

Render também encaixa bem porque separa:

- web services
- background workers
- managed Postgres
- persistent disks

### Como mapear o projeto

- web service para API
- background worker para `npm run start:worker`
- Render Postgres
- frontend em Render Static Site ou fora

### Pontos fortes

- conceito de background worker é explícito
- Postgres gerenciado
- persistent disk disponível para web service/worker pagos

### Pontos de atenção

- filesystem padrão é efêmero
- o uso de disk persistente exige plano pago para os serviços que precisam do disco
- pode acabar ligeiramente mais "espalhado" que Railway no setup inicial

### Leitura prática

Render é boa opção se quisermos separar responsabilidades com clareza e manter worker como citizen de primeira classe.

---

## Opção 3: Fly.io

### Encaixe

Fly.io é tecnicamente forte, mas é mais infra-heavy.

O principal mecanismo relevante é `process groups`, que permite rodar múltiplos processos por app com comandos diferentes.

### Como mapear o projeto

- process group `web`
- process group `worker`
- Postgres gerenciado por Fly ou externo
- volume conforme necessidade

### Pontos fortes

- flexível
- bom controle operacional
- adequado para workloads mais customizados

### Pontos de atenção

- maior complexidade operacional
- tende a exigir mais cuidado com `Dockerfile`, `fly.toml`, processos e volumes

### Leitura prática

Faz mais sentido se quisermos mais controle de infra desde cedo. Para este MVP, parece mais complexo que o necessário.

---

## Opção 4: Supabase + compute separado

### Encaixe

Supabase resolve muito bem:

- Postgres gerenciado
- auth
- storage
- cron
- queues em Postgres (`pgmq`)

Mas **não** substitui bem sozinho o runtime pesado do backend atual.

### Ponto crítico

As Edge Functions do Supabase têm limites relevantes no hosted platform:

- memória máxima de `256 MB`
- duração máxima de `150s` no plano free
- restrições para libs Node com multithreading, incluindo exemplos como `sharp`

Para o `prize-flow`, isso pesa porque o projeto usa:

- `sharp`
- OCR
- QR/image processing

### Leitura prática

Supabase é forte como:

- banco gerenciado
- storage
- auth
- fila/cron auxiliares

Mas eu não trataria Supabase Edge Functions como motor principal do pipeline atual.

### Arquitetura sensata com Supabase

- Supabase Postgres
- Supabase Storage
- API/worker rodando em Railway ou Render
- frontend consumindo a API e eventualmente usando Supabase Auth

---

## Frontend

Para o frontend do MVP, as opções mais pragmáticas são:

- Vercel para frontend React/Next leve
- Railway se quisermos tudo no mesmo projeto
- Render Static Site
- Cloudflare Pages

### Recomendação

Se o front for bem leve e separado do backend:

- Vercel costuma ser o caminho mais simples

Se quisermos menos fragmentação operacional:

- Railway para API/worker e talvez frontend também

---

## O problema do upload local

Hoje o app usa `UPLOAD_DIR`.

No MVP existem três caminhos:

### Caminho A: manter disco local com volume

Bom para MVP rápido.

Prós:

- menor mudança no código
- simples para colocar no ar

Contras:

- acopla processamento e arquivos à mesma infra
- pior para múltiplos workers

### Caminho B: mover para object storage

Prós:

- mais correto arquiteturalmente
- melhor para escalar
- API e worker podem ser totalmente stateless

Contras:

- exige adaptação de código agora

### Caminho C: híbrido temporário

- manter volume no primeiro deploy
- migrar para storage depois do piloto

Esse parece o melhor compromisso.

---

## Setup mínimo recomendado

### Opção recomendada para MVP

- Postgres: Railway Postgres ou Supabase Postgres
- API: Railway service
- Worker: Railway service separado
- Frontend: Vercel ou Railway
- Uploads: volume no começo, migração posterior para object storage

### Variante mais simples operacionalmente

Tudo em Railway:

- Postgres
- API
- worker
- volume para uploads
- frontend opcional

### Variante mais "clean" de dados

- Supabase Postgres + Storage
- Railway para API/worker
- Vercel para frontend

Essa segunda variante fica melhor se já quisermos evitar dívida de filesystem.

---

## Recomendação objetiva

### Se o objetivo é lançar rápido

Escolha:

- Railway para API + worker + Postgres
- volume persistente para uploads
- frontend em Vercel ou Railway

Razão:

- menor atrito para o shape atual do código
- quase nenhuma mudança arquitetural obrigatória

### Se o objetivo é já nascer mais limpo

Escolha:

- Supabase para Postgres + Storage
- Railway para API + worker
- frontend em Vercel

Razão:

- banco e storage gerenciados
- compute pesado continua fora das limitações do Supabase Edge

---

## Decisão sugerida

Para este produto, eu escolheria:

1. `Railway` para API e worker
2. `Supabase` apenas se quisermos Postgres/Storage gerenciado separados
3. `Vercel` para frontend leve

Se quisermos uma única plataforma no começo, eu iria de:

**Railway first**

porque isso respeita melhor o backend já existente.

---

## Perguntas que ainda faltam

- Vamos manter `UPLOAD_DIR` com volume no MVP ou migrar já para object storage?
- O frontend precisa autenticação no MVP ou pode operar por `userId` temporário?
- O worker realmente precisa de OCR pesado no primeiro release, ou QR/URL já cobre o uso inicial?

---

## Fontes

- Railway Services: [docs.railway.com/deploy/services](https://docs.railway.com/deploy/services)
- Railway Deployments / ephemeral storage: [docs.railway.com/deployments/reference](https://docs.railway.com/deployments/reference)
- Railway Volumes: [docs.railway.com/volumes/reference](https://docs.railway.com/volumes/reference)
- Railway Using Volumes: [docs.railway.com/guides/volumes](https://docs.railway.com/guides/volumes)
- Railway Variables: [docs.railway.com/develop/variables](https://docs.railway.com/develop/variables)
- Railway Healthchecks: [docs.railway.com/deployments/healthchecks](https://docs.railway.com/deployments/healthchecks)
- Render Background Workers: [render.com/docs/background-workers](https://render.com/docs/background-workers)
- Render Persistent Disks: [render.com/docs/disks](https://render.com/docs/disks)
- Fly.io Multiple Processes: [fly.io/docs/app-guides/multiple-processes](https://fly.io/docs/app-guides/multiple-processes/)
- Supabase Edge Functions: [supabase.com/docs/guides/functions](https://supabase.com/docs/guides/functions)
- Supabase Background Tasks: [supabase.com/docs/guides/functions/background-tasks](https://supabase.com/docs/guides/functions/background-tasks)
- Supabase Function Limits: [supabase.com/docs/guides/functions/limits](https://supabase.com/docs/guides/functions/limits)
- Supabase Queues: [supabase.com/docs/guides/queues](https://supabase.com/docs/guides/queues)
- Supabase PGMQ: [supabase.com/docs/guides/queues/pgmq](https://supabase.com/docs/guides/queues/pgmq)
- Supabase Cron: [supabase.com/docs/guides/cron](https://supabase.com/docs/guides/cron)
- Vercel Frontends: [vercel.com/docs/frameworks/frontend](https://vercel.com/docs/frameworks/frontend)
