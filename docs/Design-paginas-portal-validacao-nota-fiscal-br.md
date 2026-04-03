# Design de Páginas — Portal de Validação de Nota Fiscal (BR)

## Global Styles (tokens)
- Layout: desktop-first, grade 12 col (CSS Grid) + containers com max-width 1200px
- Tipografia: base 16px; títulos 24/20/18; monospace para chave de acesso
- Cores: background #0B1220; surface #111B2E; texto #E6EDF7; acento #3B82F6; sucesso #22C55E; erro #EF4444; aviso #F59E0B
- Botões: primário preenchido (hover +8% brilho), secundário contorno, destrutivo vermelho
- Links: underline no hover; foco com outline 2px (acessibilidade)
- Componentes: cards com raio 12px; sombras suaves; skeleton loading
- Responsivo: <1024px empilha colunas; <640px reduz padding e esconde colunas não essenciais

---

## Página: Login & Cadastro
**Meta**
- Title: “Entrar — Validação de Nota Fiscal”
- Description: “Acesse para validar NFe XML ou scan.”

**Layout**
- Flexbox centralizado (2 colunas em desktop: formulário + benefícios)

**Estrutura**
1. Top bar simples: logo + link “Criar conta”
2. Card de login:
   - Email, senha, “Esqueci minha senha”
   - CTA: Entrar
3. Card lateral (desktop): lista curta do que é VALID/NOT VALID

**Estados**
- Erro de credencial (mensagem inline), loading no CTA, bloqueio após N tentativas (UX)

---

## Página: Validar Nota Fiscal
**Meta**
- Title: “Validar Nota Fiscal”
- Description: “Envie XML da NFe ou scan/PDF para validação.”

**Layout**
- CSS Grid (2 colunas): esquerda upload/inputs, direita prévia/status

**Estrutura**
1. Header + navegação: Validar | Histórico | (Admin)
2. Seção “Upload” (card):
   - Dropzone com restrições (XML/JPG/PNG/PDF)
   - Toggle “Tipo de entrada” (auto-detect com override)
   - Campo “Usuário dono” (pré-preenchido; admin pode selecionar outro)
3. Seção “Configuração de validação” (card):
   - Checkbox “Executar consulta online (se habilitada)” (read-only se não disponível)
4. Painel direito:
   - Preview (nome do arquivo, páginas se PDF, miniatura se imagem)
   - Botão “Iniciar validação”
   - Linha de status: QUEUED/PROCESSING/DONE/FAILED

**Estados**
- Upload progress; validação de arquivo; aviso para OCR possivelmente demorado

---

## Página: Resultado da Validação
**Meta**
- Title: “Resultado — Validação de Nota Fiscal”
- Description: “Veredito, motivos e evidências.”

**Layout**
- Layout em “dashboard”: topo com veredito; abaixo 2 colunas (evidências + dados extraídos)

**Estrutura**
1. Banner de veredito:
   - Chip grande: VALID (verde) / NOT VALID (vermelho) / INCONCLUSIVE (amarelo)
   - Timestamp + ID
2. Card “Motivos”:
   - Lista ordenada por severidade (código + descrição curta)
3. Card “Dados extraídos”:
   - Chave de acesso (monospace + copiar)
   - Emitente (CNPJ/CPF), Destinatário (CNPJ/CPF), Valor, Data
   - Se “match”: badge “CONFERE”/“NÃO CONFERE”/“INCONCLUSIVO”
4. Card “Evidências”:
   - Hash SHA-256 do arquivo
   - Resultado assinatura XML (quando XML)
   - OCR confidence + trechos relevantes (quando scan)
   - Retorno consulta online (quando habilitada)
5. Ações:
   - “Baixar relatório”, “Ver no histórico”, “Reprocessar”

---

## Página: Histórico
**Meta**
- Title: “Histórico de Validações”
- Description: “Pesquise e exporte validações anteriores.”

**Layout**
- Coluna única com filtros no topo e tabela abaixo (CSS Grid + table)

**Estrutura**
1. Filtros (linha): período, status, tipo (scan/XML), texto livre (chave/CPF/CNPJ)
2. Tabela:
   - Colunas: Data, Usuário, Tipo, Status, Veredito, Chave (parcial), Ações
   - Clique abre detalhes
3. Rodapé:
   - Paginação
   - Botão “Exportar” (JSON/PDF)

**Estados**
- Empty state com CTA “Validar primeira nota fiscal”

---

## Página: Admin (opcional)
**Meta**
- Title: “Admin — Configurações”

**Layout**
- Tabs: Configuração | Auditoria | Usuários

**Componentes essenciais**
- Configuração: toggle de validação online; campos para certificado/segredos (mascarados); retenção de arquivos
- Auditoria: tabela de falhas, picos de NOT VALID, logs de reprocessamento
- Usu