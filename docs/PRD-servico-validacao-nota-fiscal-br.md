## 1. Product Overview
Serviço independente para processar Nota Fiscal do Brasil (scan físico/PDF e NFe XML) e retornar um veredito **VALID/NOT VALID**.
Valida autenticidade do documento e se os dados da NF conferem com o usuário (ex.: CPF/CNPJ do destinatário).

## 2. Core Features

### 2.1 User Roles
| Role | Registration Method | Core Permissions |
|------|---------------------|------------------|
| Usuário | Email + senha (ou SSO futuro) | Enviar NF (scan/XML), ver resultado, consultar histórico, baixar evidências básicas |
| Admin | Convite/manual | Ver auditoria, configurar validação online, gerenciar usuários/limites |

### 2.2 Feature Module
1. **Login & Cadastro**: autenticação, recuperação de senha.
2. **Validar Nota Fiscal**: upload de scan/PDF/XML, seleção do “dono” (usuário), envio para processamento, acompanhamento do status.
3. **Resultado da Validação**: veredito VALID/NOT VALID, razões e evidências (chave, assinatura, protocolo, consulta online).
4. **Histórico**: lista pesquisável de validações, filtros por status/data, reprocessar e exportar relatório.

### 2.3 Page Details
| Page Name | Module Name | Feature description |
|-----------|-------------|---------------------|
| Login & Cadastro | Autenticação | Entrar/sair; criar conta; recuperar senha; exigir e-mail verificado |
| Validar Nota Fiscal | Upload | Enviar arquivo (XML, JPG/PNG/PDF); validar tamanho/formato; mostrar pré-visualização básica |
| Validar Nota Fiscal | Identidade do usuário | Vincular validação a um usuário; exigir CPF/CNPJ cadastrado para “match” |
| Validar Nota Fiscal | Orquestração | Iniciar processamento; exibir status (queued/processing/done/failed); permitir cancelar quando possível |
| Resultado da Validação | Veredito | Exibir VALID/NOT VALID; exibir “score” opcional e lista de motivos (ex.: assinatura inválida, chave não encontrada, destinatário não confere) |
| Resultado da Validação | Evidências | Mostrar dados extraídos (emitente/destinatário/valor/datas/chave); anexar evidências (hash do arquivo, trechos OCR, validação de assinatura, retorno SEFAZ quando habilitado) |
| Resultado da Validação | Match com usuário | Comparar CPF/CNPJ do destinatário (e/ou emitente quando aplicável) com o perfil do usuário; marcar como match/no-match/inconclusivo |
| Histórico | Consulta | Listar validações; filtrar por status, período, tipo de entrada (scan/XML), usuário; abrir detalhes |
| Histórico | Exportação | Baixar relatório (PDF/JSON) e evidências básicas; reprocessar usando configurações atuais |
| Admin (opcional no MVP) | Configuração | Habilitar validação online; configurar credenciais/certificado (se exigido); limites por usuário; auditoria básica |

## 3. Core Process
**Fluxo do Usuário**
1) Você cria conta e cadastra seu identificador (CPF/CNPJ).
2) Você envia uma NF (XML) ou um scan/PDF.
3) O sistema extrai campos (XML parsing ou OCR/QR/chave), valida autenticidade (assinatura/estrutura/consulta online quando habilitada) e executa o “match” com seu CPF/CNPJ.
4) Você recebe o veredito VALID/NOT VALID com motivos e evidências; você pode consultar no histórico e exportar o relatório.

**Fluxo do Admin (quando existir)**
1) Você configura políticas (ex.: exigir consulta online, limite de tamanho, retenção).
2) Você revisa auditoria (falhas, suspeitas, uso por usuário) e ajusta regras.

```mermaid
graph TD
  A["Login & Cadastro"] --> B["Validar Nota Fiscal"]
  B --> C["Resultado da Validação"]
  B --> D["Histórico"]
  D --> C
  A --> D
  D --> E["Admin (opcional)"]
```
