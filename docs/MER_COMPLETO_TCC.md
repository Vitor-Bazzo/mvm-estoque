# Modelo Entidade-Relacionamento (MER) Completo — MVM Gestão de Estoque

**Documentação Acadêmica de Modelagem de Banco de Dados (Conceitual, Lógico e Dicionário de Dados — Padrão TCC / ABNT)**

| Campo | Informação |
| :--- | :--- |
| **Sistema** | MVM Gestão de Estoque & Inteligência Comercial (SaaS) |
| **Autores / Desenvolvedores** | Vitor A., Murilo B. e Murilo D. |
| **SGBDs Suportados** | PostgreSQL (Supabase Cloud) e MySQL / MariaDB (XAMPP Local) |
| **Scripts de Origem** | `sql/supabase_schema.sql` e `sql/schema_completo.sql` |
| **Arquitetura de Dados** | Relacional Multi-Tenant com isolamento lógico por `idUsuario` |
| **Entidades / Views** | 5 Tabelas Principais (62 atributos) + 2 Views Analíticas |

---

## 1. Visão Geral da Modelagem e Normalização

O banco de dados do **MVM Gestão de Estoque** foi projetado para suportar uma arquitetura **SaaS Multi-Tenant** (múltiplas empresas/operadores compartilhando a mesma infraestrutura com isolamento lógico rigoroso via chave estrangeira `idUsuario`), garantindo rastreabilidade contábil (Kardex), controle de lotes e validade (**FEFO** — *First Expired, First Out*), endereçamento logístico (**WMS**) e classificação de ciclo de vida (**PLM**).

### Aderência às Formas Normais (1FN, 2FN e 3FN)
- **Primeira Forma Normal (1FN):** todos os atributos são atômicos, sem grupos repetitivos ou colunas multivaloradas.
- **Segunda Forma Normal (2FN):** todas as tabelas possuem chave primária simples (`idUsuario`, `idCliente`, `idFornecedor`, `idProduto`, `idMovimento`), eliminando dependências parciais.
- **Terceira Forma Normal (3FN) com Desnormalizações Controladas:** os atributos não-chave dependem exclusivamente da chave primária. Duas desnormalizações intencionais foram adotadas por requisitos de negócio e auditoria:
  1. **`precoUnitario`, `custoUnitario` e `valorTotal` em `movimento`:** armazenam o valor histórico exato da transação no momento da venda/compra, impedindo que reajustes futuros de preço em `produto` distorçam o faturamento passado, o Balanço Mensal ou a Ficha Kardex (CMP).
  2. **`nomeFornecedor` em `produto`:** atua como texto de respaldo caso um fornecedor seja desvinculado (`ON DELETE SET NULL`) ou informado rapidamente sem cadastro prévio.

---

## 2. Modelo Conceitual (Notação Peter Chen)

O Modelo Conceitual representa o domínio de negócios de forma independente de SGBD, utilizando retângulos para **Entidades Fortes**, losangos para **Relacionamentos**, elipses para **Atributos** (com destaque sublinhado para chaves primárias) e notação `(mínima, máxima)` para **Cardinalidades**.

- **Diagrama vetorial de alta resolução:** `docs/MER_CONCEITUAL_PETER_CHEN.svg`

![Modelo Conceitual Peter Chen](MER_CONCEITUAL_PETER_CHEN.svg)

### 2.1 Matriz de Relacionamentos e Cardinalidades

| # | Entidade Origem | Relacionamento | Entidade Destino | Cardinalidade | Integridade Referencial | Regra de Negócio |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **R1** | `USUARIO` | possui | `CLIENTE` | `(1,1)` — `(0,N)` | `ON DELETE CASCADE` | Cada cliente pertence a exatamente uma conta/organização; um usuário pode cadastrar zero ou vários clientes. |
| **R2** | `USUARIO` | cadastra | `FORNECEDOR` | `(1,1)` — `(0,N)` | `ON DELETE CASCADE` | Cada fornecedor pertence a exatamente uma conta/organização; um usuário pode cadastrar zero ou vários fornecedores. |
| **R3** | `USUARIO` | gerencia | `PRODUTO` | `(1,1)` — `(0,N)` | `ON DELETE CASCADE` | Todo produto pertence ao catálogo isolado de um único usuário; um usuário gerencia zero ou vários produtos. |
| **R4** | `USUARIO` | registra | `MOVIMENTO` | `(1,1)` — `(0,N)` | `ON DELETE CASCADE` | Toda movimentação de estoque é vinculada ao operador/conta que a registrou. |
| **R5** | `FORNECEDOR` | fornece | `PRODUTO` | `(0,1)` — `(0,N)` | `ON DELETE SET NULL` | Um produto pode estar vinculado opcionalmente a um fornecedor; um fornecedor pode fornecer vários produtos. |
| **R6** | `PRODUTO` | sofre | `MOVIMENTO` | `(1,1)` — `(0,N)` | `ON DELETE CASCADE` | Toda movimentação refere-se obrigatoriamente a um produto; um produto pode ter zero ou várias movimentações no Kardex. |
| **R7** | `CLIENTE` | destina-se | `MOVIMENTO` | `(0,1)` — `(0,N)` | `ON DELETE SET NULL` | Movimentações do tipo `SAIDA` (vendas) podem ser associadas a um cliente cadastrado ou ocorrer como venda balcão (`NULL`). |
| **R8** | `FORNECEDOR` | origina | `MOVIMENTO` | `(0,1)` — `(0,N)` | `ON DELETE SET NULL` | Movimentações do tipo `ENTRADA` (compras/reposições) podem ser associadas a um fornecedor cadastrado ou ajuste interno (`NULL`). |

---

## 3. Modelo Lógico / Relacional (Notação Pé-de-Galinha — Crow's Foot)

O Modelo Lógico detalha todas as tabelas, colunas, tipos de dados, chaves primárias (`PK`), chaves estrangeiras (`FK`), restrições de unicidade (`UQ`) e obrigatoriedade (`NN`).

- **Diagrama vetorial de alta resolução:** `docs/MER_LOGICO_PE_DE_GALINHA.svg`

![Modelo Lógico Pé-de-Galinha](MER_LOGICO_PE_DE_GALINHA.svg)

### 3.1 Representação em Código Mermaid (`erDiagram`)

```mermaid
erDiagram
    USUARIO {
        int idUsuario PK
        string nomeUsuario UK
        string emailUsuario UK
        string senhaUsuario
        string planoAssinatura
        string cicloPlano
        date validadePlano
        datetime dataAceiteTermos
        string apiToken UK
        string tokenRecuperacao
        bigint expiraRecuperacao
    }

    CLIENTE {
        int idCliente PK
        int idUsuario FK
        string nomeCliente
        string email
        string telefone
        string endereco
        string cidade
        string uf
    }

    FORNECEDOR {
        int idFornecedor PK
        int idUsuario FK
        string nomeFornecedor
        string segmento
        string cnpj
        string email
        string telefone
        string endereco
        string cidade
        string uf
    }

    PRODUTO {
        int idProduto PK
        int idUsuario FK
        int idFornecedor FK
        string codigoBarras
        string nomeProduto
        string categoria
        double preco
        double precoCusto
        int quantidade
        int estoqueMinimo
        string localizacao
        text descricao
        string nomeFornecedor
        string lote
        date dataValidade
        string imagem
    }

    MOVIMENTO {
        int idMovimento PK
        int idUsuario FK
        string codigoPedido
        int idProduto FK
        int idCliente FK
        int idFornecedor FK
        string tipoMovimento
        int quantidade
        string observacao
        string lote
        date dataValidade
        string motivoAjuste
        double precoUnitario
        double custoUnitario
        double valorTotal
        datetime dataMovimento
        datetime dataDevolucao
    }

    USUARIO ||--o{ CLIENTE : "possui"
    USUARIO ||--o{ FORNECEDOR : "cadastra"
    USUARIO ||--o{ PRODUTO : "gerencia"
    USUARIO ||--o{ MOVIMENTO : "registra"
    FORNECEDOR |o--o{ PRODUTO : "fornece"
    PRODUTO ||--o{ MOVIMENTO : "sofre"
    CLIENTE |o--o{ MOVIMENTO : "destina-se (SAIDA)"
    FORNECEDOR |o--o{ MOVIMENTO : "origina (ENTRADA)"
```

---

## 4. Dicionário de Dados Completo

### 4.1 Tabela `usuario` (Contas, Assinaturas SaaS e Segurança)

| Coluna | Tipo PostgreSQL (Supabase) | Tipo MySQL | Chave / Restrição | Nulo | Padrão | Descrição Funcional |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idUsuario` | `INTEGER` (IDENTITY) | `INT AUTO_INCREMENT` | **PK** | Não | Auto | Identificador único da conta/tenant no sistema. |
| `nomeUsuario` | `TEXT` | `VARCHAR(50)` | **UNIQUE**, NN | Não | — | Nome de login exclusivo do operador. |
| `emailUsuario` | `TEXT` | `VARCHAR(255)` | **UNIQUE**, NN | Não | — | E-mail corporativo utilizado para login, alertas e recuperação de senha. |
| `senhaUsuario` | `TEXT` | `VARCHAR(255)` | NN | Não | — | Hash criptográfico irreversível da senha (SHA-256 / BCRYPT). |
| `planoAssinatura` | `TEXT` | `VARCHAR(30)` | NN | Não | `'ESSENCIAL'` | Plano SaaS ativo (`ESSENCIAL`, `PADRAO` ou `PREMIUM`). |
| `cicloPlano` | `TEXT` | `VARCHAR(15)` | NN | Não | `'MENSAL'` | Periodicidade de faturamento (`MENSAL` ou `ANUAL`). |
| `validadePlano` | `TEXT` | `DATE` | — | Sim | `NULL` | Data de vencimento do ciclo atual da assinatura. |
| `dataAceiteTermos` | `TEXT` | `DATETIME` | — | Sim | `CURRENT_TIMESTAMP` | Registro legal (LGPD) da data/hora de aceite dos Termos de Uso. |
| `apiToken` | `TEXT` | `VARCHAR(80)` | **UNIQUE** | Sim | `NULL` | Chave de autenticação (`X-API-KEY`) para consumo da API REST v1. |
| `tokenRecuperacao` | `TEXT` | `VARCHAR(100)` | — | Sim | `NULL` | Token temporário gerado no fluxo de redefinição de senha. |
| `expiraRecuperacao` | `BIGINT` | `DATETIME` | — | Sim | `NULL` | Timestamp/data de expiração do token de recuperação de senha. |

### 4.2 Tabela `cliente` (Carteira de Clientes)

| Coluna | Tipo PostgreSQL (Supabase) | Tipo MySQL | Chave / Restrição | Nulo | Padrão | Descrição Funcional |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idCliente` | `INTEGER` (IDENTITY) | `INT AUTO_INCREMENT` | **PK** | Não | Auto | Identificador único do cliente. |
| `idUsuario` | `INTEGER` | `INT` | **FK** -> `usuario(idUsuario)` CASCADE, IDX | Não | `1` | Conta proprietária do registro (isolamento Multi-Tenant). |
| `nomeCliente` | `TEXT` | `VARCHAR(255)` | NN | Não | — | Nome completo ou razão social do cliente. |
| `email` | `TEXT` | `VARCHAR(255)` | NN | Não | — | Endereço de e-mail para contato e envio de comprovantes. |
| `telefone` | `TEXT` | `VARCHAR(20)` | — | Sim | `NULL` | Telefone ou WhatsApp do cliente. |
| `endereco` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | Logradouro e número para entrega/faturamento. |
| `cidade` | `TEXT` | `VARCHAR(100)` | — | Sim | `NULL` | Município do cliente. |
| `uf` | `TEXT` | `VARCHAR(2)` | — | Sim | `NULL` | Sigla da Unidade Federativa (ex.: `SP`, `RJ`, `MG`). |

### 4.3 Tabela `fornecedor` (Parceiros e Distribuidores)

| Coluna | Tipo PostgreSQL (Supabase) | Tipo MySQL | Chave / Restrição | Nulo | Padrão | Descrição Funcional |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idFornecedor` | `INTEGER` (IDENTITY) | `INT AUTO_INCREMENT` | **PK** | Não | Auto | Identificador único do fornecedor. |
| `idUsuario` | `INTEGER` | `INT` | **FK** -> `usuario(idUsuario)` CASCADE, IDX | Não | `1` | Conta proprietária do registro (isolamento Multi-Tenant). |
| `nomeFornecedor` | `TEXT` | `VARCHAR(255)` | NN | Não | — | Razão social ou nome fantasia do fornecedor. |
| `segmento` | `TEXT` | `VARCHAR(100)` | — | Sim | `NULL` | Ramo comercial (usado também para inferência de perfil na busca web PLM). |
| `cnpj` | `TEXT` | `VARCHAR(18)` | NN | Não | — | Cadastro Nacional da Pessoa Jurídica do fornecedor. |
| `email` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | E-mail comercial para cotações e pedidos de reposição. |
| `telefone` | `TEXT` | `VARCHAR(20)` | — | Sim | `NULL` | Telefone/WhatsApp comercial (usado na cotação direta via WhatsApp). |
| `endereco` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | Endereço físico da distribuidora/fábrica. |
| `cidade` | `TEXT` | `VARCHAR(100)` | — | Sim | `NULL` | Município do fornecedor. |
| `uf` | `TEXT` | `VARCHAR(2)` | — | Sim | `NULL` | Sigla da Unidade Federativa. |

### 4.4 Tabela `produto` (Catálogo, Estoque, WMS e Controle FEFO)

| Coluna | Tipo PostgreSQL (Supabase) | Tipo MySQL | Chave / Restrição | Nulo | Padrão | Descrição Funcional |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idProduto` | `INTEGER` (IDENTITY) | `INT AUTO_INCREMENT` | **PK** | Não | Auto | Identificador único do SKU no catálogo. |
| `idUsuario` | `INTEGER` | `INT` | **FK** -> `usuario(idUsuario)` CASCADE, IDX | Não | `1` | Conta proprietária do produto (isolamento Multi-Tenant). |
| `idFornecedor` | `INTEGER` | `INT` | **FK** -> `fornecedor(idFornecedor)` SET NULL | Sim | `NULL` | Fornecedor principal associado ao produto. |
| `codigoBarras` | `TEXT` | `VARCHAR(20)` | IDX (`idx_prod_ean`) | Sim | `NULL` | Código de barras EAN-13 / GTIN usado em etiquetas e PDV. |
| `nomeProduto` | `TEXT` | `VARCHAR(255)` | NN | Não | — | Nome comercial do produto. |
| `categoria` | `TEXT` | `VARCHAR(100)` | IDX (`idx_prod_cat`) | Sim | `NULL` | Categoria comercial (ex.: `Bebidas`, `Informatica`, `Cosméticos`). |
| `preco` | `DOUBLE PRECISION` | `DECIMAL(10,2)` | NN | Não | `0` | Preço unitário de venda atual ao consumidor (em R$). |
| `precoCusto` | `DOUBLE PRECISION` | `DECIMAL(10,2)` | NN | Não | `0` | Custo unitário médio (CMP) usado no cálculo de margem e capital alocado. |
| `quantidade` | `INTEGER` | `INT` | `CHECK (quantidade >= 0)`, NN | Não | `0` | Saldo físico atual disponível em estoque. |
| `estoqueMinimo` | `INTEGER` | `INT` | NN | Não | `10` | Ponto de pedido que dispara alertas de estoque crítico e sugestões de compra. |
| `localizacao` | `TEXT` | `VARCHAR(60)` | NN | Não | `'A-01-01'` | Endereço logístico WMS (Corredor-Prateleira-Nível) usado no Picking List. |
| `descricao` | `TEXT` | `TEXT` | — | Sim | `NULL` | Especificações técnicas e observações do item. |
| `nomeFornecedor` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | Nome de respaldo do fornecedor (desnormalização controlada). |
| `lote` | `TEXT` | `VARCHAR(50)` | — | Sim | `NULL` | Código do lote de fabricação para rastreabilidade sanitária/logística. |
| `dataValidade` | `TEXT` | `DATE` | IDX (`idx_prod_fefo`) | Sim | `NULL` | Data de vencimento do lote (base para alertas FEFO e fase Declínio do PLM). |
| `imagem` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | Nome do arquivo de imagem/foto do produto. |

### 4.5 Tabela `movimento` (Auditoria Kardex, PDV e Estornos)

| Coluna | Tipo PostgreSQL (Supabase) | Tipo MySQL | Chave / Restrição | Nulo | Padrão | Descrição Funcional |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idMovimento` | `INTEGER` (IDENTITY) | `INT AUTO_INCREMENT` | **PK** | Não | Auto | Identificador único do lançamento no livro Kardex. |
| `idUsuario` | `INTEGER` | `INT` | **FK** -> `usuario(idUsuario)` CASCADE, IDX | Não | `1` | Conta/operador que efetuou o lançamento. |
| `codigoPedido` | `TEXT` | `VARCHAR(50)` | IDX (`idx_movimento_pedido`) | Sim | `NULL` | Código agrupador de múltiplos itens de um mesmo pedido/recibo PDV. |
| `idProduto` | `INTEGER` | `INT` | **FK** -> `produto(idProduto)` CASCADE, NN | Não | — | Produto movimentado. |
| `idCliente` | `INTEGER` | `INT` | **FK** -> `cliente(idCliente)` SET NULL | Sim | `NULL` | Cliente destinatário (em movimentações do tipo `SAIDA`). |
| `idFornecedor` | `INTEGER` | `INT` | **FK** -> `fornecedor(idFornecedor)` SET NULL | Sim | `NULL` | Fornecedor de origem (em movimentações do tipo `ENTRADA`). |
| `tipoMovimento` | `TEXT` | `ENUM('ENTRADA','SAIDA')` | NN | Não | — | Natureza da operação de estoque (`ENTRADA` ou `SAIDA`). |
| `quantidade` | `INTEGER` | `INT` | `CHECK (quantidade > 0)`, NN | Não | — | Quantidade de unidades movimentadas na operação. |
| `observacao` | `TEXT` | `VARCHAR(255)` | — | Sim | `NULL` | Anotações operacionais do operador (ex.: venda balcão, reposição). |
| `lote` | `TEXT` | `VARCHAR(50)` | — | Sim | `NULL` | Lote específico movimentado na operação. |
| `dataValidade` | `TEXT` | `DATE` | — | Sim | `NULL` | Validade do lote registrado no momento da movimentação. |
| `motivoAjuste` | `TEXT` | `VARCHAR(100)` | — | Sim | `NULL` | Justificativa em casos de inventário, quebra ou ajuste manual. |
| `precoUnitario` | `DOUBLE PRECISION` | `DECIMAL(10,2)` | NN | Não | `0` | Preço unitário praticado na data do lançamento (snapshot histórico). |
| `custoUnitario` | `DOUBLE PRECISION` | `DECIMAL(10,2)` | NN | Não | `0` | Custo unitário praticado na data do lançamento (base do CMV). |
| `valorTotal` | `DOUBLE PRECISION` | `DECIMAL(10,2)` | NN | Não | `0` | Valor total calculado da movimentação (`quantidade * precoUnitario`). |
| `dataMovimento` | `TEXT` | `DATETIME` | IDX (`idx_mov_bi`, `idx_mov_kardex`), NN | Não | `CURRENT_TIMESTAMP` | Data e hora exatas do registro para ordenação cronológica do Kardex. |
| `dataDevolucao` | `TEXT` | `DATETIME` | — | Sim | `NULL` | Data/hora do estorno/devolução; quando preenchida, anula o item nos cálculos de receita. |

---

## 5. Índices de Performance e Views Analíticas

### 5.1 Estratégia de Indexação
- **Isolamento Multi-Tenant:** `idx_cli_usuario`, `idx_forn_usuario`, `idx_prod_usuario` e `idx_mov_usuario` aceleram o filtro obrigatório por `idUsuario` em todas as consultas.
- **Operação Logística e PDV:** `idx_prod_fefo (idUsuario, dataValidade)`, `idx_prod_ean (idUsuario, codigoBarras)`, `idx_prod_cat (idUsuario, categoria)` e `idx_movimento_pedido (codigoPedido)`.
- **Inteligência de Negócios e Auditoria:** `idx_mov_bi (idUsuario, tipoMovimento, dataMovimento)` e `idx_mov_kardex (idUsuario, idProduto, dataMovimento)`.

### 5.2 Views Analíticas (`sql/schema_completo.sql`)
1. **`vw_estoque_critico`:** consolida em tempo real os produtos com saldo menor ou igual ao `estoqueMinimo` ou com `dataValidade` vencendo nos próximos 30 dias, já trazendo `diasParaVencer` e o telefone do fornecedor para reposição imediata.
2. **`vw_resumo_financeiro_produto`:** agrega por SKU o saldo atual, o capital imobilizado a custo (`quantidade * precoCusto`), o valor potencial de venda (`quantidade * preco`), o total de unidades vendidas (desconsiderando estornos onde `dataDevolucao IS NOT NULL`) e a receita acumulada.
