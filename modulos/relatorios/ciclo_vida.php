<?php
require_once __DIR__ . "/../../config/conexao.php";

if (!isset($_SESSION['usuarioLogado'])) {
    header('Location: ' . url('modulos/auth/login.php'));
    exit;
}

$idUsuario = obterIdUsuarioLogado();
$conexao = conectar();

// Ação inteligente: Aplicar desconto promocional escolhido pelo usuário para acelerar giro / prioridade FEFO
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['acao'] ?? '') === 'aplicar_promocao') {
    $faseRetorno = strtoupper(trim($_POST['faseRetorno'] ?? 'TODOS'));
    $fasesValidas = ['TODOS', 'FEFO', 'LANCAMENTO', 'CRESCIMENTO', 'MATURIDADE', 'DECLINIO'];
    if (!in_array($faseRetorno, $fasesValidas, true)) {
        $faseRetorno = 'TODOS';
    }
    if (validarTokenCSRF()) {
        $idProd = (int)($_POST['idProduto'] ?? 0);
        $desconto = round(min(90, max(1, (float)str_replace(',', '.', (string)($_POST['desconto'] ?? 15)))), 1);
        if ($idProd > 0 && is_object($conexao)) {
            $stmtP = mysqli_prepare($conexao, "SELECT nomeProduto, preco FROM produto WHERE idProduto = ? AND idUsuario = ?");
            mysqli_stmt_bind_param($stmtP, "ii", $idProd, $idUsuario);
            mysqli_stmt_execute($stmtP);
            $prodRow = mysqli_fetch_assoc(mysqli_stmt_get_result($stmtP));
            if ($prodRow) {
                $precoAntigo = (float)$prodRow['preco'];
                $novoPreco = max(0.01, round($precoAntigo * (1 - ($desconto / 100)), 2));
                $stmtUpd = mysqli_prepare($conexao, "UPDATE produto SET preco = ? WHERE idProduto = ? AND idUsuario = ?");
                mysqli_stmt_bind_param($stmtUpd, "dii", $novoPreco, $idProd, $idUsuario);
                mysqli_stmt_execute($stmtUpd);
                $descFmt = rtrim(rtrim(number_format($desconto, 1, ',', ''), '0'), ',');
                $_SESSION['flash_plm'] = [
                    'tipo' => 'sucesso',
                    'texto' => "🏷️ Desconto de <strong>{$descFmt}%</strong> aplicado com sucesso! Preço de <strong>" . htmlspecialchars($prodRow['nomeProduto']) . "</strong> atualizado de R$ " . number_format($precoAntigo, 2, ',', '.') . " para <strong>R$ " . number_format($novoPreco, 2, ',', '.') . "</strong>."
                ];
            }
        }
    }
    if (is_object($conexao)) mysqli_close($conexao);
    $qsRetorno = $faseRetorno !== 'TODOS' ? ('?fase=' . urlencode($faseRetorno) . '#secao-tabela-plm') : '#secao-tabela-plm';
    header('Location: ciclo_vida.php' . $qsRetorno);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['acao'] ?? '') === 'importar_sugestao') {
    if (validarTokenCSRF() && is_object($conexao)) {
        $nome = trim($_POST['nome'] ?? '');
        if ($nome !== '') {
            $cat = trim($_POST['categoria'] ?? 'Geral');
            $ean = trim($_POST['ean'] ?? '');
            $preco = (float)($_POST['preco'] ?? 49.90);
            $custo = (float)($_POST['precoCusto'] ?? round($preco * 0.62, 2));
            $stmtIns = mysqli_prepare($conexao, "INSERT INTO produto (idUsuario, codigoBarras, nomeProduto, categoria, preco, precoCusto, quantidade, estoqueMinimo, localizacao, descricao) VALUES (?, ?, ?, ?, ?, ?, 10, 5, 'A-01-01', 'Produto importado via Sugestão Inteligente de Mercado MVM.')");
            mysqli_stmt_bind_param($stmtIns, "isssdd", $idUsuario, $ean, $nome, $cat, $preco, $custo);
            mysqli_stmt_execute($stmtIns);
            $_SESSION['flash_plm'] = [
                'tipo' => 'sucesso',
                'texto' => "🚀 Produto <strong>" . htmlspecialchars($nome) . "</strong> importado para o seu catálogo com sucesso!"
            ];
        }
    }
    if (is_object($conexao)) mysqli_close($conexao);
    header('Location: ciclo_vida.php');
    exit;
}

$produtos = [];
$movimentosPorProd = [];
if (is_object($conexao)) {
    $stmt = mysqli_prepare($conexao, "SELECT * FROM produto WHERE idUsuario = ? ORDER BY nomeProduto ASC");
    mysqli_stmt_bind_param($stmt, "i", $idUsuario);
    mysqli_stmt_execute($stmt);
    $res = mysqli_stmt_get_result($stmt);
    if ($res) $produtos = mysqli_fetch_all($res, MYSQLI_ASSOC);

    $stmtM = mysqli_prepare($conexao, "SELECT idProduto, tipoMovimento, SUM(quantidade) AS qtd, COUNT(*) AS ops FROM movimento WHERE idUsuario = ? AND dataDevolucao IS NULL GROUP BY idProduto, tipoMovimento");
    mysqli_stmt_bind_param($stmtM, "i", $idUsuario);
    mysqli_stmt_execute($stmtM);
    $resM = mysqli_stmt_get_result($stmtM);
    if ($resM) {
        while ($rm = mysqli_fetch_assoc($resM)) {
            $pid = (int)$rm['idProduto'];
            if (!isset($movimentosPorProd[$pid])) $movimentosPorProd[$pid] = ['SAIDA' => 0, 'ENTRADA' => 0, 'OPS' => 0];
            $movimentosPorProd[$pid][$rm['tipoMovimento']] = (int)$rm['qtd'];
            $movimentosPorProd[$pid]['OPS'] += (int)$rm['ops'];
        }
    }
    mysqli_close($conexao);
}

$resumo = [
    'LANCAMENTO'  => ['label' => 'Lançamento',       'icone' => '🚀', 'cor' => '#3b82f6', 'qtd' => 0, 'capital' => 0.0],
    'CRESCIMENTO' => ['label' => 'Crescimento',      'icone' => '📈', 'cor' => '#10b981', 'qtd' => 0, 'capital' => 0.0],
    'MATURIDADE'  => ['label' => 'Maturidade',       'icone' => '⚖️', 'cor' => '#f59e0b', 'qtd' => 0, 'capital' => 0.0],
    'DECLINIO'    => ['label' => 'Declínio / Risco', 'icone' => '📉', 'cor' => '#ef4444', 'qtd' => 0, 'capital' => 0.0],
];

$itens = [];
$hojeTs = strtotime(date('Y-m-d'));
foreach ($produtos as $p) {
    $pid = (int)$p['idProduto'];
    $est = (int)$p['quantidade'];
    $min = max(1, (int)($p['estoqueMinimo'] ?? 10));
    $preco = (float)$p['preco'];
    $custo = (float)$p['precoCusto'] > 0 ? (float)$p['precoCusto'] : ($preco * 0.6);
    $capital = round($est * $custo, 2);
    $margem = $preco > 0 ? round((($preco - $custo) / $preco) * 100, 1) : 0;

    $totalVendido = $movimentosPorProd[$pid]['SAIDA'] ?? 0;
    $totalOps = $movimentosPorProd[$pid]['OPS'] ?? 0;
    $mediaDia = $totalVendido / 30;
    $diasCobertura = $mediaDia > 0 ? (int)round($est / $mediaDia) : ($est > 0 ? 999 : 0);

    $diasVal = null;
    if (!empty($p['dataValidade'])) {
        $diasVal = (int)round((strtotime($p['dataValidade']) - $hojeTs) / 86400);
    }

    $isFefo = ($diasVal !== null && $diasVal <= 60 && $est > 0);
    $fase = 'MATURIDADE';
    $motivo = 'Demanda estável e estoque equilibrado';
    $acao = 'Manter reposição padrão';
    $podePromocao = false;
    $descontoSugerido = 10;

    if (($diasVal !== null && $diasVal <= 30 && $est > 0) || ($totalVendido === 0 && $est > $min) || $diasCobertura > 120) {
        $fase = 'DECLINIO';
        if ($diasVal !== null && $diasVal <= 0) {
            $motivo = 'Lote vencido em estoque — bloqueio imediato FEFO';
            $acao = 'Auditar e baixar perda no Kardex';
            $descontoSugerido = 50;
        } elseif ($diasVal !== null && $diasVal <= 15) {
            $motivo = "Validade urgente ({$diasVal} dia(s)) — prioridade máxima FEFO";
            $acao = 'Aplicar queima promocional urgente (-25%)';
            $podePromocao = true;
            $descontoSugerido = 25;
        } elseif ($diasVal !== null && $diasVal <= 30) {
            $motivo = "Validade crítica ({$diasVal} dia(s)) — risco de perda";
            $acao = 'Aplicar queima promocional (-20%)';
            $podePromocao = true;
            $descontoSugerido = 20;
        } else {
            $motivo = $totalVendido === 0 ? 'Sem saídas registradas (capital parado)' : "Cobertura excessiva ({$diasCobertura} dias)";
            $acao = 'Aplicar promoção de giro (-15%)';
            $podePromocao = true;
            $descontoSugerido = 15;
        }
    } elseif ($isFefo) {
        $fase = 'MATURIDADE';
        $motivo = "Validade próxima ({$diasVal} dia(s)) — atenção FEFO";
        $acao = 'Aplicar desconto preventivo (-15%)';
        $podePromocao = true;
        $descontoSugerido = 15;
    } elseif ($totalVendido >= 20 || ($totalOps >= 3 && $est <= $min * 2)) {
        $fase = 'CRESCIMENTO';
        $motivo = "Alto giro ({$totalVendido} un vendidas)";
        $acao = $est <= $min ? 'Repor estoque com urgência' : 'Garantir estoque de segurança';
    } elseif ($totalOps <= 1 && $est > 0) {
        $fase = 'LANCAMENTO';
        $motivo = 'Item recém-introduzido aguardando tração comercial';
        $acao = 'Destacar no PDV e criar combo';
    }

    $resumo[$fase]['qtd']++;
    $resumo[$fase]['capital'] += $capital;

    $p['fase'] = $fase;
    $p['faseInfo'] = $resumo[$fase];
    $p['totalVendido'] = $totalVendido;
    $p['capitalParado'] = $capital;
    $p['custoUnitario'] = round($custo, 2);
    $p['margemPct'] = $margem;
    $p['diasCobertura'] = $diasCobertura;
    $p['diasParaVencer'] = $diasVal;
    $p['isFefo'] = $isFefo;
    $p['descontoSugerido'] = $descontoSugerido;
    $p['motivo'] = $motivo;
    $p['acaoSugerida'] = $acao;
    $p['podePromocao'] = $podePromocao;
    $itens[] = $p;
}

$itensFefo = array_values(array_filter($itens, fn($i) => !empty($i['isFefo'])));
usort($itensFefo, fn($a, $b) => ($a['diasParaVencer'] ?? 9999) <=> ($b['diasParaVencer'] ?? 9999));

$faseFiltro = strtoupper($_GET['fase'] ?? 'TODOS');
$idProdutoFoco = (int)($_GET['idProduto'] ?? 0);
if ($faseFiltro === 'FEFO') {
    $itensExibidos = $itensFefo;
} elseif ($faseFiltro === 'TODOS') {
    $itensExibidos = $itens;
} else {
    $itensExibidos = array_values(array_filter($itens, fn($i) => $i['fase'] === $faseFiltro));
}
$totalCapital = array_sum(array_column($resumo, 'capital'));

$titulo_pagina = "Ciclo de Vida dos Produtos (PLM) - MVM";
require_once __DIR__ . "/../../templates/header.php";
?>

<div class="page-container">
    <?php if (!empty($_SESSION['flash_plm'])): ?>
        <div class="alert-box <?= $_SESSION['flash_plm']['tipo'] === 'sucesso' ? 'success' : 'error' ?>">
            <span>🔥</span>
            <p><?= $_SESSION['flash_plm']['texto'] ?></p>
        </div>
        <?php unset($_SESSION['flash_plm']); ?>
    <?php endif; ?>

    <div class="page-header-row">
        <div class="page-header-titles">
            <h1>♻️ Gestão Inteligente do Ciclo de Vida dos Produtos (PLM)</h1>
            <p>Classificação automática de maturidade comercial, cobertura de estoque, capital parado e ações de queima FEFO</p>
        </div>
        <div class="page-header-actions" style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="<?= url('modulos/produtos/produto.php') ?>" class="btn-secondary"><span>📦</span> Catálogo</a>
            <a href="<?= url('modulos/movimentos/movimento.php') ?>" class="btn-primary"><span>➕</span> Registrar Saída / Reposição</a>
        </div>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <?php foreach (['LANCAMENTO', 'CRESCIMENTO', 'MATURIDADE', 'DECLINIO'] as $chave): $info = $resumo[$chave]; $ativo = ($faseFiltro === $chave); ?>
            <a href="ciclo_vida.php?fase=<?= $ativo ? 'TODOS' : $chave ?>" style="text-decoration:none; background: var(--card); border: 2px solid <?= $ativo ? $info['cor'] : 'var(--border)' ?>; border-top: 4px solid <?= $info['cor'] ?>; border-radius: var(--radius); padding: 18px 20px; display: block;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span style="font-size:12px; font-weight:800; text-transform:uppercase; color:<?= $info['cor'] ?>;"><?= $info['icone'] ?> <?= $info['label'] ?></span>
                    <span style="font-size:11px; font-weight:700; color:var(--text-muted);"><?= $ativo ? 'Filtrado ✓' : 'Filtrar' ?></span>
                </div>
                <div style="font-size:28px; font-weight:900; color:var(--text);"><?= $info['qtd'] ?> <small style="font-size:13px; font-weight:600; color:var(--text-muted);">SKU(s)</small></div>
                <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">Capital alocado: <strong style="color:var(--text);">R$ <?= number_format($info['capital'], 2, ',', '.') ?></strong></div>
            </a>
        <?php endforeach; ?>
    </div>

    <div class="pbi-grid-2cols" style="margin-bottom: 24px;">
        <div class="pbi-visual-card">
            <div class="pbi-visual-header">
                <div class="pbi-visual-title-box">
                    <h3><span>📊</span> Distribuição do Portfólio por Estágio (PLM)</h3>
                    <p>Quantidade de SKUs em Lançamento, Crescimento, Maturidade e Declínio</p>
                </div>
            </div>
            <div id="chart-plm-fases" style="min-height: 250px;"></div>
        </div>

        <div class="pbi-visual-card">
            <div class="pbi-visual-header">
                <div class="pbi-visual-title-box">
                    <h3><span>💡</span> Diagnóstico Automático de Capital</h3>
                    <p>Visão consolidada do capital imobilizado e oportunidades de giro</p>
                </div>
            </div>
            <div style="padding: 10px 4px; display:flex; flex-direction:column; gap:12px;">
                <div style="background:var(--bg-subtle); border:1px solid var(--border); border-radius:10px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Capital Total Imobilizado em Custo</div>
                    <div style="font-size:24px; font-weight:900; color:var(--primary); margin-top:2px;">R$ <?= number_format($totalCapital, 2, ',', '.') ?></div>
                </div>
                <div style="background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.28); border-radius:10px; padding:14px 16px;">
                    <div style="font-size:11.5px; color:#ef4444; text-transform:uppercase; font-weight:800;">⚠️ Atenção: Capital em Declínio / Risco FEFO</div>
                    <div style="font-size:22px; font-weight:900; color:#ef4444; margin-top:2px;">R$ <?= number_format($resumo['DECLINIO']['capital'], 2, ',', '.') ?> <small style="font-size:12px; font-weight:600;">(<?= $resumo['DECLINIO']['qtd'] ?> item(ns))</small></div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">Use a ação de promoção automática abaixo para recuperar liquidez antes do vencimento.</div>
                </div>
            </div>
        </div>
    </div>

    <div id="secao-tabela-plm" style="scroll-margin-top: 24px;"></div>

    <?php if ($faseFiltro === 'FEFO'): ?>
        <div class="alert-box" style="margin-bottom: 16px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.14) 0%, rgba(239, 68, 68, 0.08) 100%); border: 1px solid rgba(245, 158, 11, 0.45); color: var(--text);">
            <span>⏳</span>
            <p style="margin:0;">
                <strong>Prioridade FEFO ativa (<?= count($itensFefo) ?> item(ns)):</strong> listando os lotes com vencimento próximo ordenados do mais urgente para o mais distante. Clique em <strong>🏷️ Aplicar Desconto</strong> no produto desejado para escolher o percentual e atualizar o preço automaticamente.
            </p>
        </div>
    <?php endif; ?>

    <div class="table-filter-bar" style="flex-wrap:wrap; gap:10px; margin-bottom:16px;">
        <div class="search-box">
            <span>🔍</span>
            <input type="text" placeholder="Filtrar produto, fase ou recomendação..." data-table-search="#tabela-plm">
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <a href="ciclo_vida.php?fase=TODOS#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'TODOS' ? 'active' : '' ?>" style="text-decoration:none;">Todos (<?= count($itens) ?>)</a>
            <a href="ciclo_vida.php?fase=FEFO#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'FEFO' ? 'active' : '' ?>" style="text-decoration:none;<?= $faseFiltro === 'FEFO' ? ' background:#d97706; border-color:#d97706; color:#fff;' : ' border-color:rgba(245,158,11,0.5); color:#d97706;' ?>">⏳ Prioridade FEFO (<?= count($itensFefo) ?>)</a>
            <a href="ciclo_vida.php?fase=LANCAMENTO#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'LANCAMENTO' ? 'active' : '' ?>" style="text-decoration:none;">🚀 Lançamento</a>
            <a href="ciclo_vida.php?fase=CRESCIMENTO#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'CRESCIMENTO' ? 'active' : '' ?>" style="text-decoration:none;">📈 Crescimento</a>
            <a href="ciclo_vida.php?fase=MATURIDADE#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'MATURIDADE' ? 'active' : '' ?>" style="text-decoration:none;">⚖️ Maturidade</a>
            <a href="ciclo_vida.php?fase=DECLINIO#secao-tabela-plm" class="pbi-pill-btn <?= $faseFiltro === 'DECLINIO' ? 'active' : '' ?>" style="text-decoration:none;">📉 Declínio / Risco</a>
        </div>
    </div>

    <div class="table-card">
        <div class="table-responsive">
            <table class="data-table" id="tabela-plm">
                <thead>
                    <tr>
                        <th style="width: 24%;">Produto &amp; Preço</th>
                        <th style="width: 14%;">Estágio (PLM)</th>
                        <th style="width: 14%;">Giro &amp; Cobertura</th>
                        <th style="width: 14%;">Capital / Margem</th>
                        <th style="width: 18%;">Diagnóstico Inteligente</th>
                        <th style="width: 16%; text-align: right;">Ação Recomendada</th>
                    </tr>
                </thead>
                <tbody>
                    <?php if (empty($itensExibidos)): ?>
                        <tr class="empty-row"><td colspan="6" style="text-align:center; padding:42px; color:var(--text-muted);"><?= $faseFiltro === 'FEFO' ? 'Nenhum produto com validade próxima (≤ 60 dias) encontrado.' : 'Nenhum produto encontrado neste estágio.' ?></td></tr>
                    <?php else: foreach ($itensExibidos as $it): ?>
                        <?php
                            $valInfoTxt = '';
                            if (!empty($it['dataValidade'])) {
                                $dtFmt = date('d/m/Y', strtotime($it['dataValidade']));
                                $loteTxt = !empty($it['lote']) ? "Lote {$it['lote']} • " : '';
                                if ($it['diasParaVencer'] !== null && $it['diasParaVencer'] < 0) {
                                    $valInfoTxt = "{$loteTxt}Vencido em {$dtFmt}";
                                } elseif ($it['diasParaVencer'] === 0) {
                                    $valInfoTxt = "{$loteTxt}Vence hoje ({$dtFmt})";
                                } else {
                                    $valInfoTxt = "{$loteTxt}Vence em {$dtFmt} ({$it['diasParaVencer']} dia(s))";
                                }
                            }
                            $destaqueFoco = ($idProdutoFoco > 0 && (int)$it['idProduto'] === $idProdutoFoco);
                            $btnDestaque = !empty($it['isFefo']) || !empty($it['podePromocao']);
                        ?>
                        <tr<?= $destaqueFoco ? ' style="background: rgba(245, 158, 11, 0.10);"' : '' ?>>
                            <td>
                                <strong><?= htmlspecialchars($it['nomeProduto']) ?></strong>
                                <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">Estoque: <strong><?= (int)$it['quantidade'] ?> un</strong> &bull; Preço: <strong>R$ <?= number_format((float)$it['preco'], 2, ',', '.') ?></strong></div>
                                <?php if ($valInfoTxt !== ''): ?>
                                    <div style="font-size:11px; margin-top:3px; font-weight:700; color:<?= ($it['diasParaVencer'] !== null && $it['diasParaVencer'] <= 15) ? '#ef4444' : '#d97706' ?>;">⏳ <?= htmlspecialchars($valInfoTxt) ?></div>
                                <?php endif; ?>
                            </td>
                            <td>
                                <span style="display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:20px; font-size:11.5px; font-weight:800; background:<?= $it['faseInfo']['cor'] ?>1f; color:<?= $it['faseInfo']['cor'] ?>; border:1px solid <?= $it['faseInfo']['cor'] ?>44;">
                                    <?= $it['faseInfo']['icone'] ?> <?= $it['faseInfo']['label'] ?>
                                </span>
                            </td>
                            <td>
                                <div style="font-size:12.5px; font-weight:700;"><?= $it['totalVendido'] ?> un vendidas</div>
                                <div style="font-size:11px; color:var(--text-muted);">Cobertura: <?= $it['diasCobertura'] >= 999 ? 'Sem giro' : $it['diasCobertura'] . ' dias' ?></div>
                            </td>
                            <td>
                                <div style="font-family:'JetBrains Mono',monospace; font-size:12.5px; font-weight:700;">R$ <?= number_format($it['capitalParado'], 2, ',', '.') ?></div>
                                <div style="font-size:11px; color:<?= $it['margemPct'] >= 20 ? '#10b981' : '#f59e0b' ?>;">Margem: <?= $it['margemPct'] ?>%</div>
                            </td>
                            <td>
                                <div style="font-size:12px; color:var(--text); font-weight:600;"><?= htmlspecialchars($it['motivo']) ?></div>
                                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">Sugestão: <?= htmlspecialchars($it['acaoSugerida']) ?></div>
                            </td>
                            <td style="text-align: right;">
                                <div style="display:inline-flex; gap:6px; align-items:center; justify-content:flex-end; flex-wrap:wrap;">
                                    <button type="button"
                                        class="<?= $btnDestaque ? 'btn-primary' : 'btn-secondary' ?>"
                                        style="padding:6px 11px; font-size:11.5px;<?= $btnDestaque ? ' background:' . (!empty($it['isFefo']) ? '#d97706' : '#ef4444') . '; border:none; color:#fff;' : '' ?>"
                                        data-desconto-prod="<?= (int)$it['idProduto'] ?>"
                                        data-nome="<?= htmlspecialchars($it['nomeProduto'], ENT_QUOTES, 'UTF-8') ?>"
                                        data-preco="<?= number_format((float)$it['preco'], 2, '.', '') ?>"
                                        data-custo="<?= number_format((float)$it['custoUnitario'], 2, '.', '') ?>"
                                        data-sugerido="<?= (int)$it['descontoSugerido'] ?>"
                                        data-validade="<?= htmlspecialchars($valInfoTxt, ENT_QUOTES, 'UTF-8') ?>"
                                        onclick="abrirModalDescontoPlm(this)">
                                        🏷️ Aplicar Desconto
                                    </button>
                                    <a href="<?= url('modulos/relatorios/kardex.php') ?>?idProduto=<?= (int)$it['idProduto'] ?>" class="btn-secondary" style="padding:6px 9px; font-size:11.5px;" title="Ver Extrato Kardex">📜</a>
                                </div>
                            </td>
                        </tr>
                    <?php endforeach; endif; ?>
                </tbody>
            </table>
        </div>
    </div>

    <!-- MODAL DE DESCONTO PERSONALIZADO (PRIORIDADE FEFO / CICLO DE VIDA) -->
    <div id="modal-desconto-plm" class="modal-container modal-dialog-center" style="display:none;" onclick="if(event.target===this) fecharModalDescontoPlm();">
        <div class="confirm-dialog-card" style="max-width: 480px; text-align: left; padding: 0; overflow: hidden;">
            <div style="display:flex; align-items:center; justify-content:space-between; padding: 16px 20px; border-bottom: 1px solid var(--border);">
                <h3 style="margin:0; font-size:15.5px; display:flex; align-items:center; gap:8px;"><span>🏷️</span> Aplicar Desconto Promocional</h3>
                <button type="button" onclick="fecharModalDescontoPlm()" style="background:none; border:none; color:var(--text-muted); font-size:22px; line-height:1; cursor:pointer; padding:2px 6px;" title="Fechar">&times;</button>
            </div>
            <form action="ciclo_vida.php" method="POST">
                <?= campoCSRF() ?>
                <input type="hidden" name="acao" value="aplicar_promocao">
                <input type="hidden" name="idProduto" id="plm-desc-id-produto" value="">
                <input type="hidden" name="faseRetorno" value="<?= htmlspecialchars($faseFiltro) ?>">
                <div style="padding: 20px; display:flex; flex-direction:column; gap:14px;">
                    <div style="background:var(--bg-subtle); border:1px solid var(--border); border-radius:10px; padding:12px 14px;">
                        <strong id="plm-desc-nome-produto" style="display:block; font-size:14px; color:var(--text);">Produto</strong>
                        <span id="plm-desc-validade-info" style="display:none; font-size:11.5px; color:#d97706; font-weight:700; margin-top:4px;"></span>
                        <div style="display:flex; gap:16px; margin-top:6px; font-size:12px; color:var(--text-muted);">
                            <span>Preço atual: <strong id="plm-desc-preco-atual" style="color:var(--text);">R$ 0,00</strong></span>
                            <span>Custo unit.: <strong id="plm-desc-custo-atual" style="color:var(--text);">R$ 0,00</strong></span>
                        </div>
                    </div>

                    <div>
                        <label style="display:block; font-size:12px; font-weight:700; margin-bottom:8px; color:var(--text);">Escolha o percentual de desconto (%)</label>
                        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px;">
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="5" onclick="definirDescontoPlm(5)">5%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="10" onclick="definirDescontoPlm(10)">10%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="15" onclick="definirDescontoPlm(15)">15%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="20" onclick="definirDescontoPlm(20)">20%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="30" onclick="definirDescontoPlm(30)">30%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="40" onclick="definirDescontoPlm(40)">40%</button>
                            <button type="button" class="pbi-pill-btn plm-quick-desc" data-pct="50" onclick="definirDescontoPlm(50)">50%</button>
                        </div>
                        <div style="display:grid; grid-template-columns: 1fr 110px; gap:12px; align-items:center;">
                            <input type="range" id="plm-desc-slider" min="1" max="80" step="1" value="15" oninput="definirDescontoPlm(this.value)" style="width:100%; accent-color:#d97706; cursor:pointer;">
                            <div style="display:flex; align-items:center; gap:4px;">
                                <input type="number" id="plm-desc-input" name="desconto" min="1" max="90" step="0.5" value="15" required oninput="atualizarPreviewDescontoPlm()" style="width:100%; text-align:center; font-weight:800; font-size:14px;">
                                <span style="font-weight:800; color:var(--text-muted);">%</span>
                            </div>
                        </div>
                    </div>

                    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:8px; background:var(--bg-subtle); border:1px solid var(--border); border-radius:10px; padding:12px;">
                        <div>
                            <span style="display:block; font-size:10.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Desconto</span>
                            <strong id="plm-desc-valor-abatido" style="font-size:13.5px; color:#ef4444;">- R$ 0,00</strong>
                        </div>
                        <div>
                            <span style="display:block; font-size:10.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Novo Preço</span>
                            <strong id="plm-desc-novo-preco" style="font-size:15px; color:#10b981;">R$ 0,00</strong>
                        </div>
                        <div>
                            <span style="display:block; font-size:10.5px; color:var(--text-muted); text-transform:uppercase; font-weight:700;">Nova Margem</span>
                            <strong id="plm-desc-nova-margem" style="font-size:13.5px; color:var(--text);">0%</strong>
                        </div>
                    </div>
                    <div id="plm-desc-aviso-custo" style="display:none; font-size:11.5px; color:#f59e0b; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:8px; padding:8px 10px; font-weight:600;">
                        ⚠️ Atenção: o novo preço promocional ficará abaixo do preço de custo unitário.
                    </div>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:10px; padding: 14px 20px; border-top: 1px solid var(--border); background: var(--bg-subtle);">
                    <button type="button" class="btn-secondary" onclick="fecharModalDescontoPlm()">Cancelar</button>
                    <button type="submit" class="btn-primary" style="background:#d97706; border:none;">✅ Aplicar Desconto no Produto</button>
                </div>
            </form>
        </div>
    </div>

    <div class="pbi-visual-card" style="margin-top: 26px;">
        <div class="pbi-visual-header" style="border-bottom: 1px solid var(--border); padding-bottom: 14px; margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
            <div class="pbi-visual-title-box">
                <h3><span>🌐</span> Sugestões de Produtos da Internet para Aumentar seu Faturamento</h3>
                <p id="plm-sugestoes-sub">Analisando seu perfil comercial e buscando oportunidades reais na web...</p>
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <select id="select-marketplace-plm" onchange="carregarSugestoesWeb()" style="padding:8px 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg-subtle); color:var(--text); font-size:12.5px; font-weight:600; cursor:pointer;">
                    <option value="todos">🌐 Todos os Marketplaces (10)</option>
                    <option value="mercadolivre">🟡 Mercado Livre</option>
                    <option value="amazon">🟠 Amazon Brasil</option>
                    <option value="shopee">🔴 Shopee</option>
                    <option value="aliexpress">🛒 AliExpress</option>
                    <option value="shein">🟣 Shein</option>
                    <option value="magalu">🔵 Magazine Luiza (Magalu)</option>
                    <option value="kabum">⚡ KaBuM!</option>
                    <option value="google_shopping">🔎 Google Shopping</option>
                    <option value="temu">🛍️ Temu</option>
                    <option value="casas_bahia">🏬 Casas Bahia</option>
                </select>
                <input type="text" id="input-nicho-plm" placeholder="Ex: teclado, mouse, bebidas, moda, casa..." onkeydown="if(event.key==='Enter'){event.preventDefault();carregarSugestoesWeb();}" style="padding:8px 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg-subtle); color:var(--text); font-size:12.5px;">
                <button type="button" onclick="carregarSugestoesWeb()" class="btn-primary" style="padding:8px 14px; font-size:12.5px;">🔍 Buscar na Internet</button>
            </div>
        </div>
        <div id="aviso-compat-sugestoes" style="display:none; margin-bottom:14px; padding:10px 14px; border-radius:10px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.4); color:var(--text); font-size:12.5px; line-height:1.45;"></div>
        <div id="grid-sugestoes-web" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap:16px;">
            <div style="grid-column:1/-1; text-align:center; padding:30px; color:var(--text-muted);">⏳ Buscando produtos compatíveis com o seu perfil na internet...</div>
        </div>
    </div>
</div>

<script>
function escPlmHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function carregarSugestoesWeb() {
    const grid = document.getElementById('grid-sugestoes-web');
    const sub = document.getElementById('plm-sugestoes-sub');
    const nicho = (document.getElementById('input-nicho-plm').value || '').trim();
    const marketplaceEl = document.getElementById('select-marketplace-plm');
    const marketplace = marketplaceEl ? marketplaceEl.value : 'todos';
    grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:30px; color:var(--text-muted);">⏳ Pesquisando produtos nos marketplaces para o seu perfil...</div>';
    try {
        const params = new URLSearchParams();
        if (nicho) params.set('nicho', nicho);
        if (marketplace) params.set('marketplace', marketplace);
        const qs = params.toString();
        const resp = await fetch('<?= url('api/sugestoes_produtos.php') ?>' + (qs ? '?' + qs : ''));
        const data = await resp.json();
        if (!data.sucesso || !data.sugestoes || data.sugestoes.length === 0) {
            grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:24px; color:var(--text-muted);">Nenhuma sugestão encontrada. Tente outro termo ou marketplace acima.</div>';
            return;
        }
        sub.innerHTML = 'Perfil detectado: <strong>' + escPlmHtml(data.perfil_nicho) + '</strong> &bull; Fonte: <strong>' + escPlmHtml(data.fonte) + '</strong>';
        const avisoBox = document.getElementById('aviso-compat-sugestoes');
        if (avisoBox) {
            if (data.aviso_compatibilidade) {
                avisoBox.innerHTML = '⚠️ <strong>Filtro de Compatibilidade:</strong> ' + escPlmHtml(data.aviso_compatibilidade);
                avisoBox.style.display = 'block';
            } else {
                avisoBox.style.display = 'none';
            }
        }
        grid.innerHTML = data.sugestoes.map(s => {
            const mkNome = s.marketplaceNome || s.origem || 'Mercado Livre';
            const mkCor = s.marketplaceCor || '#eab308';
            const mkPerfil = s.marketplacePerfil || 'Varejo Nacional';
            const margemTxt = Number(s.margemPct || 38).toFixed(1).replace('.', ',') + '%';
            const imgHtml = s.imagem
                ? '<img src="' + escPlmHtml(s.imagem) + '" alt="" style="width:58px;height:58px;object-fit:contain;border-radius:8px;background:#fff;padding:4px;border:1px solid var(--border);flex-shrink:0;">'
                : '<div style="width:58px;height:58px;border-radius:8px;background:var(--bg-subtle);display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">🚀</div>';
            const compHtml = (Array.isArray(s.linksComparacao) && s.linksComparacao.length > 0)
                ? '<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding-top:6px;border-top:1px dashed var(--border);">'
                  + '<span style="font-size:10.5px;color:var(--text-muted);font-weight:600;margin-right:2px;">Comparar:</span>'
                  + s.linksComparacao.map(c =>
                      '<a href="' + escPlmHtml(c.url) + '" target="_blank" rel="noopener noreferrer" title="Pesquisar em ' + escPlmHtml(c.nome) + '" style="font-size:10.5px;padding:2px 7px;border-radius:999px;border:1px solid ' + escPlmHtml(c.cor) + '55;background:' + escPlmHtml(c.cor) + '15;color:' + escPlmHtml(c.cor) + ';font-weight:700;text-decoration:none;white-space:nowrap;">' + escPlmHtml(c.sigla) + ' ↗</a>'
                    ).join('')
                  + '</div>'
                : '';
            return '<div style="background:var(--bg-subtle);border:1px solid var(--border);border-radius:12px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">'
                + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">'
                + '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:' + escPlmHtml(mkCor) + '20;color:' + escPlmHtml(mkCor) + ';border:1px solid ' + escPlmHtml(mkCor) + '55;">🏷️ ' + escPlmHtml(mkNome) + ' &bull; ' + escPlmHtml(mkPerfil) + '</span>'
                + '<span style="font-size:10.5px;font-weight:700;color:#10b981;">Margem ~' + margemTxt + '</span>'
                + '</div>'
                + '<div style="display:flex;gap:12px;align-items:flex-start;">' + imgHtml
                + '<div><strong style="font-size:13.5px;color:var(--text);display:block;line-height:1.35;">' + escPlmHtml(s.nome) + '</strong>'
                + '<span style="font-size:11px;color:#10b981;font-weight:700;display:block;margin-top:4px;">💡 ' + escPlmHtml(s.motivo) + '</span></div></div>'
                + '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;background:var(--card);padding:10px;border-radius:8px;border:1px solid var(--border);font-size:12px;">'
                + '<div><span style="color:var(--text-muted);display:block;font-size:10.5px;">Preço Sugerido</span><strong style="color:var(--primary);font-size:13.5px;">R$ ' + Number(s.preco).toFixed(2).replace('.', ',') + '</strong></div>'
                + '<div><span style="color:var(--text-muted);display:block;font-size:10.5px;">Custo Est.</span><strong style="color:var(--text);font-size:13.5px;">R$ ' + Number(s.precoCusto).toFixed(2).replace('.', ',') + '</strong></div>'
                + '<div><span style="color:var(--text-muted);display:block;font-size:10.5px;">Potencial/Mês</span><strong style="color:#10b981;font-size:13.5px;">+R$ ' + Number(s.potencialMes).toFixed(2).replace('.', ',') + '</strong></div>'
                + '</div>'
                + compHtml
                + '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">'
                + '<a href="' + escPlmHtml(s.link) + '" target="_blank" rel="noopener noreferrer" style="font-size:11.5px;color:' + escPlmHtml(mkCor) + ';font-weight:700;text-decoration:none;">🛒 Ver em ' + escPlmHtml(mkNome) + ' ↗</a>'
                + '<form action="ciclo_vida.php" method="POST" style="margin:0;">'
                + '<?= campoCSRF() ?>'
                + '<input type="hidden" name="acao" value="importar_sugestao">'
                + '<input type="hidden" name="nome" value="' + escPlmHtml(s.nome) + '">'
                + '<input type="hidden" name="categoria" value="' + escPlmHtml(s.categoria || 'Geral') + '">'
                + '<input type="hidden" name="ean" value="' + escPlmHtml(s.ean || '') + '">'
                + '<input type="hidden" name="preco" value="' + Number(s.preco) + '">'
                + '<input type="hidden" name="precoCusto" value="' + Number(s.precoCusto) + '">'
                + '<button type="submit" class="btn-primary" style="padding:7px 12px;font-size:11.5px;">➕ Importar para Catálogo</button>'
                + '</form></div></div>';
        }).join('');
    } catch (e) {
        grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:24px; color:#ef4444;">Erro ao consultar sugestões na internet.</div>';
    }
}
let plmDescEstado = { preco: 0, custo: 0 };

function fmtBrlPlm(v) {
    return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
}

function abrirModalDescontoPlm(btn) {
    if (!btn) return;
    const id = btn.getAttribute('data-desconto-prod') || '';
    const nome = btn.getAttribute('data-nome') || 'Produto';
    const preco = parseFloat(btn.getAttribute('data-preco') || '0') || 0;
    const custo = parseFloat(btn.getAttribute('data-custo') || '0') || 0;
    const sugerido = parseFloat(btn.getAttribute('data-sugerido') || '15') || 15;
    const validade = btn.getAttribute('data-validade') || '';

    plmDescEstado = { preco, custo };
    document.getElementById('plm-desc-id-produto').value = id;
    document.getElementById('plm-desc-nome-produto').textContent = nome;
    document.getElementById('plm-desc-preco-atual').textContent = fmtBrlPlm(preco);
    document.getElementById('plm-desc-custo-atual').textContent = fmtBrlPlm(custo);

    const valEl = document.getElementById('plm-desc-validade-info');
    if (validade) {
        valEl.textContent = '⏳ ' + validade;
        valEl.style.display = 'block';
    } else {
        valEl.style.display = 'none';
    }

    definirDescontoPlm(sugerido);

    const modal = document.getElementById('modal-desconto-plm');
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function fecharModalDescontoPlm() {
    const modal = document.getElementById('modal-desconto-plm');
    if (modal) {
        modal.classList.remove('active');
        modal.style.display = 'none';
        document.body.style.overflow = '';
    }
}

function definirDescontoPlm(pct) {
    const num = Math.min(90, Math.max(1, parseFloat(pct) || 15));
    const input = document.getElementById('plm-desc-input');
    const slider = document.getElementById('plm-desc-slider');
    if (input) input.value = num;
    if (slider) slider.value = Math.min(80, Math.round(num));
    atualizarPreviewDescontoPlm();
}

function atualizarPreviewDescontoPlm() {
    const input = document.getElementById('plm-desc-input');
    const slider = document.getElementById('plm-desc-slider');
    const pct = Math.min(90, Math.max(1, parseFloat(input ? input.value : 15) || 0));
    if (slider) slider.value = Math.min(80, Math.max(1, Math.round(pct)));

    document.querySelectorAll('.plm-quick-desc').forEach(b => {
        const bp = parseFloat(b.getAttribute('data-pct') || '0');
        b.classList.toggle('active', Math.abs(bp - pct) < 0.01);
    });

    const preco = plmDescEstado.preco || 0;
    const custo = plmDescEstado.custo || 0;
    const novoPreco = Math.max(0.01, Number((preco * (1 - pct / 100)).toFixed(2)));
    const abatido = Math.max(0, Number((preco - novoPreco).toFixed(2)));
    const novaMargem = novoPreco > 0 ? Number((((novoPreco - custo) / novoPreco) * 100).toFixed(1)) : 0;

    document.getElementById('plm-desc-valor-abatido').textContent = '- ' + fmtBrlPlm(abatido);
    document.getElementById('plm-desc-novo-preco').textContent = fmtBrlPlm(novoPreco);
    const margemEl = document.getElementById('plm-desc-nova-margem');
    margemEl.textContent = novaMargem.toFixed(1).replace('.', ',') + '%';
    margemEl.style.color = novoPreco < custo ? '#ef4444' : (novaMargem >= 20 ? '#10b981' : '#f59e0b');

    const avisoEl = document.getElementById('plm-desc-aviso-custo');
    if (avisoEl) avisoEl.style.display = (custo > 0 && novoPreco < custo) ? 'block' : 'none';
}

document.addEventListener('DOMContentLoaded', function() {
    carregarSugestoesWeb();
    const focoId = <?= (int)$idProdutoFoco ?>;
    if (focoId > 0) {
        const btnFoco = document.querySelector('[data-desconto-prod="' + focoId + '"]');
        if (btnFoco) abrirModalDescontoPlm(btnFoco);
    }
    if (window.ApexCharts && document.querySelector('#chart-plm-fases')) {
        new ApexCharts(document.querySelector('#chart-plm-fases'), {
            chart: { type: 'donut', height: 250 },
            series: [<?= $resumo['LANCAMENTO']['qtd'] ?>, <?= $resumo['CRESCIMENTO']['qtd'] ?>, <?= $resumo['MATURIDADE']['qtd'] ?>, <?= $resumo['DECLINIO']['qtd'] ?>],
            labels: ['🚀 Lançamento', '📈 Crescimento', '⚖️ Maturidade', '📉 Declínio / Risco'],
            colors: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444'],
            legend: { position: 'bottom' }
        }).render();
    }
});
</script>

<?php require_once __DIR__ . "/../../templates/footer.php"; ?>
