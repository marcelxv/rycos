# Deploy no Railway

Este guia prepara o serviço para deploy no Railway usando Nixpacks.

## Serviços

- **API**: usa `npm run start` (configurado no `railway.toml`).
- **Worker**: crie um segundo serviço apontando para o mesmo repositório e sobrescreva o start command para `npm run start:worker`.

## Variáveis de ambiente

Configure no Railway:

- `DATABASE_URL` (fornecido pelo plugin de Postgres do Railway)
- `JOBS_SCHEMA` (padrão: `rycos_jobs`)
- `UPLOAD_DIR` (ex.: `/data/uploads` se usar volume persistente)
- `LLM_PROVIDER` e chaves conforme o provider
- `NIXPACKS_NODE_VERSION=24` (se precisar forçar a versão do Node)

`PORT` é definido automaticamente pelo Railway.

## Migrações

Defina um **Release Command** no serviço da API:

```
npm run prisma:migrate:deploy
```

Assim as migrações rodam a cada deploy antes de subir a aplicação.

## Healthcheck

O endpoint `GET /health` retorna `{ "status": "ok" }` e já está configurado como healthcheck no `railway.toml`.
