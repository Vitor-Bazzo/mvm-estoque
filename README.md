# 🐜 MVM Estoque & Logística

> **Sistema Inteligente de Controle de Armazém, Ciclo de Vida (PLM), Auditoria Kardex e Gestão Comercial (SaaS)**  
> Trabalho de Conclusão de Curso (TCC) — Técnico em Desenvolvimento de Sistemas (SENAI Ourinhos — PSOF3)  
> **Autores:** Vitor Alexandre Bazzo Cardoso, Murilo Donizeti Garcia e Murilo Bachiega Reis

[![Deploy Vercel](https://img.shields.io/badge/Deploy-Vercel%20Online-00704A?style=for-the-badge&logo=vercel)](https://mvm-estoque.vercel.app)
[![Banco de Dados](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com)

---

## 🌐 Acesso Online (Produção)

- **URL Ativa:** [https://mvm-estoque.vercel.app](https://mvm-estoque.vercel.app)
- **Repositório Oficial:** [https://github.com/Vitor-Bazzo/mvm-estoque](https://github.com/Vitor-Bazzo/mvm-estoque)

---

## 📋 Sobre o Projeto

O **MVM Gestão de Estoque** é uma plataforma web **SaaS Multi-Tenant** desenvolvida para eliminar o controle manual de inventário em pequenas, médias e grandes empresas — com foco inicial nos gargalos operacionais da empresa **M.A.F. de Sousa & Cia. Ltda.**

O sistema combina controle operacional diário (PDV, entradas, saídas, estornos, lotes e validade FEFO) com camadas de inteligência estratégica (**Dashboard BI**, **Curva ABC**, **Gestão do Ciclo de Vida dos Produtos — PLM** e **busca de oportunidades no Mercado Livre**).

---

## ✨ Principais Funcionalidades (10 Módulos + Recursos Transversais)

- **📊 Dashboard BI Executivo:** Faturamento, CMV, Lucro Bruto, gráficos interativos (ApexCharts), **Curva ABC (Pareto 80/20)** e alertas críticos de estoque mínimo e validades **FEFO**.
- **📦 Catálogo de Produtos (CRUD + WMS):** Gestão de SKUs com fotos, preço de venda, custo médio (CMP), lote, validade, localização WMS (`Corredor-Prateleira-Nível`) e consulta automática por código de barras **EAN-13**.
- **🔄 Vendas & Movimento (PDV):** Carrinho multi-itens agrupado por pedido, validação de saldo físico, snapshot histórico de preço/custo, **Recibo Térmico (80mm/A4)**, **Picking List WMS** e estorno/devolução com recomposição de saldo.
- **📜 Ficha Kardex:** Auditoria cronológica imutável de entradas, saídas e estornos por produto e período, com exportação em Excel e PDF.
- **🏷️ Etiquetas & Barras:** Gerador em lote de etiquetas de gôndola com código de barras EAN-13, lote e localização WMS.
- **♻️ Ciclo de Vida dos Produtos (PLM):** Classificação automática em 4 fases (*Lançamento*, *Crescimento*, *Maturidade* e *Declínio / Risco*), ação promocional (-15%) em 1 clique e pesquisa dinâmica de novos produtos com link direto para o **Mercado Livre** e importação instantânea.
- **👥 Carteira de Clientes & 🏢 Fornecedores:** CRUD completo com isolamento Multi-Tenant e cotação rápida via WhatsApp.
- **💎 Planos & Assinatura SaaS:** Precificação B2B para pequenas (*Essencial*), médias (*Padrão Comercial*) e grandes empresas (*Premium Enterprise — Preços a consultar*).
- **🔐 Segurança & LGPD:** Login com campos limpos (`autocomplete="off"`), hash criptográfico de senhas, proteção CSRF, isolamento por `idUsuario` e aceite obrigatório dos Termos de Uso & Política de Privacidade (LGPD).
- **🔌 API REST v1 & Exportações:** Endpoint JSON autenticado (`/api/v1/estoque.php`), documentação interativa (`/docs/api_docs.php`) e exportações em Excel/CSV e PDF (Balanço Mensal e Inventário Físico).
- **🌓 UI/UX Moderna:** Tema Claro/Escuro, menu lateral recolhível, busca instantânea em tabelas e modal global estilizado (`mvmConfirm`/`mvmAlert`).

---

## 🛠️ Arquitetura e Tecnologias Utilizadas

- **Front-end:** HTML5, CSS3 (Tema Claro/Escuro responsivo), JavaScript ES6+, ApexCharts
- **Back-end Nuvem (Produção):** Node.js v22 Serverless (`api/index.js` na Vercel)
- **Back-end Local:** PHP 8.x (Apache / XAMPP)
- **Banco de Dados:** PostgreSQL em nuvem (**Supabase REST API** — `sql/supabase_schema.sql`) e MySQL/MariaDB local (`sql/schema_completo.sql`)
- **CI/CD:** GitHub + Deploy automático na Vercel (`scripts/vercel_build.js`)

---

## 🚀 Como Executar

### 1. Em Produção (Vercel + Supabase)
1. Importe o repositório `https://github.com/Vitor-Bazzo/mvm-estoque` na Vercel.
2. Execute o script `sql/supabase_schema.sql` no **SQL Editor** do seu projeto no Supabase.
3. Configure as variáveis de ambiente na Vercel:
   - `SUPABASE_URL`: URL base do projeto Supabase (`https://<id>.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY`: chave de serviço/secreta do Supabase
4. Faça o deploy — a Vercel executa `node scripts/vercel_build.js` automaticamente.

### 2. Em Ambiente Local (XAMPP + MySQL)
1. **Clone o repositório:**
   ```bash
   git clone https://github.com/Vitor-Bazzo/mvm-estoque.git
   ```
2. **Mova para o diretório do Apache:**
   Coloque a pasta em `C:\xampp\htdocs\mvm-estoque-main\`.
3. **Importe o banco de dados:**
   - Abra o `phpMyAdmin` (`http://localhost/phpmyadmin/`).
   - Importe o arquivo `sql/schema_completo.sql` (cria o banco `bdmvm`, as 5 tabelas, índices e 2 views analíticas).
4. **Acesse no navegador:**
   `http://localhost/mvm-estoque-main/`

---

## 📁 Estrutura de Diretórios

```text
mvm-estoque/
├── api/                  # Motor Serverless Vercel (index.js), consulta EAN-13 e sugestões PLM
├── config/               # Conexão PHP/MySQL, motor BI, alertas por e-mail e uploads
├── css/                  # Estilos responsivos (tema claro/escuro, Power BI, modais e animações)
├── docs/                 # Documentação TCC (MER, Casos de Uso UML, Plano de Testes, API Docs e Mascote)
├── exportacao/           # Relatórios exportáveis em Excel (.xlsx/.csv) e PDF
├── img/                  # Logotipos e mascote oficial vetorial (SVG)
├── javaScript/           # Scripts de tema, busca instantânea, modal global e animações
├── lib/                  # Camada Node.js Serverless (db Supabase, layout, auth, CRUDs, BI/PLM e exports)
├── modulos/              # Módulos PHP organizados (auth, produtos, clientes, fornecedores, movimentos, relatórios, planos)
├── scripts/              # Cron de alertas, disparo de e-mail e build estático da Vercel
├── sql/                  # Scripts SQL completos (supabase_schema.sql e schema_completo.sql)
└── templates/            # Cabeçalho, menu lateral e rodapé globais
```

---

## 📚 Documentação Acadêmica (TCC)

- **TCC Completo (Word `.docx`):** `docs/TCC_MVM_ATUALIZADO_PSOF3.docx`
- **MER Completo (Conceitual Peter Chen + Lógico Pé-de-Galinha + Dicionário de Dados):** `docs/MER_COMPLETO_TCC.html` / `.md` / `.svg`
- **Plano e Relatório de Testes (28 casos de teste — 100% aprovados):** `docs/PLANO_E_RELATORIO_DE_TESTES_TCC.html` / `.md`
- **Documentação Funcional + Diagrama de Casos de Uso (UML):** `docs/DOCUMENTACAO_FUNCOES_SISTEMA_TCC.html` / `.svg`
