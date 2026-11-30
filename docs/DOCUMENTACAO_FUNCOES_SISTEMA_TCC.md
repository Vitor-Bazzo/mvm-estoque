# Documentação Funcional dos Módulos do Sistema — MVM Gestão de Estoque

**Especificação Completa das 10 Funções do Menu Lateral e Recursos Transversais (Padrão TCC / ABNT)**

| Campo | Informação |
| :--- | :--- |
| **Sistema** | MVM Gestão de Estoque & Inteligência Comercial (SaaS Multi-Tenant) |
| **Autores / Desenvolvedores** | Vitor A., Murilo B. e Murilo D. |
| **Arquitetura Híbrida** | PHP 8 (XAMPP Local) + Node.js Serverless (`api/index.js` na Vercel) |
| **Banco de Dados** | PostgreSQL em Nuvem (Supabase REST API) e MySQL/MariaDB Local |
| **Escopo do Documento** | 10 Módulos Principais do Menu Lateral + 5 Recursos Transversais + Diagrama UML |

---

## 1. Visão Geral e Diagrama de Casos de Uso (UML)

O sistema **MVM Gestão de Estoque** organiza suas operações em quatro grandes grupos no menu lateral (**Visão Geral**, **Operações**, **Contatos** e **Institucional**), complementados por serviços transversais de segurança, conformidade legal (LGPD), exportação gerencial e integração via API REST.

- **Diagrama vetorial de alta resolução:** `docs/DIAGRAMA_CASOS_DE_USO_UML.svg`

![Diagrama de Casos de Uso UML](DIAGRAMA_CASOS_DE_USO_UML.svg)

---

## 2. Catálogo Detalhado das 10 Funções do Menu Lateral

### 2.1 Visão Geral — `Dashboard BI`
- **Objetivo:** fornecer uma visão executiva em tempo real da saúde financeira e operacional do estoque, consolidando indicadores-chave de desempenho (KPIs), gráficos interativos e alertas críticos em uma única tela.
- **Funcionalidades e Regras de Negócio:**
  - Cálculo de Faturamento Total, Custo da Mercadoria Vendida (CMV), Lucro Bruto, Margem Média e Valor Imobilizado em Estoque.
  - Gráficos interativos via **ApexCharts** (faturamento diário, participação por categoria e ranking de produtos mais vendidos).
  - Análise de **Curva ABC (Pareto 80/20)** para classificar os SKUs de maior impacto no faturamento.
  - Painel de alertas automáticos para itens com saldo `<= estoqueMinimo` e lotes próximos ao vencimento (controle **FEFO** — até 30 dias), com botão de disparo manual de relatório por e-mail.
- **Tabelas Envolvidas:** `produto`, `movimento`, `fornecedor`, `cliente`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `index.php`, `config/dados_dashboard.php`
  - Vercel / Node.js: `lib/mvm_pages_core.js` (`handleDashboard`), `lib/mvm_db.js` (`obterDadosDashboardBI`)

---

### 2.2 Operações — `Catálogo de Produtos`
- **Objetivo:** centralizar o cadastro, consulta, edição e exclusão (CRUD) de todos os SKUs da empresa, com suporte a atributos logísticos avançados (WMS, lote, validade e EAN-13).
- **Funcionalidades e Regras de Negócio:**
  - Cadastro completo com nome, categoria, preço de venda, preço de custo (CMP), estoque inicial, estoque mínimo, código de barras EAN-13, endereço WMS (`Corredor-Prateleira-Nível`, padrão `A-01-01`), lote, data de validade, fornecedor e foto.
  - **Autopreenchimento por EAN-13:** consulta externa via `/api/consulta_ean.php` para agilizar o cadastro de produtos pelo código de barras.
  - **Filtro instantâneo (Live Search):** pesquisa dinâmica na tabela sem recarregar a página.
  - **Isolamento Multi-Tenant:** todas as consultas filtram rigorosamente por `idUsuario`.
  - Botões de exportação direta do catálogo para Excel/CSV e Inventário Físico em PDF.
- **Tabelas Envolvidas:** `produto`, `fornecedor`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/produtos/produto.php`, `modulos/produtos/produto_editar.php`, `modulos/produtos/produto_excluir.php`, `config/upload.php`
  - Vercel / Node.js: `lib/mvm_pages_core.js` (`handleProdutos`)

---

### 2.3 Operações — `Vendas & Movimento`
- **Objetivo:** controlar todas as entradas (reposições/compras), saídas (vendas PDV) e devoluções/estornos de mercadorias, mantendo a integridade do saldo físico e financeiro.
- **Funcionalidades e Regras de Negócio:**
  - **Carrinho Multi-Itens (PDV):** permite agrupar vários produtos em um único pedido identificado por `codigoPedido`.
  - **Validação de Estoque:** bloqueia saídas superiores ao saldo físico disponível (`quantidade >= 0`).
  - **Snapshot Financeiro:** grava `precoUnitario`, `custoUnitario` e `valorTotal` no momento da transação para preservar a precisão contábil histórica.
  - **Recibo Térmico (80mm/A4) e Picking List WMS:** gera comprovante de venda e ordem de separação logística indicando a posição WMS (`localizacao`) e o lote de cada item.
  - **Estorno / Devolução:** marca `dataDevolucao` na movimentação sem apagar o registro de auditoria e recompõe automaticamente o saldo do produto.
- **Tabelas Envolvidas:** `movimento`, `produto`, `cliente`, `fornecedor`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/movimentos/movimento.php`, `modulos/movimentos/movimento_devolucao.php`, `modulos/movimentos/movimento_excluir.php`, `modulos/movimentos/recibo.php`
  - Vercel / Node.js: `lib/mvm_pages_extra.js` (`handleMovimentos`)

---

### 2.4 Operações — `Ficha Kardex`
- **Objetivo:** disponibilizar o livro contábil e de auditoria cronológica de cada produto, permitindo rastrear toda movimentação de entrada, saída e estorno com cálculo de Custo Médio Ponderado (CMP).
- **Funcionalidades e Regras de Negócio:**
  - Seleção de produto com filtro por período (data inicial e final).
  - Exibição linha a linha de data/hora, documento (`codigoPedido`), tipo de operação (`ENTRADA`, `SAIDA`, `ESTORNO`), quantidade, valor total e observação.
  - Histórico imutável de movimentações para fins de auditoria interna e conformidade (LGPD / rastreabilidade).
  - Exportação direta da Ficha Kardex para Excel e versão formatada para impressão/PDF.
- **Tabelas Envolvidas:** `movimento`, `produto`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/relatorios/kardex.php`, `exportacao/relatorio_kardex_excel.php`, `exportacao/relatorio_kardex_pdf.php`
  - Vercel / Node.js: `lib/mvm_pages_extra.js` (`handleKardex`), `lib/mvm_exports.js`

---

### 2.5 Operações — `Etiquetas & Barras`
- **Objetivo:** gerar e imprimir etiquetas de gôndola e identificação logística contendo código de barras EAN-13, preço, localização WMS e lote.
- **Funcionalidades e Regras de Negócio:**
  - Seleção múltipla de produtos do catálogo para impressão em lote.
  - Opções de layout de impressão (ex.: *Padrão Gôndola — 3 por linha*).
  - Renderização vetorial de códigos de barras prontos para leitura óptica em leitores de PDV.
  - Folha de estilo otimizada `@media print` ocultando menus e rodapés na impressão.
- **Tabelas Envolvidas:** `produto`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/relatorios/etiquetas.php`
  - Vercel / Node.js: `lib/mvm_pages_extra.js` (`handleEtiquetas`)

---

### 2.6 Operações — `Ciclo de Vida (PLM)`
- **Objetivo:** classificar automaticamente o portfólio de produtos nas quatro fases do Ciclo de Vida do Produto (*Product Lifecycle Management*), identificar capital parado, sugerir ações de queima FEFO e recomendar novos produtos da internet para elevar o faturamento.
- **Funcionalidades e Regras de Negócio:**
  - **Classificação Automática em 4 Fases:**
    1. 🚀 **Lançamento:** itens recém-introduzidos com até 1 movimentação e estoque positivo.
    2. 📈 **Crescimento:** itens de alto giro (`>= 20` unidades vendidas ou múltiplas saídas com alta rotatividade).
    3. ⚖️ **Maturidade:** demanda estável e cobertura de estoque equilibrada (`<= 120` dias).
    4. 📉 **Declínio / Risco:** lotes vencidos/próximos do vencimento (`<= 30` dias), produtos sem saída com saldo acima do mínimo ou cobertura excessiva (`> 120` dias).
  - **Ação Promocional em 1 Clique:** reduz o preço de venda em 15% com confirmação via modal estilizado para acelerar o giro de itens em declínio.
  - **Sugestões de Produtos da Internet + Mercado Livre:** analisa o perfil do catálogo ou o termo digitado na busca (com suporte a tecla `Enter`), exibe preço sugerido e potencial extra mensal, direciona o botão **🛒 Ver no Mercado Livre ↗** diretamente ao produto (`lista.mercadolivre.com.br/<slug>`) e permite importar o item para o catálogo em 1 clique.
- **Tabelas Envolvidas:** `produto`, `movimento`, `fornecedor`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/relatorios/ciclo_vida.php`, `api/sugestoes_produtos.php`
  - Vercel / Node.js: `lib/mvm_pages_extra.js` (`handleCicloVida`), `lib/mvm_db.js` (`calcularCicloVidaProdutos`), `lib/mvm_exports.js` (`handleSugestoesProdutos`)

---

### 2.7 Contatos — `Carteira de Clientes`
- **Objetivo:** manter o cadastro centralizado de clientes (pessoas físicas ou jurídicas) para vínculo em vendas, emissão de recibos identificados e análise comercial.
- **Funcionalidades e Regras de Negócio:**
  - CRUD completo (nome/razão social, e-mail, telefone, endereço, cidade e UF).
  - Pesquisa instantânea na tabela e isolamento por `idUsuario`.
  - Relacionamento opcional (`ON DELETE SET NULL`) com `movimento`, garantindo que a exclusão de um cliente não apague o histórico financeiro de vendas já realizadas.
  - Exportação da carteira em planilha Excel/CSV.
- **Tabelas Envolvidas:** `cliente`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/clientes/cliente.php`, `modulos/clientes/cliente_editar.php`, `modulos/clientes/cliente_excluir.php`, `exportacao/exportar_clientes.php`
  - Vercel / Node.js: `lib/mvm_pages_core.js` (`handleClientes`)

---

### 2.8 Contatos — `Fornecedores`
- **Objetivo:** gerenciar parceiros comerciais, distribuidoras e fabricantes, integrando dados de CNPJ, segmento e contato direto para reposição rápida de estoque.
- **Funcionalidades e Regras de Negócio:**
  - CRUD completo (razão social, segmento, CNPJ, e-mail, telefone, endereço, cidade e UF).
  - **Cotação Inteligente via WhatsApp:** botão de acesso direto para iniciar pedido de reposição com o fornecedor.
  - O campo `segmento` alimenta o motor de recomendações do módulo PLM.
  - Relacionamento opcional (`ON DELETE SET NULL`) com `produto` e `movimento`.
- **Tabelas Envolvidas:** `fornecedor`, `produto`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/fornecedores/fornecedor.php`, `modulos/fornecedores/fornecedor_editar.php`, `modulos/fornecedores/fornecedor_excluir.php`, `exportacao/exportar_fornecedor.php`
  - Vercel / Node.js: `lib/mvm_pages_core.js` (`handleFornecedores`)

---

### 2.9 Institucional — `Planos & Assinatura`
- **Objetivo:** estruturar o modelo de monetização SaaS B2B da plataforma para pequenas, médias e grandes empresas, com alternância entre ciclo mensal e anual (20% de desconto) e checkout simulado.
- **Funcionalidades e Regras de Negócio:**
  - **📦 Essencial (Pequenas Empresas):** R$ 149,90/mês (ou R$ 119,90/mês no plano anual) — até 100 produtos e 1 operador.
  - **⭐ Padrão Comercial (Médias Empresas):** R$ 349,90/mês (ou R$ 279,90/mês no plano anual) — até 1.000 produtos, FEFO, Kardex, alertas por e-mail e até 3 operadores.
  - **👑 Premium Enterprise (Grandes Empresas):** **Preços a consultar** (valor sob medida conforme porte da empresa) — itens/operadores ilimitados, Power BI, WMS, API REST v1 e botão *Consultar Valores* direcionado ao canal comercial.
  - Tabela comparativa detalhada e política sem fidelidade (upgrade/downgrade/cancelamento a qualquer momento).
- **Tabelas Envolvidas:** `usuario`.
- **Arquivos do Código-Fonte:**
  - PHP Local: `modulos/planos/planos.php`
  - Vercel / Node.js: `lib/mvm_pages_auth.js` (`handlePlanos`)

---

### 2.10 Institucional — `Mascote Oficial`
- **Objetivo:** apresentar a identidade visual e o conceito da marca **MVM Gestão de Estoque** (a formiga operária como símbolo de organização logística, disciplina e trabalho em equipe), reforçando o *branding* do produto no TCC.
- **Funcionalidades e Regras de Negócio:**
  - Página institucional acessível tanto para visitantes quanto para usuários autenticados, exibindo a arte vetorial (`img/mascote_mvm.svg`) e os pilares da plataforma.
- **Arquivos do Código-Fonte:**
  - PHP Local: `docs/mascote.php`, `img/mascote_mvm.svg`
  - Vercel / Node.js: `lib/mvm_pages_extra.js` (`handleMascote`)

---

## 3. Recursos Transversais (Infraestrutura, Segurança e Integrações)

| Recurso Transversal | Descrição Técnica e Valor Entregue | Arquivos Envolvidos |
| :--- | :--- | :--- |
| **Autenticação, LGPD e Multi-Tenant** | Tela de login com campos limpos (`autocomplete="off"`), hash criptográfico de senhas, proteção CSRF, recuperação de senha por token, aceite obrigatório dos Termos de Uso & Política de Privacidade (LGPD — Nov/2026) com registro de `dataAceiteTermos` e isolamento lógico por `idUsuario`. | `modulos/auth/login.php`, `criar_conta.php`, `esqueci_senha.php`, `redefinir_senha.php`, `logout.php`, `lib/mvm_pages_auth.js`, `lib/mvm_db.js` |
| **Exportações Gerenciais (Excel & PDF)** | Geração de planilhas Excel/CSV (produtos, clientes, fornecedores, movimentações) e documentos prontos para impressão/PDF (Balanço Financeiro Mensal, Ficha Kardex e Folha de Inventário Físico para contagem cega). | `exportacao/*.php`, `lib/mvm_exports.js` (`handleExportacao`) |
| **API REST v1 & Consulta EAN-13** | Endpoint JSON autenticado (`/api/v1/estoque.php`) para integração com ERPs/e-commerces externos, documentação interativa (`/docs/api_docs.php`) e consulta de código de barras EAN-13 (`/api/consulta_ean.php`). | `modulos/api/estoque.php`, `api/consulta_ean.php`, `docs/api_docs.php`, `lib/mvm_pages_extra.js` (`handleApiRest`, `handleApiDocs`) |
| **Alertas Automáticos por E-mail** | Rotina agendada (`cron`) e disparo manual de notificações por e-mail consolidando produtos abaixo do estoque mínimo e lotes com validade crítica FEFO. | `scripts/cron_alertas.php`, `scripts/disparar_alerta.php`, `config/alertas_estoque.php`, `config/email.php`, `lib/mvm_exports.js` |
| **UI/UX Global e Acessibilidade** | Alternância instantânea de Tema Claro/Escuro, controle de animações (avião de venda / caminhão de reposição), menu lateral recolhível, busca instantânea em tabelas e **Modal Global Estilizado** (`window.mvmConfirm` / `window.mvmAlert`) substituindo os alertas nativos do navegador. | `templates/header.php`, `templates/footer.php`, `lib/mvm_layout.js`, `css/style.css`, `javaScript/theme.js` |
