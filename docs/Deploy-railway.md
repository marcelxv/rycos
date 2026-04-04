# Deploy no Railway

Este guia prepara o serviço para deploy no Railway usando Nixpacks.

## Serviços

- **API**: usa `npm run start:railway` (configurado no `railway.toml`).
- **Worker**: use o mesmo repositório e defina `APP_ROLE=worker` nas variáveis do serviço.

## Variáveis de ambiente

Configure no Railway:

- `DATABASE_URL` (fornecido pelo plugin de Postgres do Railway)
- `JOBS_SCHEMA` (padrão: `rycos_jobs`)
- `UPLOAD_DIR` (ex.: `/data/uploads` se usar volume persistente)
- `LLM_PROVIDER` e chaves conforme o provider
- `NIXPACKS_NODE_VERSION=24` (se precisar forçar a versão do Node)
- `APP_ROLE`:
  - `api` (default, não precisa setar)
  - `worker` (necessário no serviço de worker)

`PORT` é definido automaticamente pelo Railway.

## Migrações

Defina um **Release Command** no serviço da API:

```
npm run prisma:migrate:deploy
```

Assim as migrações rodam a cada deploy antes de subir a aplicação.

## Uploads e worker

Para evitar erro de arquivo não encontrado em serviços separados (API/worker), o upload é armazenado também no banco (coluna `contentBytes`). Assim o worker lê direto do banco mesmo sem acesso ao filesystem da API.

Se quiser persistência em disco, use volume e defina `UPLOAD_DIR` (ex.: `/data/uploads`) apenas para a API. O worker não depende desse diretório.

## Healthcheck

O endpoint `GET /health` retorna `{ "status": "ok" }` e já está configurado como healthcheck no `railway.toml`.
