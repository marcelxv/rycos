## 1.Architecture design
```mermaid
graph TD
  U["User Browser"] --> W["React Web Portal (optional)"]
  W --> API["API Service (NestJS)"]
  API --> Q["Queue/Worker (same service)"]
  Q --> V["Validation Engine"]
  V --> DB["PostgreSQL"]
  V --> ST["Object Storage (S3-compatible)"]
  V --> OCR["OCR/QR Extractor"]
  V --> SEFAZ["SEFAZ / Portais de Consulta (online check)"]

  subgraph "Frontend Layer"
    W
  end

  subgraph "Backend Layer"
    API
    Q
    V
    OCR
  end

  subgraph "Data Layer"
    DB
    ST
  end

  subgraph "External Services"
    SEFAZ
  end
```

## 2.Technology Description
- Frontend (opcional): React@18 + vite + tailwindcss@3
- Backend: Node.js + NestJS + TypeScript
- Database: PostgreSQL
- Storage: S3-compatible (AWS S3/MinIO)
- OCR/QR: Tesseract (self-host) + leitor de QR/Barcode
- XML/NFe: parsing (fast-xml-parser) + validação de assinatura XML (xml-crypto / libs equivalentes)
- Integrações: cliente SOAP/HTTP para consulta online (quando habilitada)

## 3.Route definitions
| Route | Purpose |
|-------|---------|
| /login | Autenticar usuário |
| /validar | Upload e início do processamento |
| /resultados/:id | Veredito + evidências |
| /historico | Lista e filtros |
| /admin | Configurações e auditoria (se habilitado) |

## 4.API definitions (If it includes backend services)
### 4.1 Core API
Criar validação
```
POST /api/validations
```
Request:
| Param Name| Param Type | isRequired | Description |
|---|---|---|---|
| userId | string | true | ID do usuário dono da validação |
| inputType | 'NFE_XML' \| 'SCAN' | true | Tipo de entrada |
| fileId | string | true | ID do arquivo armazenado |

Response:
| Param Name| Param Type | Description |
|---|---|---|
| validationId | string | Identificador da execução |
| status | 'QUEUED' \| 'PROCESSING' \| 'DONE' \| 'FAILED' | Estado atual |

Consultar resultado
```
GET /api/validations/:id
```
Response (shape principal):
```ts
type ValidationVerdict = 'VALID' | 'NOT_VALID' | 'INCONCLUSIVE'

type ValidationReasonCode =
  | 'XML_SIGNATURE_INVALID'
  | 'XML_SCHEMA_INVALID'
  | 'ACCESS_KEY_INVALID'
  | 'SEFAZ_NOT_FOUND'
  | 'SEFAZ_STATUS_NOT_AUTHORIZED'
  | 'USER_MISMATCH'
  | 'OCR_LOW_CONFIDENCE'

type ValidationResult = {
  id: string
  userId: string
  inputType: 'NFE_XML' | 'SCAN'
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED'
  verdict?: ValidationVerdict
  reasons?: { code: ValidationReasonCode; message: string }[]
  extracted?: {
    accessKey?: string
    issuerCnpjCpf?: string
    recipientCnpjCpf?: string
    totalValue?: string
    issueDate?: string
  }
  evidenceRefs?: { type: 'FILE' | 'JSON'; uri: string }[]
  createdAt: string
}
```

## 5.Server architecture diagram (If it includes backend services)
```mermaid
graph TD
  C["Controller (HTTP)"] --> S["Service (Orquestração)"]
  S --> E["Validation Engine"]
  E --> R["Repository"]
  R --> D["PostgreSQL"]
  E --> O["Object Storage"]
  E --> X["SEFAZ Client"]

  subgraph "Server"
    C
    S
    E
    R
  end
```

## 6.Data model(if applicable)
### 6.1 Data model definition
```mermaid
erDiagram
  USERS ||--o{ VALIDATIONS : has
  FILES ||--o{ VALIDATIONS : input

  USERS {
    uuid id
    string email
    string password_hash
    string cpf_cnpj
    datetime created_at
  }
  FILES {
    uuid id
    string storage_uri
    string mime_type
    string sha256
    datetime created_at
  }
  VALIDATIONS {
    uuid id
    uuid user_id
    uuid file_id
    string input_type
    string status
    string verdict
    json extracted_json
    json reasons_json
    datetime created_at
  }
```

### 6.2 Data Definition Language
Users (users)
```
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  cpf_cnpj TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```
Validations (validations)
```
CREATE TABLE validations (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  file_id UUID NOT NULL,
  input_type TEXT NOT NULL,
  status TEXT NOT NULL,
  verdict TEXT,
  extracted_json JSONB,
  reasons_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```
Files (files)
```
CREATE TABLE files (
  id UUID PRIMARY KEY,
  storage_uri TEXT NOT NULL,
  mime_type TEXT NOT