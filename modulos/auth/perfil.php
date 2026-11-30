<?php
require_once __DIR__ . '/../../config/conexao.php';

if (!isset($_SESSION['usuarioLogado'])) {
    header('Location: ' . url('modulos/auth/login.php'));
    exit;
}

$idUsuario = obterIdUsuarioLogado();
$erro = '';
$sucesso = '';

$usuarioAtual = [
    'idUsuario'       => $idUsuario,
    'nomeUsuario'     => $_SESSION['usuarioLogado'] ?? '',
    'emailUsuario'    => $_SESSION['emailUsuario'] ?? '',
    'planoAssinatura' => $_SESSION['planoUsuario'] ?? 'ESSENCIAL',
    'cicloPlano'      => $_SESSION['cicloPlano'] ?? 'MENSAL',
    'validadePlano'   => $_SESSION['validadePlano'] ?? '',
    'apiToken'        => '',
    'senhaUsuario'    => '',
];

$conexao = conectar();
if (is_object($conexao)) {
    $st = mvm_db_prepare($conexao, "SELECT idUsuario, nomeUsuario, emailUsuario, senhaUsuario, planoAssinatura, cicloPlano, validadePlano, apiToken FROM usuario WHERE idUsuario = ? LIMIT 1");
    if ($st) {
        mvm_db_stmt_bind_param($st, "i", $idUsuario);
        mvm_db_stmt_execute($st);
        $res = mvm_db_stmt_get_result($st);
        if ($res && ($row = mysqli_fetch_assoc($res))) {
            $usuarioAtual = array_merge($usuarioAtual, $row);
        }
    }

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (!validarTokenCSRF()) {
            $erro = 'Token de segurança inválido. Recarregue a página e tente novamente.';
        } else {
            $novoNome   = trim($_POST['nomeUsuario'] ?? '');
            $novoEmail  = trim($_POST['emailUsuario'] ?? '');
            $senhaAtual = (string)($_POST['senhaAtual'] ?? '');
            $novaSenha  = (string)($_POST['novaSenha'] ?? '');
            $confSenha  = (string)($_POST['confirmarSenha'] ?? '');

            if ($novoNome === '' || mb_strlen($novoNome, 'UTF-8') < 3) {
                $erro = 'O nome de usuário deve ter pelo menos 3 caracteres.';
            } elseif (!filter_var($novoEmail, FILTER_VALIDATE_EMAIL)) {
                $erro = 'Informe um endereço de e-mail válido.';
            } else {
                // Verifica duplicidade de nome ou e-mail em outros usuários
                $stDup = mvm_db_prepare($conexao, "SELECT idUsuario FROM usuario WHERE (LOWER(nomeUsuario) = LOWER(?) OR LOWER(emailUsuario) = LOWER(?)) AND idUsuario != ? LIMIT 1");
                $duplicado = false;
                if ($stDup) {
                    mvm_db_stmt_bind_param($stDup, "ssi", $novoNome, $novoEmail, $idUsuario);
                    mvm_db_stmt_execute($stDup);
                    $resDup = mvm_db_stmt_get_result($stDup);
                    if ($resDup && mysqli_fetch_assoc($resDup)) {
                        $duplicado = true;
                    }
                }

                if ($duplicado) {
                    $erro = 'Já existe outra conta cadastrada com este nome de usuário ou e-mail.';
                } else {
                    $alterarSenha = ($novaSenha !== '' || $confSenha !== '');
                    if ($alterarSenha) {
                        $hashBanco = (string)($usuarioAtual['senhaUsuario'] ?? '');
                        $senhaValida = ($senhaAtual !== '') && (
                            password_verify($senhaAtual, $hashBanco)
                            || hash_equals($hashBanco, $senhaAtual)
                            || hash_equals($hashBanco, hash('sha256', 'mvm_salt_' . $senhaAtual))
                        );
                        if (!$senhaValida) {
                            $erro = 'A senha atual informada está incorreta.';
                        } elseif (strlen($novaSenha) < 3) {
                            $erro = 'A nova senha deve ter pelo menos 3 caracteres.';
                        } elseif ($novaSenha !== $confSenha) {
                            $erro = 'A nova senha e a confirmação não coincidem.';
                        }
                    }

                    if ($erro === '') {
                        if ($alterarSenha) {
                            $novoHash = password_hash($novaSenha, PASSWORD_DEFAULT);
                            $stUp = mvm_db_prepare($conexao, "UPDATE usuario SET nomeUsuario = ?, emailUsuario = ?, senhaUsuario = ? WHERE idUsuario = ?");
                            if ($stUp) {
                                mvm_db_stmt_bind_param($stUp, "sssi", $novoNome, $novoEmail, $novoHash, $idUsuario);
                                mvm_db_stmt_execute($stUp);
                            }
                        } else {
                            $stUp = mvm_db_prepare($conexao, "UPDATE usuario SET nomeUsuario = ?, emailUsuario = ? WHERE idUsuario = ?");
                            if ($stUp) {
                                mvm_db_stmt_bind_param($stUp, "ssi", $novoNome, $novoEmail, $idUsuario);
                                mvm_db_stmt_execute($stUp);
                            }
                        }

                        $_SESSION['usuarioLogado'] = $novoNome;
                        $_SESSION['emailUsuario']  = $novoEmail;
                        $usuarioAtual['nomeUsuario']  = $novoNome;
                        $usuarioAtual['emailUsuario'] = $novoEmail;
                        $sucesso = $alterarSenha
                            ? 'Dados da conta e senha atualizados com sucesso!'
                            : 'Informações do usuário atualizadas com sucesso!';
                    }
                }
            }
        }
    }

    if ($conexao instanceof \mysqli) {
        mysqli_close($conexao);
    }
}

$tituloPagina = 'Meu Perfil - MVM Gestão de Estoque';
require_once __DIR__ . '/../../templates/header.php';
?>

<div class="container">
    <div class="page-header">
        <div>
            <h1>👤 Meu Perfil &amp; Dados da Conta</h1>
            <p>Atualize seu nome de usuário, e-mail principal de notificações e senha de acesso</p>
        </div>
        <div class="page-header-actions">
            <a href="<?= url('index.php') ?>" class="btn-secondary">← Voltar ao Dashboard</a>
            <a href="<?= url('modulos/planos/planos.php') ?>" class="btn-secondary">💎 Gerenciar Plano</a>
        </div>
    </div>

    <?php if ($erro !== ''): ?>
        <div class="alert-box error" style="margin-bottom: 20px;">
            <span>⚠️</span>
            <p><?= htmlspecialchars($erro) ?></p>
        </div>
    <?php endif; ?>

    <?php if ($sucesso !== ''): ?>
        <div class="alert-box success" style="margin-bottom: 20px;">
            <span>✅</span>
            <p><?= htmlspecialchars($sucesso) ?></p>
        </div>
    <?php endif; ?>

    <div style="display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 20px; align-items: start;">
        <div class="table-card" style="padding: 24px;">
            <form action="<?= url('modulos/auth/perfil.php') ?>" method="POST">
                <?= campoCSRF() ?>

                <h3 style="margin: 0 0 16px; font-size: 16px;">📝 Informações Principais</h3>
                <div class="form-group" style="margin-bottom: 16px;">
                    <label for="nomeUsuario">Nome de Usuário *</label>
                    <input type="text" id="nomeUsuario" name="nomeUsuario" required minlength="3" maxlength="50"
                           value="<?= htmlspecialchars($usuarioAtual['nomeUsuario']) ?>"
                           placeholder="Ex: admin">
                </div>

                <div class="form-group" style="margin-bottom: 22px;">
                    <label for="emailUsuario">E-mail Principal *</label>
                    <input type="email" id="emailUsuario" name="emailUsuario" required maxlength="255"
                           value="<?= htmlspecialchars($usuarioAtual['emailUsuario']) ?>"
                           placeholder="seuemail@empresa.com">
                    <small style="display:block; margin-top:6px; color:var(--text-muted); font-size:12px;">
                        Usado como padrão nos alertas de estoque crítico e recuperação de senha.
                    </small>
                </div>

                <hr style="border:none; border-top:1px solid var(--border); margin: 22px 0;">

                <h3 style="margin: 0 0 6px; font-size: 16px;">🔒 Alterar Senha (Opcional)</h3>
                <p style="margin: 0 0 16px; font-size: 12.5px; color: var(--text-muted);">
                    Deixe os campos abaixo em branco se quiser manter sua senha atual.
                </p>

                <div class="form-group" style="margin-bottom: 14px;">
                    <label for="senhaAtual">Senha Atual</label>
                    <input type="password" id="senhaAtual" name="senhaAtual" autocomplete="current-password" placeholder="Digite sua senha atual para confirmar">
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 22px;">
                    <div class="form-group">
                        <label for="novaSenha">Nova Senha</label>
                        <input type="password" id="novaSenha" name="novaSenha" autocomplete="new-password" placeholder="Mínimo 3 caracteres">
                    </div>
                    <div class="form-group">
                        <label for="confirmarSenha">Confirmar Nova Senha</label>
                        <input type="password" id="confirmarSenha" name="confirmarSenha" autocomplete="new-password" placeholder="Repita a nova senha">
                    </div>
                </div>

                <div style="display: flex; gap: 10px; justify-content: flex-end;">
                    <a href="<?= url('index.php') ?>" class="btn-secondary">Cancelar</a>
                    <button type="submit" class="btn-primary">💾 Salvar Alterações</button>
                </div>
            </form>
        </div>

        <div class="table-card" style="padding: 22px;">
            <h3 style="margin: 0 0 14px; font-size: 15px;">📊 Resumo da Conta</h3>
            <div style="display:flex; flex-direction:column; gap:12px; font-size:13px;">
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Plano Ativo</span>
                    <strong style="color:var(--primary); font-size:15px;"><?= htmlspecialchars(strtoupper($usuarioAtual['planoAssinatura'] ?: 'ESSENCIAL')) ?></strong>
                    <span style="color:var(--text-muted); font-size:12px;"> (<?= htmlspecialchars($usuarioAtual['cicloPlano'] ?: 'MENSAL') ?>)</span>
                </div>
                <?php if (!empty($usuarioAtual['validadePlano'])): ?>
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Validade do Plano</span>
                    <strong><?= htmlspecialchars($usuarioAtual['validadePlano']) ?></strong>
                </div>
                <?php endif; ?>
                <?php if (!empty($usuarioAtual['apiToken'])): ?>
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Token API REST</span>
                    <code style="display:block; padding:8px; margin-top:4px; background:var(--bg-subtle); border:1px solid var(--border); border-radius:6px; font-size:11.5px; word-break:break-all;"><?= htmlspecialchars($usuarioAtual['apiToken']) ?></code>
                </div>
                <?php endif; ?>
            </div>
        </div>
    </div>
</div>

<?php require_once __DIR__ . '/../../templates/footer.php'; ?>
