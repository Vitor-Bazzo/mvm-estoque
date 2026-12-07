<?php
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . "/../../config/conexao.php";
require_once __DIR__ . "/../../config/email.php";

$titulopagina = "MVM - Recuperar Senha";
$mensagemErro = "";

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    if (!validarTokenCSRF()) {
        $mensagemErro = "Sessão expirada ou requisição inválida. Recarregue a página e tente novamente.";
    } elseif (isset($_POST['identificador'])) {
        $identificador = trim($_POST['identificador']);

        if (empty($identificador)) {
            $mensagemErro = "Por favor, informe seu e-mail cadastrado ou nome de usuário.";
        } else {
            $conexao = conectar();
            if (is_string($conexao)) {
                $mensagemErro = $conexao;
            } else {
                $sql = "SELECT idUsuario, nomeUsuario, emailUsuario FROM usuario WHERE LOWER(emailUsuario) = LOWER(?) OR LOWER(nomeUsuario) = LOWER(?) LIMIT 1";
                $stmt = mvm_db_prepare($conexao, $sql);
                mvm_db_stmt_bind_param($stmt, "ss", $identificador, $identificador);
                mvm_db_stmt_execute($stmt);
                $res = mvm_db_stmt_get_result($stmt);
                $usuarioRow = $res ? mysqli_fetch_assoc($res) : null;
                if ($stmt instanceof \mysqli_stmt) mysqli_stmt_close($stmt);

                if (!$usuarioRow) {
                    $mensagemErro = "Nenhuma conta foi encontrada com este e-mail ou nome de usuário.";
                    if ($conexao instanceof \mysqli) mysqli_close($conexao);
                } elseif (empty($usuarioRow['emailUsuario']) || !filter_var($usuarioRow['emailUsuario'], FILTER_VALIDATE_EMAIL)) {
                    $mensagemErro = "A conta encontrada não possui um e-mail válido cadastrado. Atualize o e-mail em Meu Perfil.";
                    if ($conexao instanceof \mysqli) mysqli_close($conexao);
                } else {
                    $codigo = sprintf('%06d', random_int(100000, 999999));
                    $tokenHash = hash('sha256', $codigo);
                    $expiraEm = date('Y-m-d H:i:s', time() + 1800);

                    $stmtUpd = mvm_db_prepare($conexao, "UPDATE usuario SET tokenRecuperacao = ?, expiraRecuperacao = ? WHERE idUsuario = ?");
                    mvm_db_stmt_bind_param($stmtUpd, "ssi", $tokenHash, $expiraEm, $usuarioRow['idUsuario']);
                    mvm_db_stmt_execute($stmtUpd);
                    if ($stmtUpd instanceof \mysqli_stmt) mysqli_stmt_close($stmtUpd);
                    if ($conexao instanceof \mysqli) mysqli_close($conexao);

                    $protocolo = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https' : 'http';
                    $hostAtual = $_SERVER['HTTP_HOST'] ?? 'localhost:8080';
                    $linkDireto = $protocolo . '://' . $hostAtual . url('modulos/auth/redefinir_senha.php') . '?identificador=' . urlencode($usuarioRow['emailUsuario']) . '&codigo=' . urlencode($codigo);

                    $envio = enviarEmailRecuperacaoSenha(
                        $usuarioRow['emailUsuario'],
                        $usuarioRow['nomeUsuario'],
                        $codigo,
                        $linkDireto
                    );

                    if ($envio === true) {
                        $_SESSION['flash_recuperacao'] = [
                            'tipo' => 'sucesso',
                            'texto' => "Enviamos um código de 6 dígitos para <strong>" . htmlspecialchars($usuarioRow['emailUsuario']) . "</strong>. Confira sua caixa de entrada (e spam) e digite o código abaixo (válido por 30 minutos)."
                        ];
                        header("Location: redefinir_senha.php?identificador=" . urlencode($usuarioRow['emailUsuario']));
                        exit;
                    } else {
                        $mensagemErro = "Não foi possível enviar o e-mail de recuperação para " . htmlspecialchars($usuarioRow['emailUsuario']) . ": " . (string)$envio;
                    }
                }
            }
        }
    }
}

require_once __DIR__ . "/../../templates/header.php";
?>

<div class="auth-wrapper">
    <div class="auth-card">
        <div class="auth-header">
            <a href="<?= url('docs/mascote.php') ?>" title="Conheça o Mascote Oficial MVM" style="display: inline-block; text-decoration: none;">
                <img src="<?= url('img/mascote_mvm.svg?v=5') ?>" alt="Mascote MVM Estoque" style="width: 84px; height: 84px; margin: 0 auto 12px; display: block; border-radius: 50%; box-shadow: 0 8px 24px rgba(0, 112, 74, 0.35); transition: transform 0.3s ease; object-fit: cover;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'">
            </a>
            <h1>Esqueci Minha Senha</h1>
            <p>Informe seu e-mail ou nome de usuário para receber o código de redefinição</p>
        </div>

        <?php if (!empty($mensagemErro)): ?>
            <div class="alert-box error" style="margin-bottom: 20px;">
                <span>⚠️</span>
                <p><?= htmlspecialchars($mensagemErro) ?></p>
            </div>
        <?php endif; ?>

        <form action="esqueci_senha.php" method="POST">
            <?= campoCSRF() ?>
            <div class="form-group">
                <label for="identificador">E-mail Cadastrado ou Usuário *</label>
                <input type="text" id="identificador" name="identificador" placeholder="Ex: seu.email@empresa.com ou admin" required autofocus>
            </div>

            <button type="submit" class="btn-primary" style="width: 100%; justify-content: center; padding: 12px; font-size: 14px; margin-top: 6px;">
                <span>📧</span> Enviar Código de Recuperação
            </button>
        </form>

        <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: var(--text-muted);">
            <a href="login.php" style="font-weight: 700;">← Voltar para o Login</a>
            <a href="redefinir_senha.php" style="font-weight: 600;">Já tenho um código</a>
        </div>
    </div>
</div>

<?php require_once __DIR__ . "/../../templates/footer.php"; ?>
