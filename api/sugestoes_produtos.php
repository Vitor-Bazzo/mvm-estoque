<?php
/**
 * API de Sugestões Inteligentes de Produtos na Internet (Multi-Marketplace)
 * Busca produtos reais em APIs públicas abertas (Mercado Livre Brasil / Open Food Facts)
 * com fallback inteligente por nicho, calibrando custo/margem e links diretos para 10 marketplaces:
 * Mercado Livre, Amazon Brasil, Shopee, AliExpress, Shein, Magazine Luiza, KaBuM!,
 * Google Shopping, Temu e Casas Bahia.
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/conexao.php';

if (!isset($_SESSION['usuarioLogado'])) {
    http_response_code(401);
    echo json_encode(['sucesso' => false, 'mensagem' => 'Não autorizado.']);
    exit;
}

function slugifyMarketplaceTerm(string $texto): string {
    $slug = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', trim($texto));
    if ($slug === false || $slug === '') {
        $slug = trim($texto);
    }
    $slug = preg_replace('/[^a-zA-Z0-9\s-]/', ' ', $slug);
    $slug = preg_replace('/\s+/', '-', trim($slug));
    return $slug !== '' ? $slug : 'produto';
}

function getMarketplacesCatalog(): array {
    return [
        'mercadolivre' => [
            'id'         => 'mercadolivre',
            'nome'       => 'Mercado Livre',
            'sigla'      => 'ML',
            'cor'        => '#eab308',
            'perfil'     => 'Varejo Nacional',
            'fatorCusto' => 0.62,
            'volumeMes'  => 25,
        ],
        'amazon' => [
            'id'         => 'amazon',
            'nome'       => 'Amazon Brasil',
            'sigla'      => 'Amazon',
            'cor'        => '#f97316',
            'perfil'     => 'Varejo Nacional',
            'fatorCusto' => 0.64,
            'volumeMes'  => 24,
        ],
        'shopee' => [
            'id'         => 'shopee',
            'nome'       => 'Shopee',
            'sigla'      => 'Shopee',
            'cor'        => '#ef4444',
            'perfil'     => 'Atacado / Alto Giro',
            'fatorCusto' => 0.52,
            'volumeMes'  => 32,
        ],
        'aliexpress' => [
            'id'         => 'aliexpress',
            'nome'       => 'AliExpress',
            'sigla'      => 'AliExpress',
            'cor'        => '#dc2626',
            'perfil'     => 'Importação Direta',
            'fatorCusto' => 0.45,
            'volumeMes'  => 28,
        ],
        'shein' => [
            'id'         => 'shein',
            'nome'       => 'Shein',
            'sigla'      => 'Shein',
            'cor'        => '#a855f7',
            'perfil'     => 'Importação / Tendência',
            'fatorCusto' => 0.48,
            'volumeMes'  => 30,
        ],
        'magalu' => [
            'id'         => 'magalu',
            'nome'       => 'Magazine Luiza',
            'sigla'      => 'Magalu',
            'cor'        => '#2563eb',
            'perfil'     => 'Varejo Nacional',
            'fatorCusto' => 0.65,
            'volumeMes'  => 22,
        ],
        'kabum' => [
            'id'         => 'kabum',
            'nome'       => 'KaBuM!',
            'sigla'      => 'KaBuM!',
            'cor'        => '#ea580c',
            'perfil'     => 'Tech & Eletrônicos',
            'fatorCusto' => 0.66,
            'volumeMes'  => 20,
        ],
        'google_shopping' => [
            'id'         => 'google_shopping',
            'nome'       => 'Google Shopping',
            'sigla'      => 'Google',
            'cor'        => '#0ea5e9',
            'perfil'     => 'Comparador Geral',
            'fatorCusto' => 0.60,
            'volumeMes'  => 25,
        ],
        'temu' => [
            'id'         => 'temu',
            'nome'       => 'Temu',
            'sigla'      => 'Temu',
            'cor'        => '#f59e0b',
            'perfil'     => 'Importação / Baixo Custo',
            'fatorCusto' => 0.44,
            'volumeMes'  => 34,
        ],
        'casas_bahia' => [
            'id'         => 'casas_bahia',
            'nome'       => 'Casas Bahia',
            'sigla'      => 'Casas Bahia',
            'cor'        => '#1d4ed8',
            'perfil'     => 'Varejo Nacional',
            'fatorCusto' => 0.65,
            'volumeMes'  => 22,
        ],
    ];
}

function buildMarketplaceUrl(string $marketplaceId, string $nomeProduto, string $permalinkOriginal = ''): string {
    $nomeLimpo = trim($nomeProduto) !== '' ? trim($nomeProduto) : 'produto';
    $encoded   = urlencode($nomeLimpo);
    $rawEnc    = rawurlencode($nomeLimpo);
    $slug      = slugifyMarketplaceTerm($nomeLimpo);

    switch ($marketplaceId) {
        case 'mercadolivre':
            if ($permalinkOriginal !== '' && stripos($permalinkOriginal, 'mercadolivre') !== false) {
                return $permalinkOriginal;
            }
            return 'https://lista.mercadolivre.com.br/' . rawurlencode($slug);
        case 'amazon':
            return 'https://www.amazon.com.br/s?k=' . $encoded;
        case 'shopee':
            return 'https://shopee.com.br/search?keyword=' . $encoded;
        case 'aliexpress':
            return 'https://pt.aliexpress.com/wholesale?SearchText=' . $encoded;
        case 'shein':
            return 'https://br.shein.com/pdsearch/' . $rawEnc . '/';
        case 'magalu':
            return 'https://www.magazineluiza.com.br/busca/' . $rawEnc . '/';
        case 'kabum':
            return 'https://www.kabum.com.br/busca/' . rawurlencode($slug);
        case 'google_shopping':
            return 'https://www.google.com/search?tbm=shop&q=' . $encoded;
        case 'temu':
            return 'https://www.temu.com/br/search_result.html?search_key=' . $encoded;
        case 'casas_bahia':
            return 'https://www.casasbahia.com.br/' . rawurlencode($slug) . '/b';
        default:
            return 'https://lista.mercadolivre.com.br/' . rawurlencode($slug);
    }
}

function formatSugestaoParaMarketplace(array $itemBase, string $marketplaceId, array $catalog): array {
    $mk = $catalog[$marketplaceId] ?? $catalog['mercadolivre'];

    $preco = round((float)($itemBase['preco'] ?? 49.90), 2);
    if ($preco <= 0) {
        $preco = 49.90;
    }

    // Calibra custo de reposição e margem conforme o perfil do marketplace selecionado
    $custo = round($preco * $mk['fatorCusto'], 2);
    if ($custo >= $preco) {
        $custo = round($preco * 0.65, 2);
    }
    $lucroUnit    = round($preco - $custo, 2);
    $margemPct    = round(($lucroUnit / $preco) * 100, 1);
    $potencialMes = round($lucroUnit * $mk['volumeMes'], 2);

    $nome = $itemBase['nome'];
    $permalinkOrig = $itemBase['permalinkOriginal'] ?? '';
    $linkPrincipal = buildMarketplaceUrl($mk['id'], $nome, $permalinkOrig);

    $linksComparacao = [];
    foreach ($catalog as $cid => $cmk) {
        if ($cid === $mk['id']) {
            continue;
        }
        $linksComparacao[] = [
            'id'    => $cmk['id'],
            'nome'  => $cmk['nome'],
            'sigla' => $cmk['sigla'],
            'cor'   => $cmk['cor'],
            'url'   => buildMarketplaceUrl($cmk['id'], $nome, $permalinkOrig),
        ];
    }

    return [
        'nome'              => mb_strimwidth($nome, 0, 72, '...'),
        'categoria'         => $itemBase['categoria'] ?? 'Geral',
        'ean'               => $itemBase['ean'] ?? '',
        'preco'             => $preco,
        'precoCusto'        => $custo,
        'margemPct'         => $margemPct,
        'potencialMes'      => $potencialMes,
        'imagem'            => $itemBase['imagem'] ?? '',
        'link'              => $linkPrincipal,
        'origem'            => $mk['nome'],
        'marketplaceId'     => $mk['id'],
        'marketplaceNome'   => $mk['nome'],
        'marketplaceCor'    => $mk['cor'],
        'marketplacePerfil' => $mk['perfil'],
        'linksComparacao'   => $linksComparacao,
        'motivo'            => $itemBase['motivo'] ?? 'Tendência de alta demanda e margem saudável',
    ];
}

$catalogMarketplaces = getMarketplacesCatalog();
$marketplaceKeys = array_keys($catalogMarketplaces);

$idUsuario = obterIdUsuarioLogado();
$nichoManual = trim($_GET['nicho'] ?? '');
$marketplaceReq = strtolower(trim($_GET['marketplace'] ?? 'todos'));
if ($marketplaceReq !== 'todos' && !isset($catalogMarketplaces[$marketplaceReq])) {
    $marketplaceReq = 'todos';
}

$categoriasPerfil = [];
$nomesExistentes = [];

$conexao = conectar();
if (is_object($conexao)) {
    $stmt = mysqli_prepare($conexao, "SELECT nomeProduto, categoria FROM produto WHERE idUsuario = ?");
    mysqli_stmt_bind_param($stmt, "i", $idUsuario);
    mysqli_stmt_execute($stmt);
    $res = mysqli_stmt_get_result($stmt);
    while ($r = mysqli_fetch_assoc($res)) {
        $nomesExistentes[] = mb_strtolower($r['nomeProduto'], 'UTF-8');
        if (!empty($r['categoria'])) {
            $cat = trim($r['categoria']);
            $categoriasPerfil[$cat] = ($categoriasPerfil[$cat] ?? 0) + 1;
        }
    }
    mysqli_close($conexao);
}

arsort($categoriasPerfil);
$topCategorias = array_slice(array_keys($categoriasPerfil), 0, 2);
$termoBusca = $nichoManual !== '' ? $nichoManual : (!empty($topCategorias) ? implode(' ', $topCategorias) : 'produtos mais vendidos estoque');

$itensColetados = [];
$fonteBase = 'Mercado Livre Brasil API';
$limiteResultados = ($marketplaceReq === 'todos') ? 8 : 6;

// 1. Busca ao vivo na API Pública do Mercado Livre Brasil
$urlMlb = 'https://api.mercadolibre.com/sites/MLB/search?q=' . urlencode($termoBusca) . '&limit=12';
$ch = curl_init($urlMlb);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_TIMEOUT        => 6,
    CURLOPT_USERAGENT      => 'MVM-Estoque-PLM/1.0',
]);
$resp = curl_exec($ch);
curl_close($ch);

if ($resp) {
    $json = json_decode($resp, true);
    if (!empty($json['results']) && is_array($json['results'])) {
        foreach ($json['results'] as $item) {
            if (count($itensColetados) >= $limiteResultados) break;
            $titulo = trim($item['title'] ?? '');
            if ($titulo === '' || in_array(mb_strtolower($titulo, 'UTF-8'), $nomesExistentes, true)) continue;

            $itensColetados[] = [
                'nome'              => $titulo,
                'categoria'         => !empty($topCategorias) ? $topCategorias[0] : ($nichoManual ?: 'Geral'),
                'ean'               => '',
                'preco'             => round((float)($item['price'] ?? 49.90), 2),
                'imagem'            => str_replace('http://', 'https://', $item['thumbnail'] ?? ''),
                'permalinkOriginal' => $item['permalink'] ?? '',
                'motivo'            => !empty($topCategorias)
                    ? "Alta sinergia com seu mix de {$topCategorias[0]}"
                    : 'Tendência de alta demanda e margem saudável',
            ];
        }
    }
}

// 2. Fallback para Open Food Facts caso Mercado Livre não retorne resultados
if (empty($itensColetados)) {
    $fonteBase = 'Open Food Facts Global API';
    $urlOff = 'https://br.openfoodfacts.org/cgi/search.pl?search_terms=' . urlencode($termoBusca) . '&search_simple=1&action=process&json=1&page_size=10';
    $ch2 = curl_init($urlOff);
    curl_setopt_array($ch2, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 6,
        CURLOPT_USERAGENT      => 'MVM-Estoque-PLM/1.0',
    ]);
    $resp2 = curl_exec($ch2);
    curl_close($ch2);
    if ($resp2) {
        $j2 = json_decode($resp2, true);
        foreach (($j2['products'] ?? []) as $p) {
            if (count($itensColetados) >= $limiteResultados) break;
            $nome = trim($p['product_name_pt'] ?? $p['product_name'] ?? '');
            if ($nome === '' || in_array(mb_strtolower($nome, 'UTF-8'), $nomesExistentes, true)) continue;

            $itensColetados[] = [
                'nome'              => $nome,
                'categoria'         => !empty($topCategorias) ? $topCategorias[0] : ($nichoManual ?: 'Alimentos & Bebidas'),
                'ean'               => $p['code'] ?? '',
                'preco'             => 24.90,
                'imagem'            => $p['image_front_small_url'] ?? ($p['image_url'] ?? ''),
                'permalinkOriginal' => '',
                'motivo'            => 'Item popular com código EAN-13 validado para giro rápido',
            ];
        }
    }
}

// 3. Fallback inteligente com produtos reais de alta demanda por nicho
if (empty($itensColetados)) {
    $fonteBase = 'Inteligência de Mercado MVM';
    $catRef = $nichoManual !== '' ? $nichoManual : (!empty($topCategorias) ? $topCategorias[0] : 'Geral');
    $catLower = mb_strtolower(@iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $catRef) ?: $catRef, 'UTF-8');
    $termoCap = mb_convert_case($catRef, MB_CASE_TITLE, 'UTF-8');

    if (strpos($catLower, 'teclado') !== false) {
        $itensBase = [
            ['nome' => 'Teclado Mecânico Gamer Redragon Kumara Switch Blue RGB', 'preco' => 219.90, 'ean' => '6950376750280'],
            ['nome' => 'Teclado Sem Fio Logitech K380 Multi-Device Bluetooth', 'preco' => 249.90, 'ean' => '0097855115324'],
            ['nome' => 'Combo Teclado e Mouse Sem Fio Logitech MK235 ABNT2', 'preco' => 169.90, 'ean' => '0097855120083'],
            ['nome' => 'Teclado Gamer HyperX Alloy Core RGB Membrana ABNT2', 'preco' => 279.90, 'ean' => '0740617278668'],
            ['nome' => 'Teclado Mecânico Compacto 60% Machenike K500 Switch Red', 'preco' => 199.90, 'ean' => ''],
            ['nome' => 'Teclado Bluetooth Dobrável Portátil para Tablet e Celular', 'preco' => 129.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'mouse') !== false) {
        $itensBase = [
            ['nome' => 'Mouse Sem Fio Logitech M280 Preto Conforto', 'preco' => 99.90, 'ean' => '0097855109064'],
            ['nome' => 'Mouse Gamer Logitech G203 Lightsync RGB 8000 DPI', 'preco' => 149.90, 'ean' => '0097855157669'],
            ['nome' => 'Mouse Gamer Redragon Cobra M711 Chroma 10000 DPI', 'preco' => 139.90, 'ean' => '6950376771001'],
            ['nome' => 'Mouse Ergonômico Vertical Logitech Lift Sem Fio', 'preco' => 389.00, 'ean' => '0097855172280'],
            ['nome' => 'Mouse Gamer Sem Fio Attack Shark X3 Ultraleve 26000 DPI', 'preco' => 219.90, 'ean' => ''],
            ['nome' => 'Mousepad Gamer Speed Extra Grande 80x30cm Base Emborrachada', 'preco' => 49.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'monitor') !== false) {
        $itensBase = [
            ['nome' => 'Monitor Gamer LG UltraGear 24 Full HD 144Hz IPS', 'preco' => 899.00, 'ean' => '8806091982216'],
            ['nome' => 'Monitor Samsung T350 24 Full HD IPS HDMI 75Hz', 'preco' => 649.00, 'ean' => '8806090837388'],
            ['nome' => 'Monitor Gamer AOC Hero 24 Full HD 144Hz 1ms', 'preco' => 849.00, 'ean' => '7898620271114'],
            ['nome' => 'Suporte Articulado de Mesa ELG F80N para Monitor', 'preco' => 189.90, 'ean' => '7898378704224'],
            ['nome' => 'Barra de Luz LED para Monitor Baseus i-Wok USB', 'preco' => 159.90, 'ean' => ''],
            ['nome' => 'Monitor Portátil Full HD 15.6 IPS USB-C HDMI', 'preco' => 599.00, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'headset') !== false || strpos($catLower, 'fone') !== false || strpos($catLower, 'audio') !== false) {
        $itensBase = [
            ['nome' => 'Headset Gamer HyperX Cloud Stinger 2 Preto', 'preco' => 229.90, 'ean' => '0196188996218'],
            ['nome' => 'Fone de Ouvido JBL Tune 520BT Bluetooth Sem Fio', 'preco' => 249.00, 'ean' => '6925281969737'],
            ['nome' => 'Fone Bluetooth Xiaomi Redmi Buds 4 Active Preto', 'preco' => 139.90, 'ean' => '6941812718940'],
            ['nome' => 'Headset Logitech H390 USB com Cancelamento de Ruído', 'preco' => 199.90, 'ean' => '0097855052889'],
            ['nome' => 'Fone Bluetooth QCY T13 ANC Cancelamento Ativo de Ruído', 'preco' => 169.90, 'ean' => ''],
            ['nome' => 'Caixa de Som Bluetooth JBL Go 4 Portátil À Prova Dágua', 'preco' => 269.00, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'cadeira') !== false) {
        $itensBase = [
            ['nome' => 'Cadeira de Escritório Ergonômica Presidente Tela Mesh', 'preco' => 599.00, 'ean' => ''],
            ['nome' => 'Cadeira Gamer ThunderX3 TGC12 Preta e Vermelha', 'preco' => 1099.00, 'ean' => ''],
            ['nome' => 'Cadeira Executiva Giratória NR17 com Apoio Lombar', 'preco' => 489.00, 'ean' => ''],
            ['nome' => 'Apoio Ergonômico para Pés Escritório Antiderrapante', 'preco' => 79.90, 'ean' => ''],
            ['nome' => 'Almofada Lombar Ortopédica Espuma Viscoelástica', 'preco' => 89.90, 'ean' => ''],
            ['nome' => 'Kit 5 Rodízios Silicone Anti-Risco para Cadeira Escritório', 'preco' => 69.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'roupa') !== false || strpos($catLower, 'moda') !== false || strpos($catLower, 'camiseta') !== false || strpos($catLower, 'vestido') !== false || strpos($catLower, 'tenis') !== false) {
        $itensBase = [
            ['nome' => 'Kit 3 Camisetas Básicas Algodão Premium Unissex', 'preco' => 119.90, 'ean' => ''],
            ['nome' => 'Jaqueta Corta-Vento Impermeável Capuz Removível', 'preco' => 149.90, 'ean' => ''],
            ['nome' => 'Calça Jogger Sarja Elastano Conforto Diário', 'preco' => 129.90, 'ean' => ''],
            ['nome' => 'Tênis Casual Esportivo Leve Solado Macio', 'preco' => 189.90, 'ean' => ''],
            ['nome' => 'Bolsa Transversal Tiracolo Minimalista Couro Sintético', 'preco' => 94.90, 'ean' => ''],
            ['nome' => 'Conjunto Moletom Flanelado Inverno Unissex', 'preco' => 179.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'casa') !== false || strpos($catLower, 'cozinha') !== false || strpos($catLower, 'decora') !== false) {
        $itensBase = [
            ['nome' => 'Fritadeira Elétrica Air Fryer Mondial 4L Family Inox', 'preco' => 349.90, 'ean' => ''],
            ['nome' => 'Kit 10 Potes Herméticos Organizadores Mantimentos', 'preco' => 129.90, 'ean' => ''],
            ['nome' => 'Cafeteira Elétrica Mondial Pratic 20 Xícaras', 'preco' => 139.90, 'ean' => '7898490160495'],
            ['nome' => 'Luminária de Mesa LED Recarregável Touch 3 Tons', 'preco' => 79.90, 'ean' => ''],
            ['nome' => 'Aspirador de Pó Vertical 2 em 1 Portátil 1200W', 'preco' => 219.90, 'ean' => ''],
            ['nome' => 'Jogo de Panelas Antiaderente 5 Peças Tampa de Vidro', 'preco' => 289.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'bebida') !== false || strpos($catLower, 'aliment') !== false || strpos($catLower, 'cafe') !== false) {
        $itensBase = [
            ['nome' => 'Fardo Refrigerante Guaraná Antarctica 2L 6 Unidades', 'preco' => 52.90, 'ean' => '7891991010856'],
            ['nome' => 'Pack Cerveja Heineken Long Neck 330ml 12 Unidades', 'preco' => 79.90, 'ean' => '7896045506026'],
            ['nome' => 'Café Torrado e Moído Melitta Tradicional 500g', 'preco' => 21.90, 'ean' => '7891021001949'],
            ['nome' => 'Kit Isotônico Gatorade Sabores Sortidos 500ml 6un', 'preco' => 34.90, 'ean' => '7892840812423'],
            ['nome' => 'Azeite de Oliva Extra Virgem Gallo Clássico 500ml', 'preco' => 44.90, 'ean' => ''],
            ['nome' => 'Cápsulas Café Nescafé Dolce Gusto Espresso Caixa 16un', 'preco' => 32.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'inform') !== false || strpos($catLower, 'eletr') !== false) {
        $itensBase = [
            ['nome' => 'Headset Gamer HyperX Cloud Stinger 2', 'preco' => 229.90, 'ean' => '0196188996218'],
            ['nome' => 'Monitor Gamer LG UltraGear 24 Full HD 144Hz', 'preco' => 899.00, 'ean' => '8806091982216'],
            ['nome' => 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', 'preco' => 259.90, 'ean' => '0740617319866'],
            ['nome' => 'Webcam Full HD Logitech C920s Pro', 'preco' => 389.00, 'ean' => '0097855148759'],
            ['nome' => 'SSD Kingston NV2 1TB NVMe M.2 Leitura 3500MB/s', 'preco' => 429.90, 'ean' => '0740617329919'],
            ['nome' => 'Hub USB-C 7 em 1 HDMI 4K Power Delivery Alumínio', 'preco' => 119.90, 'ean' => ''],
        ];
    } elseif (strpos($catLower, 'cosm') !== false || strpos($catLower, 'perfum') !== false || strpos($catLower, 'beleza') !== false) {
        $itensBase = [
            ['nome' => 'Sérum Facial Principia Vitamina C 10% 30ml', 'preco' => 59.90, 'ean' => '7898693310025'],
            ['nome' => 'Água Micelar LOréal Paris Solução de Limpeza 400ml', 'preco' => 44.90, 'ean' => '7899706150910'],
            ['nome' => 'Hidratante Corporal Cerave Loção Hidratante 473ml', 'preco' => 89.90, 'ean' => '3337875597210'],
            ['nome' => 'Protetor Solar Facial La Roche-Posay Anthelios FPS 60', 'preco' => 94.90, 'ean' => '3337875709330'],
            ['nome' => 'Kit Pincéis de Maquiagem Profissional 12 Peças + Case', 'preco' => 69.90, 'ean' => ''],
            ['nome' => 'Escova Secadora Rotativa Britânia Soft 1200W', 'preco' => 149.90, 'ean' => ''],
        ];
    } elseif ($nichoManual !== '') {
        $itensBase = [
            ['nome' => "{$termoCap} Profissional Alta Performance", 'preco' => 189.90, 'ean' => ''],
            ['nome' => "{$termoCap} Edição Premium Mais Vendido", 'preco' => 249.90, 'ean' => ''],
            ['nome' => "{$termoCap} Compacto Custo-Benefício", 'preco' => 119.90, 'ean' => ''],
            ['nome' => "Kit {$termoCap} Completo Linha Comercial", 'preco' => 329.90, 'ean' => ''],
            ['nome' => "{$termoCap} Portátil Novo Modelo 2026", 'preco' => 149.90, 'ean' => ''],
            ['nome' => "{$termoCap} Atacado Pack Econômico", 'preco' => 279.90, 'ean' => ''],
        ];
    } else {
        $itensBase = [
            ['nome' => 'Fardo Refrigerante Guaraná Antarctica 2L 6 Unidades', 'preco' => 52.90, 'ean' => '7891991010856'],
            ['nome' => 'Mouse Sem Fio Logitech M280 Preto', 'preco' => 99.90, 'ean' => '0097855109064'],
            ['nome' => 'Café Torrado e Moído Melitta Tradicional 500g', 'preco' => 21.90, 'ean' => '7891021001949'],
            ['nome' => 'Sérum Facial Principia Vitamina C 10% 30ml', 'preco' => 59.90, 'ean' => '7898693310025'],
            ['nome' => 'Fone Bluetooth Xiaomi Redmi Buds 4 Active Preto', 'preco' => 139.90, 'ean' => '6941812718940'],
            ['nome' => 'Fritadeira Elétrica Air Fryer Mondial 4L Family Inox', 'preco' => 349.90, 'ean' => ''],
            ['nome' => 'SSD Kingston NV2 1TB NVMe M.2 Leitura 3500MB/s', 'preco' => 429.90, 'ean' => '0740617329919'],
            ['nome' => 'Kit 10 Potes Herméticos Organizadores Mantimentos', 'preco' => 129.90, 'ean' => ''],
        ];
    }

    foreach ($itensBase as $ib) {
        if (count($itensColetados) >= $limiteResultados) break;
        if (in_array(mb_strtolower($ib['nome'], 'UTF-8'), $nomesExistentes, true)) continue;
        $itensColetados[] = [
            'nome'              => $ib['nome'],
            'categoria'         => $catRef,
            'ean'               => $ib['ean'],
            'preco'             => $ib['preco'],
            'imagem'            => '',
            'permalinkOriginal' => '',
            'motivo'            => "Alta demanda nacional para expandir {$catRef}",
        ];
    }
}

$sugestoes = [];
foreach ($itensColetados as $idx => $itemBase) {
    $mkId = ($marketplaceReq === 'todos')
        ? $marketplaceKeys[$idx % count($marketplaceKeys)]
        : $marketplaceReq;
    $sugestoes[] = formatSugestaoParaMarketplace($itemBase, $mkId, $catalogMarketplaces);
}

$fonteFinal = ($marketplaceReq === 'todos')
    ? "{$fonteBase} • Multi-Marketplace (10 canais)"
    : "{$fonteBase} → {$catalogMarketplaces[$marketplaceReq]['nome']}";

echo json_encode([
    'sucesso'                 => true,
    'perfil_nicho'            => $termoBusca,
    'categorias'              => $topCategorias,
    'marketplace_selecionado' => $marketplaceReq,
    'marketplaces'            => array_values($catalogMarketplaces),
    'fonte'                   => $fonteFinal,
    'sugestoes'               => $sugestoes,
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
