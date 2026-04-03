# Próximos Passos — Validação NFC-e para Promoções de Shopping

> Documento de planejamento para evolução do `nf-validator` como backend de validação de cupons fiscais em promoções de sorteio de shopping centers.

## Índice

1. [Contexto](#1-contexto)
2. [O que já temos](#2-o-que-já-temos)
3. [Fase 1 — Decodificação da Chave de Acesso](#3-fase-1--decodificação-da-chave-de-acesso)
4. [Fase 2 — Regras de Negócio da Promoção](#4-fase-2--regras-de-negócio-da-promoção)
5. [Fase 3 — Gestão de Participantes e Cupons](#5-fase-3--gestão-de-participantes-e-cupons)
6. [Fase 4 — Sorteio e Prêmios](#6-fase-4--sorteio-e-prêmios)
7. [Fase 5 — Compliance e Auditoria](#7-fase-5--compliance-e-auditoria)
8. [Modelo de Dados](#8-modelo-de-dados)
9. [Novos Reason Codes](#9-novos-reason-codes)
10. [Requisitos Regulatórios](#10-requisitos-regulatórios)
11. [Considerações Técnicas](#11-considerações-técnicas)

---

## 1. Contexto

### Como funciona uma promoção de sorteio de shopping

1. O shopping obtém **autorização da SEAE** (Secretaria de Avaliação, Planejamento, Energia e Loteria, vinculada ao Ministério da Fazenda) conforme Lei 5.768/1971.
2. Durante o período promocional (Natal, Dia das Mães, etc.), clientes compram em lojas participantes e recebem NFC-e (cupom fiscal eletrônico).
3. O cliente registra a nota via **QR code** (totem, app ou site do shopping).
4. O sistema valida a nota contra a SEFAZ e aplica regras de negócio (loja participante, valor mínimo, período, etc.).
5. Se aprovada, o sistema gera **cupons de sorteio** (ex: cada R$100 = 1 cupom).
6. O sorteio é vinculado à **Loteria Federal** (obrigatório por lei).
7. Vencedores resgatam prêmios no shopping (prazo de 180 dias).

### Por que esta API é o ponto de partida ideal

O `nf-validator` já resolve o **core de autenticação fiscal** — a parte mais complexa e técnica do problema. As próximas fases adicionam camadas de regra de negócio e gestão, que são comparativamente mais simples.

---

## 2. O que já temos

### Capacidades atuais

| Capacidade | Status | Detalhes |
|---|---|---|
| Validação NFC-e via QR code URL | Funcionando | Consulta direta na SEFAZ, resultado `VALID`/`NOT_VALID` |
| Parsing de resposta HTML da SEFAZ | Funcionando | Suporte a SEFAZ-SP (HTML) e respostas XML |
| Extração de campos da NFC-e | Funcionando | CNPJ emitente, valor total, data emissão, chave de acesso |
| Detecção de NFC-e cancelada/denegada | Funcionando | Via elementos do HTML da SEFAZ |
| Validação do dígito verificador (mod-11) | Funcionando | Posição 44 da chave de acesso |
| Leitura de QR code de imagens | Funcionando | ZBar WASM + sharp, com fallback LLM/OCR |
| Extração via OCR + LLM | Funcionando | Tesseract + DeepSeek para fotos sem QR legível |
| Decodificação de `%7C` em URLs | Funcionando | URLs com pipe URL-encoded |

### Fluxos implementados

```
1. QR code URL (direto ou via qrContent) → SEFAZ → VALID/NOT_VALID
2. Foto com QR legível → ZBar detecta → SEFAZ → VALID/NOT_VALID
3. Foto sem QR legível → OCR/LLM → INCONCLUSIVE (com dados extraídos)
4. XML de NF-e → Parse + validações → VALID/NOT_VALID
```

### Campos já extraídos (`ExtractedFields`)

- `accessKey` — Chave de acesso (44 dígitos)
- `issuerCnpjCpf` — CNPJ do emitente
- `recipientCnpjCpf` — CPF/CNPJ do destinatário
- `totalValue` — Valor total
- `issueDate` — Data de emissão
- `documentType` — Tipo do documento (NFE, NFCE, NFSE, CTE)
- `state` — UF

---

## 3. Fase 1 — Decodificação da Chave de Acesso

> **Prioridade: Alta** | **Esforço: Baixo** | **Impacto: Alto**

A chave de acesso de 44 dígitos contém informações estruturadas que permitem pré-validação instantânea sem consultar a SEFAZ.

### Estrutura da chave de acesso

| Posição | Tamanho | Campo | Descrição | Uso na promoção |
|---|---|---|---|---|
| 1–2 | 2 | `cUF` | Código IBGE da UF | Validar UF do shopping |
| 3–4 | 2 | `AA` | Ano de emissão | Validar período |
| 5–6 | 2 | `MM` | Mês de emissão | Validar período |
| 7–20 | 14 | `CNPJ` | CNPJ do emitente | Validar loja participante |
| 21–22 | 2 | `mod` | Modelo do documento | Deve ser `65` (NFC-e) |
| 23–25 | 3 | `serie` | Série da nota | Informativo |
| 26–34 | 9 | `nNF` | Número da nota | Deduplicação |
| 35 | 1 | `tpEmis` | Tipo de emissão | `1` = normal |
| 36–43 | 8 | `cNF` | Código numérico aleatório | Unicidade |
| 44 | 1 | `cDV` | Dígito verificador | Validação mod-11 |

### Tabela de códigos UF (IBGE)

| Código | UF | Código | UF | Código | UF |
|---|---|---|---|---|---|
| 11 | RO | 27 | AL | 35 | **SP** |
| 12 | AC | 28 | SE | 41 | PR |
| 13 | AM | 29 | BA | 42 | SC |
| 14 | RR | 31 | MG | 43 | RS |
| 15 | PA | 32 | ES | 50 | MS |
| 16 | AP | 33 | RJ | 51 | MT |
| 17 | TO | 21 | MA | 52 | GO |
| 22 | PI | 23 | CE | 53 | DF |
| 24 | RN | 25 | PB | 26 | PE |

### Tarefas

- [ ] Criar `src/validations/nfe/accessKeyDecoder.ts`
  - Função `decodeAccessKey(key: string)` que retorna os campos parsed
  - Validação de formato (44 dígitos numéricos)
  - Validação do dígito verificador (mod-11, já existe)
  - Lookup de UF pelo código IBGE
- [ ] Integrar no `nfce.engine.ts` para enriquecer `ExtractedFields` diretamente da chave
- [ ] Adicionar campos ao `ExtractedFields`: `documentModel`, `invoiceNumber`, `invoiceSeries`
- [ ] Testes unitários para o decoder

### Valor imediato

Com a decodificação da chave, é possível fazer **pré-validação em < 1ms** (antes de consultar a SEFAZ):
- CNPJ do emitente → checar na lista de lojas participantes
- Modelo 65 → confirmar que é NFC-e
- AAMM → confirmar que está no período da promoção
- cUF → confirmar que é do estado correto

---

## 4. Fase 2 — Regras de Negócio da Promoção

> **Prioridade: Alta** | **Esforço: Médio** | **Impacto: Alto**

### Configuração da promoção

Cada promoção terá:

| Parâmetro | Tipo | Exemplo |
|---|---|---|
| `name` | string | "Natal Premiado 2026" |
| `seaeAuthNumber` | string | "SEAE/MF nº 01.234/2026" |
| `startDate` | datetime | 2026-11-15T00:00:00 |
| `endDate` | datetime | 2026-12-31T23:59:59 |
| `minPurchaseValue` | decimal | 50.00 |
| `couponThreshold` | decimal | 100.00 (cada R$100 = 1 cupom) |
| `maxCouponsPerDay` | int | 10 |
| `requiredState` | string | "SP" |
| `requiredDocumentModel` | int | 65 |
| `allowedPaymentMultipliers` | json | `[{ "method": "credit", "multiplier": 2 }]` |
| `excludedCfops` | string[] | CFOPs excluídos |

### Lojas participantes

Lista de CNPJs das lojas do shopping que participam da promoção. Pode incluir:
- CNPJ
- Nome fantasia
- Categoria (para exclusões ou multiplicadores)
- Flag de ativo/inativo

### Pipeline de validação proposto

```
Recebe chave de acesso ou QR code
  │
  ├─ [1] Decode da chave (instantâneo, < 1ms)
  │     ├─ Modelo = 65? (NFC-e)
  │     ├─ UF correta?
  │     ├─ AAMM dentro do período?
  │     ├─ CNPJ na lista de lojas?
  │     └─ Check digit válido?
  │
  ├─ [2] Deduplicação (DB lookup)
  │     └─ Chave já cadastrada?
  │
  ├─ [3] Consulta SEFAZ (rede, ~1-5s)
  │     ├─ Nota autorizada?
  │     ├─ Não cancelada?
  │     └─ Extrai valor total e data exata
  │
  ├─ [4] Regras de valor
  │     ├─ Valor >= mínimo?
  │     └─ Calcula nº de cupons
  │
  └─ [5] Regras de participante
        ├─ CPF válido e 18+?
        └─ Limite diário não excedido?
```

A ordem é proposital: **validações baratas primeiro** (decode, deduplicação) para rejeitar rápido e economizar chamadas à SEFAZ.

### Tarefas

- [ ] Criar model `Promotion` no Prisma
- [ ] Criar model `ParticipatingStore` no Prisma
- [ ] CRUD de promoções (`/api/promotions`)
- [ ] CRUD de lojas participantes (`/api/promotions/:id/stores`)
- [ ] Criar `PromotionValidationEngine` com o pipeline acima
- [ ] Endpoint `POST /api/promotions/:id/register` para registro de nota
- [ ] Testes para cada regra de validação isoladamente

---

## 5. Fase 3 — Gestão de Participantes e Cupons

> **Prioridade: Média** | **Esforço: Médio** | **Impacto: Alto**

### Participante

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `cpf` | string(11) | Sim | Validação de CPF (dígitos verificadores) |
| `name` | string | Sim | Nome completo |
| `email` | string | Sim | Para notificação de premiação |
| `phone` | string | Sim | Celular com DDD |
| `birthDate` | date | Sim | Deve ser 18+ (Lei 14.027/2020) |
| `acceptedTerms` | boolean | Sim | Aceite do regulamento |
| `acceptedTermsAt` | datetime | Sim | Data/hora do aceite |

### Cupom de sorteio

| Campo | Tipo | Observação |
|---|---|---|
| `number` | string | Número sequencial do cupom (ex: "000001") |
| `promotionId` | FK | Promoção vinculada |
| `participantId` | FK | Participante que registrou |
| `validationId` | FK | Validação da nota que gerou o cupom |
| `lotterySeriesId` | FK | Série da Loteria Federal para sorteio |
| `value` | decimal | Valor da nota que gerou este cupom |
| `multiplier` | int | Multiplicador aplicado (1x, 2x, 3x) |
| `createdAt` | datetime | Data de geração |

### Cálculo de cupons

```
cupons = floor(totalValue / couponThreshold) * multiplier

Exemplo:
  Compra de R$ 350,00 em loja participante
  couponThreshold = R$ 100,00
  Pagamento no crédito (multiplicador 2x)
  → floor(350 / 100) = 3
  → 3 × 2 = 6 cupons
```

### Tarefas

- [ ] Criar model `Participant` no Prisma (com validação de CPF)
- [ ] Criar model `Coupon` no Prisma
- [ ] CRUD de participantes (`/api/participants`)
- [ ] Endpoint de registro de nota com geração automática de cupons
- [ ] Endpoint de consulta de cupons por participante
- [ ] Validação de idade (18+)
- [ ] Validação de CPF (dígitos verificadores)
- [ ] Limite diário de cupons por CPF

---

## 6. Fase 4 — Sorteio e Prêmios

> **Prioridade: Média** | **Esforço: Médio** | **Impacto: Médio**

### Vinculação com Loteria Federal

Por lei (Art. 1 §4 da Lei 5.768/1971), o sorteio deve ser baseado nos resultados da Loteria Federal. O mecanismo típico:

1. Cada cupom recebe um número sequencial
2. O resultado da Loteria Federal (5 dígitos) é usado como base
3. O cupom cujo número (ou parte dele) coincide com a extração é o vencedor

### Prêmios

| Campo | Tipo | Observação |
|---|---|---|
| `description` | string | "Carro 0km Modelo X" |
| `value` | decimal | Valor estimado do prêmio (para SEAE) |
| `drawDate` | date | Data do sorteio |
| `lotteryDrawNumber` | int | Nº da extração da Loteria Federal |
| `winnerId` | FK | Participante vencedor (preenchido após sorteio) |
| `winningCouponId` | FK | Cupom premiado |
| `claimedAt` | datetime | Data de resgate (prazo: 180 dias) |
| `status` | enum | `PENDING` / `DRAWN` / `CLAIMED` / `EXPIRED` |

### Tarefas

- [ ] Criar model `Draw` e `Prize` no Prisma
- [ ] Endpoint para registrar resultado de sorteio
- [ ] Lógica de matching cupom ↔ extração Loteria Federal
- [ ] Endpoint de consulta de resultados
- [ ] Notificação de vencedores (email/SMS)
- [ ] Controle de prazo de resgate (180 dias → status `EXPIRED`)
- [ ] Relatório de prêmios não resgatados (revertem ao Tesouro Nacional)

---

## 7. Fase 5 — Compliance e Auditoria

> **Prioridade: Alta (para ir a produção)** | **Esforço: Médio** | **Impacto: Crítico**

### Requisitos de auditoria (SEAE)

A SEAE pode solicitar **prestação de contas** a qualquer momento. O sistema deve manter:

- [ ] Log de todas as validações (aceitas e rejeitadas) com timestamp
- [ ] Log de todos os cupons gerados com vínculo à nota fiscal
- [ ] Registro de todos os participantes com data de aceite do regulamento
- [ ] Resultado de cada sorteio com número da Loteria Federal
- [ ] Status de resgate de cada prêmio
- [ ] Trail de alterações em configurações da promoção

### Relatórios necessários

| Relatório | Uso |
|---|---|
| Notas registradas por período | Prestação de contas SEAE |
| Cupons gerados por participante | Auditoria de limites |
| Notas rejeitadas com motivo | Transparência |
| Prêmios sorteados e status de resgate | Prestação de contas SEAE |
| Prêmios não resgatados (> 180 dias) | Reporte ao Tesouro Nacional |

### LGPD

- [ ] Política de privacidade vinculada ao cadastro
- [ ] Consentimento explícito para tratamento de dados
- [ ] Endpoint de exclusão de dados pessoais (direito ao esquecimento)
- [ ] Criptografia de CPF em repouso
- [ ] Log de acesso a dados pessoais

### Detecção de fraude

- [ ] Mesma chave de acesso registrada por diferentes CPFs → rejeitar
- [ ] Volume anormal de registros por CPF em curto período → flag
- [ ] Notas com valor muito próximo ao threshold (ex: R$99,99) → monitorar
- [ ] Notas emitidas em contingência (`tpEmis != 1`) → flag para revisão manual

---

## 8. Modelo de Dados

### Diagrama de entidades (proposta)

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Promotion  │────<│ ParticipatingStore│     │   Participant   │
│             │     └──────────────────┘     │                 │
│ id          │                              │ id              │
│ name        │     ┌──────────────────┐     │ cpf             │
│ seaeAuth    │────<│   Validation     │     │ name            │
│ startDate   │     │                  │     │ email           │
│ endDate     │     │ id               │     │ phone           │
│ minValue    │     │ accessKey        │     │ birthDate       │
│ threshold   │     │ verdict          │     └────────┬────────┘
│ maxPerDay   │     │ totalValue       │              │
│ state       │     │ issuerCnpj       │              │
└─────────────┘     └───────┬──────────┘     ┌────────┴────────┐
                            │                │     Coupon       │
                            │                │                 │
                            └───────────────>│ id              │
                                             │ number          │
                     ┌──────────────────┐    │ promotionId     │
                     │      Draw        │    │ participantId   │
                     │                  │    │ validationId    │
                     │ id               │    │ multiplier      │
                     │ promotionId      │    │ value           │
                     │ lotteryNumber    │    └─────────────────┘
                     │ drawDate         │
                     └───────┬──────────┘
                             │
                     ┌───────┴──────────┐
                     │      Prize       │
                     │                  │
                     │ id               │
                     │ drawId           │
                     │ description      │
                     │ winnerId         │
                     │ winningCouponId  │
                     │ claimedAt        │
                     │ status           │
                     └──────────────────┘
```

---

## 9. Novos Reason Codes

Adições ao tipo `ValidationReasonCode` existente:

```typescript
// Regras de promoção
| 'STORE_NOT_PARTICIPATING'    // CNPJ do emitente não está na lista de lojas participantes
| 'OUTSIDE_PROMOTION_PERIOD'   // Data de emissão fora do período da promoção
| 'BELOW_MINIMUM_VALUE'        // Valor total abaixo do mínimo exigido
| 'ALREADY_REGISTERED'         // Chave de acesso já cadastrada nesta promoção
| 'INVALID_DOCUMENT_MODEL'     // Documento não é NFC-e (modelo 65)
| 'GEOGRAPHIC_MISMATCH'        // UF da nota não corresponde ao estado do shopping
| 'DAILY_LIMIT_EXCEEDED'       // Participante excedeu limite diário de cupons
| 'EXCLUDED_CATEGORY'          // CFOP ou NCM em lista de exclusão

// Participante
| 'PARTICIPANT_UNDERAGE'       // Participante menor de 18 anos
| 'INVALID_CPF'                // CPF inválido (dígitos verificadores)
```

---

## 10. Requisitos Regulatórios

### Legislação aplicável

| Lei | Tema | Pontos-chave |
|---|---|---|
| **Lei 5.768/1971** | Distribuição gratuita de prêmios | Autorização SEAE obrigatória; sorteio pela Loteria Federal; prêmios não podem ser em dinheiro; prêmios não resgatados em 180 dias revertem ao Tesouro |
| **Lei 14.027/2020** | Modernização | Participação digital obrigatória via CPF; proibido menores de 18 anos |
| **Lei 14.790/2023** | Penalidades | Multas de até 100% do valor dos prêmios; proibição de até 2 anos para promoções não autorizadas |
| **LGPD (Lei 13.709/2018)** | Proteção de dados | Consentimento para tratamento; minimização de dados; direito ao esquecimento |

### Processo de autorização (shopping)

1. Submeter plano no SCPC (Sistema de Controle de Promoção Comercial) da SEAE
2. Pagar taxas
3. Fornecer regulamento completo (período, regras, prêmios, lojas, datas de sorteio)
4. Obter Certificado de Autorização
5. Publicar regulamento oficial com nº da autorização
6. Após promoção: submeter prestação de contas à SEAE

### Entidade reguladora

**SEAE** — Secretaria de Avaliação, Planejamento, Energia e Loteria (Ministério da Fazenda). Anteriormente conhecida como SECAP e SRE.

**CAIXA Econômica Federal** — Fornece resultados da Loteria Federal usados nos sorteios.

---

## 11. Considerações Técnicas

### Performance

- Decodificação da chave de acesso: **< 1ms** (local, sem rede)
- Consulta de deduplicação: **< 10ms** (índice único no `accessKey`)
- Consulta SEFAZ: **1-15s** (dependendo do estado, pode ter picos)
- Recomendação: fazer validações locais primeiro, SEFAZ por último

### Escalabilidade para período promocional

Promoções de Natal podem ter **picos de milhares de registros por hora**:
- [ ] Cache de consultas SEFAZ já feitas (mesma chave = mesmo resultado)
- [ ] Rate limiting por IP/CPF para proteção contra abuso
- [ ] Queue (pg-boss) já está implementada — adequada para picos
- [ ] Considerar réplica de leitura do banco para consultas

### Multi-tenancy

Para atender múltiplos shoppings:
- [ ] Cada promoção é isolada (shopping A não vê dados do shopping B)
- [ ] API keys por tenant/shopping
- [ ] Dados segregados por `promotionId` em todas as tabelas

### Endpoints propostos (resumo)

```
POST   /api/promotions                        Criar promoção
GET    /api/promotions/:id                     Consultar promoção
PATCH  /api/promotions/:id                     Atualizar promoção

POST   /api/promotions/:id/stores              Adicionar loja participante
GET    /api/promotions/:id/stores              Listar lojas
DELETE /api/promotions/:id/stores/:cnpj        Remover loja

POST   /api/promotions/:id/register            Registrar nota (validar + gerar cupons)
GET    /api/promotions/:id/registrations        Listar notas registradas

POST   /api/participants                       Cadastrar participante
GET    /api/participants/:cpf/coupons           Consultar cupons do participante

POST   /api/promotions/:id/draws                Registrar sorteio
GET    /api/promotions/:id/draws/:drawId        Consultar resultado
PATCH  /api/promotions/:id/prizes/:prizeId      Atualizar status do prêmio

GET    /api/promotions/:id/reports/summary       Relatório resumo
GET    /api/promotions/:id/reports/audit          Relatório para SEAE
```

---

## Ordem de execução sugerida

| Ordem | Fase | Esforço | Dependência |
|---|---|---|---|
| 1 | Decodificação da chave de acesso | 1-2 dias | Nenhuma |
| 2 | Model Promotion + ParticipatingStore | 2-3 dias | Fase 1 |
| 3 | Pipeline de validação com regras de negócio | 3-5 dias | Fase 2 |
| 4 | Model Participant + Coupon + geração | 3-5 dias | Fase 3 |
| 5 | Sorteio e prêmios | 3-5 dias | Fase 4 |
| 6 | Compliance, auditoria e relatórios | 5-7 dias | Fase 5 |
| **Total estimado** | | **17-27 dias** | |
