# Rycos

Base técnica inicial extraída do [prize-flow](/Users/marcelssl/Documents/DEV/repos/prize-flow).

Este repositório é a nova trilha de produto para o `Rycos`, começando com ingestão e estruturação de compras via NFC-e.

## Escopo atual

- API NestJS
- worker assíncrono com `pg-boss`
- Prisma + Postgres
- upload e storage de arquivos
- leitura de QR e OCR fallback
- base para evoluir o domínio de `Validation` para compras e finanças

## Ambiente local

```bash
cp .env.example .env
docker compose up -d
npm install
npm run prisma:generate
```

Valores padrão locais:

- API: `http://localhost:4011`
- Postgres: `127.0.0.1:54321`
- DB: `rycos_dev`
- Prisma schema: `public`
- Jobs schema: `rycos_jobs`

## Deploy no Railway

Guia rápido em `docs/Deploy-railway.md`.

## Próximo passo

Separar o domínio herdado do `prize-flow` e implementar o V0 do Rycos:

- auth demo
- purchase ingestions
- purchase drafts
- purchases
- notifications
