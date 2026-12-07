<?php
/**
 * Endpoint para salvar e consultar preferências de interface (Tema Escuro e Animações)
 * no banco de dados (tabela `usuario`), sessão PHP e cookies HTTP — eliminando uso de localStorage.
 */
require_once __DIR__ . '/../config/conexao.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $prefs = obterPreferenciasInterfaceUsuario();
    echo json_encode([
        'ok' => true,
        'tema' => $prefs['tema'],
        'animacoes' => $prefs['animacoes']
    ]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'erro' => 'Método não permitido.']);
    exit;
}

// Lê JSON ou form-urlencoded
$raw = file_get_contents('php://input');
$payload = [];
if (!empty($raw)) {
    $json = json_decode($raw, true);
    if (is_array($json)) {
        $payload = $json;
    }
}
if (empty($payload) && !empty($_POST)) {
    $payload = $_POST;
}

// Validação CSRF para usuários autenticados
if (!empty($_SESSION['usuarioLogado'])) {
    $tokenRecebido = $payload['csrf_token'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (empty($tokenRecebido) || empty($_SESSION['csrf_token']) || !hash_equals($_SESSION['csrf_token'], (string)$tokenRecebido)) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'erro' => 'Token CSRF inválido.']);
        exit;
    }
}

$atuais = obterPreferenciasInterfaceUsuario();
$tema = $atuais['tema'];
$animacoes = $atuais['animacoes'];

if (isset($payload['tema'])) {
    $t = strtolower(trim((string)$payload['tema']));
    if ($t === 'dark' || $t === 'light') {
        $tema = $t;
    }
}

if (array_key_exists('animacoes', $payload)) {
    $valAnim = $payload['animacoes'];
    if (is_bool($valAnim)) {
        $animacoes = $valAnim;
    } else {
        $animacoes = !in_array(strtolower((string)$valAnim), ['false', '0', 'off', 'no', 'disabled'], true);
    }
}

$_SESSION['temaPreferido'] = $tema;
$_SESSION['animacoesAtivas'] = $animacoes;
definirCookiesPreferenciasInterface($tema, $animacoes);

$persistidoBanco = false;
if (!empty($_SESSION['idUsuario'])) {
    try {
        $con = conectar();
        if (!is_string($con) && $con) {
            $idU = (int)$_SESSION['idUsuario'];
            $animInt = $animacoes ? 1 : 0;
            if ($st = mvm_db_prepare($con, "UPDATE usuario SET temaPreferido = ?, animacoesAtivas = ? WHERE idUsuario = ?")) {
                mvm_db_stmt_bind_param($st, "sii", $tema, $animInt, $idU);
                if (mvm_db_stmt_execute($st)) {
                    $persistidoBanco = true;
                }
                mvm_db_stmt_close($st);
            }
            mvm_db_close($con);
        }
    } catch (Throwable $e) {
        $persistidoBanco = false;
    }
}

echo json_encode([
    'ok' => true,
    'tema' => $tema,
    'animacoes' => $animacoes,
    'persistido_banco' => $persistidoBanco
]);
exit;
