<?php
/**
 * API de Sugestões Inteligentes de Produtos na Internet (Multi-Marketplace Compatível)
 * Busca produtos reais em APIs públicas abertas (Mercado Livre Brasil, Open Food Facts Brasil
 * e Open Beauty Facts Brasil) com filtro de relevância e matriz rigorosa de compatibilidade
 * entre segmento do produto e marketplace (evitando links sem resultados como alimentos na KaBuM!).
 */
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/../config/conexao.php';

if (!isset($_SESSION['usuarioLogado'])) {
    http_response_code(401);
    echo json_encode(['sucesso' => false, 'mensagem' => 'Não autorizado.']);
    exit;
}

function normalizarTextoBusca(string $texto): string {
    $ascii = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $texto);
    if ($ascii === false || $ascii === '') {
        $ascii = $texto;
    }
    $ascii = mb_strtolower($ascii, 'UTF-8');
    $ascii = preg_replace('/[^a-z0-9\s]/', ' ', $ascii);
    $ascii = preg_replace('/\s+/', ' ', trim($ascii));
    return $ascii;
}

function slugifyMarketplaceTerm(string $texto): string {
    $slug = normalizarTextoBusca($texto);
    $slug = preg_replace('/\s+/', '-', trim($slug));
    return $slug !== '' ? $slug : 'produto';
}

function sanitizarTermoBuscaLink(string $nomeProduto, string $termoFallback = ''): string {
    $limpo = trim($nomeProduto !== '' ? $nomeProduto : $termoFallback);
    $limpo = preg_replace('/\([^)]*\)/u', ' ', $limpo);
    $limpo = preg_replace('/\b(fardo|pack|econ[oô]mico|atacado|edi[cç][aã]o|premium|mais\s+vendido|alta\s+performance|linha\s+comercial|custo[\s-]?benef[ií]cio|novo\s+modelo\s*\d*|solu[cç][aã]o\s+de\s+limpeza|base\s+emborrachada|com\s+cancelamento\s+de\s+ru[ií]do|leitura\s+\d+\s*mb\/?s|switch\s+blue|switch\s+red|lightsync|chroma|\d+\s*unidades|\d+\s*un|\d+\s*pe[cç]as|\d+\s*resmas|\d+fls)\b/iu', ' ', $limpo);
    $limpo = preg_replace('/[\/|,;:+*•·]+/u', ' ', $limpo);
    $limpo = preg_replace('/\s+/u', ' ', trim($limpo));

    $palavras = array_values(array_filter(explode(' ', $limpo), fn($p) => $p !== ''));
    if (count($palavras) > 5) {
        $limpo = implode(' ', array_slice($palavras, 0, 5));
    }
    if (mb_strlen($limpo, 'UTF-8') < 3 && $termoFallback !== '') {
        $limpo = trim($termoFallback);
    }
    return $limpo !== '' ? $limpo : 'produto';
}

function getSegmentosMarketplaces(): array {
    return [
        'alimentos_bebidas' => ['mercadolivre', 'amazon', 'shopee', 'magalu', 'google_shopping'],
        'informatica_tech'  => ['kabum', 'mercadolivre', 'amazon', 'shopee', 'magalu', 'aliexpress', 'casas_bahia', 'google_shopping', 'temu'],
        'beleza_cosmeticos' => ['mercadolivre', 'amazon', 'shopee', 'magalu', 'shein', 'google_shopping', 'temu'],
        'moda_vestuario'    => ['shein', 'shopee', 'mercadolivre', 'amazon', 'magalu', 'temu', 'aliexpress', 'google_shopping'],
        'casa_cozinha'      => ['mercadolivre', 'amazon', 'magalu', 'casas_bahia', 'shopee', 'google_shopping', 'temu', 'aliexpress'],
        'moveis_escritorio' => ['mercadolivre', 'amazon', 'magalu', 'casas_bahia', 'kabum', 'shopee', 'google_shopping'],
        'geral'             => ['mercadolivre', 'amazon', 'shopee', 'magalu', 'google_shopping'],
    ];
}

function getSegmentosLabels(): array {
    return [
        'alimentos_bebidas' => 'Alimentos & Bebidas',
        'informatica_tech'  => 'Informática & Tecnologia',
        'beleza_cosmeticos' => 'Beleza & Cosméticos',
        'moda_vestuario'    => 'Moda & Vestuário',
        'casa_cozinha'      => 'Casa & Eletrodomésticos',
        'moveis_escritorio' => 'Móveis & Escritório',
        'geral'             => 'Varejo Geral',
    ];
}

function detectarSegmentoProduto(string $texto): string {
    $t = normalizarTextoBusca($texto);
    if ($t === '') return 'geral';

    if (preg_match('/\b(leite|condensado|creme de leite|cafe|refrigerante|guarana|coca|suco|agua|cerveja|heineken|vinho|energetico|red bull|chocolate|achocolatado|biscoito|bolacha|arroz|feijao|azeite|queijo|manteiga|iogurte|bebida|bebidas|alimento|alimentos|alimenticios|mercearia|comida|doce|acucar|farinha|molho|macarrao|isotonico|gatorade|cha|pao|oleo|sal|tempero|pipoca|lanche|whey|proteina|suplemento|nescau|toddy|piracanjuba|moca|italac|nestle|melitta|pilao)\b/', $t)) {
        return 'alimentos_bebidas';
    }
    if (preg_match('/\b(teclado|mouse|mousepad|monitor|headset|fone|earbud|caixa de som|audio|ssd|hd externo|memoria ram|ddr4|ddr5|placa de video|processador|gabinete|webcam|notebook|laptop|computador|pc|gamer|informatica|eletronico|eletronicos|celular|smartphone|iphone|galaxy|tablet|carregador|power bank|cabo usb|hub usb|roteador|impressora|toner|pendrive|pen drive|microfone|smartwatch|smart tv|televisor|kingston|logitech|redragon|hyperx|samsung|anker|sandisk)\b/', $t)) {
        return 'informatica_tech';
    }
    if (preg_match('/\b(protetor solar|filtro solar|serum|hidratante|agua micelar|shampoo|condicionador|sabonete|perfume|desodorante|maquiagem|batom|base facial|pincel|pinceis|escova secadora|chapinha|secador|cosmetico|cosmeticos|beleza|skincare|pele|cabelo|esmalte|locao|principia|cerave|loreal|roche|nivea|dove|natura|boticario)\b/', $t)) {
        return 'beleza_cosmeticos';
    }
    if (preg_match('/\b(camiseta|camisa|calca|jogger|bermuda|short|vestido|saia|jaqueta|casaco|moletom|tenis|sapato|sandalia|bota|chinelo|bolsa|mochila|bone|oculos|relogio|meia|cueca|lingerie|roupa|roupas|moda|vestuario|calcado|calcados)\b/', $t)) {
        return 'moda_vestuario';
    }
    if (preg_match('/\b(cadeira|mesa|escrivaninha|estante|armario|sofa|colchao|apoio ergonomico|rodizio|suporte articulado|papel sulfite|caderno|caneta|papelaria|escritorio|etiquetadora|fragmentadora)\b/', $t)) {
        return 'moveis_escritorio';
    }
    if (preg_match('/\b(air fryer|fritadeira|cafeteira|liquidificador|batedeira|microondas|geladeira|fogao|aspirador|ferro de passar|ventilador|panela|panelas|frigideira|pote|potes|hermetico|garrafa termica|copo|prato|talher|toalha|lencol|travesseiro|luminaria|decoracao|cozinha|casa|eletrodomestico|ferramenta|furadeira|mondial)\b/', $t)) {
        return 'casa_cozinha';
    }
    return 'geral';
}

function getMarketplacesCatalog(): array {
    return [
        'mercadolivre' => [
            'id' => 'mercadolivre', 'nome' => 'Mercado Livre', 'sigla' => 'ML',
            'cor' => '#eab308', 'perfil' => 'Varejo Nacional', 'fatorCusto' => 0.62, 'volumeMes' => 25,
        ],
        'amazon' => [
            'id' => 'amazon', 'nome' => 'Amazon Brasil', 'sigla' => 'Amazon',
            'cor' => '#f97316', 'perfil' => 'Varejo Nacional', 'fatorCusto' => 0.64, 'volumeMes' => 24,
        ],
        'shopee' => [
            'id' => 'shopee', 'nome' => 'Shopee', 'sigla' => 'Shopee',
            'cor' => '#ef4444', 'perfil' => 'Atacado / Alto Giro', 'fatorCusto' => 0.52, 'volumeMes' => 32,
        ],
        'aliexpress' => [
            'id' => 'aliexpress', 'nome' => 'AliExpress', 'sigla' => 'AliExpress',
            'cor' => '#dc2626', 'perfil' => 'Importação Direta', 'fatorCusto' => 0.45, 'volumeMes' => 28,
        ],
        'shein' => [
            'id' => 'shein', 'nome' => 'Shein', 'sigla' => 'Shein',
            'cor' => '#a855f7', 'perfil' => 'Importação / Tendência', 'fatorCusto' => 0.48, 'volumeMes' => 30,
        ],
        'magalu' => [
            'id' => 'magalu', 'nome' => 'Magazine Luiza', 'sigla' => 'Magalu',
            'cor' => '#2563eb', 'perfil' => 'Varejo Nacional', 'fatorCusto' => 0.65, 'volumeMes' => 22,
        ],
        'kabum' => [
            'id' => 'kabum', 'nome' => 'KaBuM!', 'sigla' => 'KaBuM!',
            'cor' => '#ea580c', 'perfil' => 'Tech & Eletrônicos', 'fatorCusto' => 0.66, 'volumeMes' => 20,
        ],
        'google_shopping' => [
            'id' => 'google_shopping', 'nome' => 'Google Shopping', 'sigla' => 'Google',
            'cor' => '#0ea5e9', 'perfil' => 'Comparador Geral', 'fatorCusto' => 0.60, 'volumeMes' => 25,
        ],
        'temu' => [
            'id' => 'temu', 'nome' => 'Temu', 'sigla' => 'Temu',
            'cor' => '#f59e0b', 'perfil' => 'Importação / Baixo Custo', 'fatorCusto' => 0.44, 'volumeMes' => 34,
        ],
        'casas_bahia' => [
            'id' => 'casas_bahia', 'nome' => 'Casas Bahia', 'sigla' => 'Casas Bahia',
            'cor' => '#1d4ed8', 'perfil' => 'Varejo Nacional', 'fatorCusto' => 0.65, 'volumeMes' => 22,
        ],
    ];
}

function buildMarketplaceUrl(string $marketplaceId, string $termoBuscaLink, string $permalinkOriginal = ''): string {
    $termo   = sanitizarTermoBuscaLink($termoBuscaLink);
    $encoded = urlencode($termo);
    $rawEnc  = rawurlencode($termo);
    $slug    = slugifyMarketplaceTerm($termo);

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

function itemEhRelevanteParaBusca(string $nomeItem, string $termoBusca): bool {
    $stop = ['de','da','do','das','dos','com','sem','para','por','em','no','na','e','ou','um','uma','kit','mais','vendidos'];
    $palavras = array_filter(explode(' ', normalizarTextoBusca($termoBusca)), fn($w) => strlen($w) >= 3 && !in_array($w, $stop, true));
    if (empty($palavras)) return true;
    $normNome = normalizarTextoBusca($nomeItem);
    foreach ($palavras as $p) {
        if (strpos($normNome, $p) !== false) return true;
    }
    return false;
}

function estimarPrecoAlimento(string $nome): float {
    $t = normalizarTextoBusca($nome);
    if (strpos($t, 'azeite') !== false) return 44.90;
    if (strpos($t, 'cerveja') !== false || strpos($t, 'pack') !== false || strpos($t, 'fardo') !== false) return 59.90;
    if (strpos($t, 'cafe') !== false) return 21.90;
    if (strpos($t, 'leite condensado') !== false) return 7.90;
    if (strpos($t, 'creme de leite') !== false) return 4.90;
    if (strpos($t, 'chocolate') !== false || strpos($t, 'achocolatado') !== false) return 14.90;
    if (strpos($t, 'refrigerante') !== false || strpos($t, 'suco') !== false) return 9.90;
    if (strpos($t, 'whey') !== false || strpos($t, 'suplemento') !== false) return 119.90;
    return 16.90;
}

function fetchJsonCurl(string $url, array $headers = [], int $timeout = 4): ?array {
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT        => $timeout,
        CURLOPT_USERAGENT      => 'MVM-Estoque-PLM/2.0',
    ];
    if (!empty($headers)) {
        $opts[CURLOPT_HTTPHEADER] = $headers;
    }
    curl_setopt_array($ch, $opts);
    $resp = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if (!$resp || $code < 200 || $code >= 300) return null;
    $decoded = json_decode($resp, true);
    return is_array($decoded) ? $decoded : null;
}

function buscarOpenFactsPhp(string $baseUrl, string $termo, int $limite, string $segmentoEsperado, array $nomesExistentes, string $categoriaPadrao): array {
    $encontrados = [];
    $url = $baseUrl . '/cgi/search.pl?search_terms=' . urlencode($termo) . '&search_simple=1&action=process&json=1&page_size=14';
    $data = fetchJsonCurl($url, ['Accept: application/json'], 5);
    if (!$data || empty($data['products']) || !is_array($data['products'])) return $encontrados;

    $vistos = [];
    foreach ($data['products'] as $p) {
        if (count($encontrados) >= $limite) break;
        $nomeBase = trim((string)($p['product_name_pt'] ?? $p['product_name'] ?? ''));
        if ($nomeBase === '' || mb_strlen($nomeBase, 'UTF-8') < 4) continue;

        $brandsRaw = (string)($p['brands'] ?? '');
        $marca = trim(explode(',', $brandsRaw)[0] ?? '');
        $qtdEmb = trim((string)($p['quantity'] ?? ''));

        $nomeFinal = $nomeBase;
        if ($marca !== '' && strlen($marca) >= 2 && strpos(normalizarTextoBusca($nomeFinal), normalizarTextoBusca($marca)) === false) {
            $nomeFinal .= ' ' . $marca;
        }
        if ($qtdEmb !== '' && strlen($qtdEmb) <= 12 && strpos(normalizarTextoBusca($nomeFinal), normalizarTextoBusca($qtdEmb)) === false) {
            $nomeFinal .= ' ' . $qtdEmb;
        }

        $chaveNorm = normalizarTextoBusca($nomeFinal);
        if ($chaveNorm === '' || isset($vistos[$chaveNorm]) || in_array(mb_strtolower($nomeFinal, 'UTF-8'), $nomesExistentes, true)) continue;
        if (!itemEhRelevanteParaBusca($nomeFinal, $termo)) continue;

        $vistos[$chaveNorm] = true;
        $preco = ($segmentoEsperado === 'alimentos_bebidas')
            ? estimarPrecoAlimento($nomeFinal)
            : ($segmentoEsperado === 'beleza_cosmeticos' ? 54.90 : 89.90);

        $encontrados[] = [
            'nome'              => $nomeFinal,
            'termoLink'         => sanitizarTermoBuscaLink($nomeFinal, $termo),
            'categoria'         => $categoriaPadrao,
            'segmento'          => $segmentoEsperado,
            'ean'               => preg_replace('/\D/', '', (string)($p['code'] ?? '')),
            'preco'             => $preco,
            'imagem'            => (string)($p['image_front_small_url'] ?? ($p['image_url'] ?? '')),
            'permalinkOriginal' => '',
            'motivo'            => ($segmentoEsperado === 'alimentos_bebidas')
                ? 'Produto real validado (EAN-13) com alto giro no varejo'
                : 'Produto real validado com código EAN-13 no catálogo global',
        ];
    }
    return $encontrados;
}

function obterCatalogoCuradoPhp(string $termo, string $nichoManual): array {
    $catLower = normalizarTextoBusca($termo);
    $termoCap = mb_convert_case(trim($termo ?: 'Produto'), MB_CASE_TITLE, 'UTF-8');

    if (strpos($catLower, 'leite condensado') !== false || strpos($catLower, 'laticinio') !== false || strpos($catLower, 'creme de leite') !== false) {
        return [
            ['nome' => 'Leite Condensado Moça Nestlé Lata 395g', 'termoLink' => 'Leite Condensado Moca 395g', 'preco' => 8.90, 'ean' => '7891000100103', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Líder absoluto de giro em mercearia'],
            ['nome' => 'Leite Condensado Piracanjuba Integral TP 395g', 'termoLink' => 'Leite Condensado Piracanjuba 395g', 'preco' => 6.90, 'ean' => '7898215151784', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Excelente giro e margem competitiva'],
            ['nome' => 'Leite Condensado Italac Semidesnatado 395g', 'termoLink' => 'Leite Condensado Italac 395g', 'preco' => 6.49, 'ean' => '7898080640611', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Ótimo preço de entrada para alto volume'],
            ['nome' => 'Creme de Leite Nestlé Tradicional Caixinha 200g', 'termoLink' => 'Creme de Leite Nestle 200g', 'preco' => 4.50, 'ean' => '7891000053508', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Venda casada natural com leite condensado'],
            ['nome' => 'Leite Condensado Itambé Integral 395g', 'termoLink' => 'Leite Condensado Itambe 395g', 'preco' => 7.49, 'ean' => '7896051111016', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Marca tradicional com recompra frequente'],
        ];
    }
    if (strpos($catLower, 'teclado') !== false) {
        return [
            ['nome' => 'Teclado Mecânico Gamer Redragon Kumara Switch Blue RGB', 'termoLink' => 'Teclado Mecanico Redragon Kumara', 'preco' => 219.90, 'ean' => '6950376750280', 'segmento' => 'informatica_tech', 'motivo' => 'Alta procura em periféricos gamer'],
            ['nome' => 'Teclado Sem Fio Logitech K380 Multi-Device Bluetooth', 'termoLink' => 'Teclado Logitech K380', 'preco' => 249.90, 'ean' => '0097855115324', 'segmento' => 'informatica_tech', 'motivo' => 'Best-seller corporativo e home office'],
            ['nome' => 'Combo Teclado e Mouse Sem Fio Logitech MK235 ABNT2', 'termoLink' => 'Combo Teclado Mouse Logitech MK235', 'preco' => 169.90, 'ean' => '0097855120083', 'segmento' => 'informatica_tech', 'motivo' => 'Giro rápido e ótima margem'],
            ['nome' => 'Teclado Gamer HyperX Alloy Core RGB Membrana ABNT2', 'termoLink' => 'Teclado HyperX Alloy Core RGB', 'preco' => 279.90, 'ean' => '0740617278668', 'segmento' => 'informatica_tech', 'motivo' => 'Excelente ticket médio na categoria'],
            ['nome' => 'Teclado Mecânico Machenike K500 60% Switch Red', 'termoLink' => 'Teclado Mecanico Machenike K500', 'preco' => 199.90, 'ean' => '', 'segmento' => 'informatica_tech', 'motivo' => 'Forte demanda em importados e gamers'],
        ];
    }
    if (strpos($catLower, 'mouse') !== false) {
        return [
            ['nome' => 'Mouse Sem Fio Logitech M280 Preto', 'termoLink' => 'Mouse Sem Fio Logitech M280', 'preco' => 99.90, 'ean' => '0097855109064', 'segmento' => 'informatica_tech', 'motivo' => 'Best-seller nacional em periféricos'],
            ['nome' => 'Mouse Gamer Logitech G203 Lightsync RGB', 'termoLink' => 'Mouse Gamer Logitech G203', 'preco' => 149.90, 'ean' => '0097855157669', 'segmento' => 'informatica_tech', 'motivo' => 'Alta demanda e giro contínuo'],
            ['nome' => 'Mouse Gamer Redragon Cobra M711 Chroma', 'termoLink' => 'Mouse Gamer Redragon Cobra M711', 'preco' => 139.90, 'ean' => '6950376771001', 'segmento' => 'informatica_tech', 'motivo' => 'Excelente margem em periféricos gamer'],
            ['nome' => 'Mouse Ergonômico Vertical Logitech Lift Sem Fio', 'termoLink' => 'Mouse Vertical Logitech Lift', 'preco' => 389.00, 'ean' => '0097855172280', 'segmento' => 'informatica_tech', 'motivo' => 'Alto ticket médio para home office'],
            ['nome' => 'Mousepad Gamer Speed Extra Grande 80x30cm', 'termoLink' => 'Mousepad Gamer 80x30', 'preco' => 49.90, 'ean' => '', 'segmento' => 'informatica_tech', 'motivo' => 'Venda casada de alto giro'],
        ];
    }
    if (strpos($catLower, 'monitor') !== false) {
        return [
            ['nome' => 'Monitor Gamer LG UltraGear 24 Full HD 144Hz IPS', 'termoLink' => 'Monitor LG UltraGear 24 144Hz', 'preco' => 899.00, 'ean' => '8806091982216', 'segmento' => 'informatica_tech', 'motivo' => 'Líder de faturamento em monitores'],
            ['nome' => 'Monitor Samsung T350 24 Full HD IPS 75Hz', 'termoLink' => 'Monitor Samsung T350 24', 'preco' => 649.00, 'ean' => '8806090837388', 'segmento' => 'informatica_tech', 'motivo' => 'Alta procura corporativa'],
            ['nome' => 'Monitor Gamer AOC Hero 24 Full HD 144Hz 1ms', 'termoLink' => 'Monitor AOC Hero 24 144Hz', 'preco' => 849.00, 'ean' => '7898620271114', 'segmento' => 'informatica_tech', 'motivo' => 'Excelente saída no varejo tech'],
            ['nome' => 'Suporte Articulado de Mesa ELG F80N para Monitor', 'termoLink' => 'Suporte Monitor ELG F80N', 'preco' => 189.90, 'ean' => '7898378704224', 'segmento' => 'moveis_escritorio', 'motivo' => 'Complemento de alta margem'],
        ];
    }
    if (strpos($catLower, 'headset') !== false || strpos($catLower, 'fone') !== false || strpos($catLower, 'audio') !== false) {
        return [
            ['nome' => 'Headset Gamer HyperX Cloud Stinger 2 Preto', 'termoLink' => 'Headset HyperX Cloud Stinger 2', 'preco' => 229.90, 'ean' => '0196188996218', 'segmento' => 'informatica_tech', 'motivo' => 'Best-seller em áudio gamer'],
            ['nome' => 'Fone de Ouvido JBL Tune 520BT Bluetooth', 'termoLink' => 'Fone JBL Tune 520BT', 'preco' => 249.00, 'ean' => '6925281969737', 'segmento' => 'informatica_tech', 'motivo' => 'Alta recompra e giro no varejo'],
            ['nome' => 'Fone Bluetooth Xiaomi Redmi Buds 4 Active', 'termoLink' => 'Fone Redmi Buds 4 Active', 'preco' => 139.90, 'ean' => '6941812718940', 'segmento' => 'informatica_tech', 'motivo' => 'Ótimo custo-benefício'],
            ['nome' => 'Headset Logitech H390 USB', 'termoLink' => 'Headset Logitech H390 USB', 'preco' => 199.90, 'ean' => '0097855052889', 'segmento' => 'informatica_tech', 'motivo' => 'Forte demanda corporativa'],
        ];
    }
    if (strpos($catLower, 'cadeira') !== false) {
        return [
            ['nome' => 'Cadeira de Escritório Ergonômica Presidente Tela Mesh', 'termoLink' => 'Cadeira Escritorio Ergonomica Mesh', 'preco' => 599.00, 'ean' => '', 'segmento' => 'moveis_escritorio', 'motivo' => 'Alta demanda contínua'],
            ['nome' => 'Cadeira Gamer ThunderX3 TGC12', 'termoLink' => 'Cadeira Gamer ThunderX3 TGC12', 'preco' => 1099.00, 'ean' => '', 'segmento' => 'moveis_escritorio', 'motivo' => 'Alto ticket médio'],
            ['nome' => 'Cadeira Executiva Giratória NR17 Apoio Lombar', 'termoLink' => 'Cadeira Giratoria NR17 Lombar', 'preco' => 489.00, 'ean' => '', 'segmento' => 'moveis_escritorio', 'motivo' => 'Excelente margem'],
            ['nome' => 'Apoio Ergonômico para Pés Escritório', 'termoLink' => 'Apoio Ergonomico Pes Escritorio', 'preco' => 79.90, 'ean' => '', 'segmento' => 'moveis_escritorio', 'motivo' => 'Venda casada ideal'],
        ];
    }
    if (strpos($catLower, 'roupa') !== false || strpos($catLower, 'moda') !== false || strpos($catLower, 'camiseta') !== false || strpos($catLower, 'vestido') !== false || strpos($catLower, 'tenis') !== false) {
        return [
            ['nome' => 'Kit 3 Camisetas Básicas Algodão Unissex', 'termoLink' => 'Kit 3 Camisetas Basicas Algodao', 'preco' => 119.90, 'ean' => '', 'segmento' => 'moda_vestuario', 'motivo' => 'Alta recorrência e giro'],
            ['nome' => 'Jaqueta Corta-Vento Impermeável com Capuz', 'termoLink' => 'Jaqueta Corta Vento Impermeavel', 'preco' => 149.90, 'ean' => '', 'segmento' => 'moda_vestuario', 'motivo' => 'Ótima margem em vestuário'],
            ['nome' => 'Calça Jogger Sarja Elastano', 'termoLink' => 'Calca Jogger Sarja Elastano', 'preco' => 129.90, 'ean' => '', 'segmento' => 'moda_vestuario', 'motivo' => 'Tendência de alta busca'],
            ['nome' => 'Tênis Casual Esportivo Leve', 'termoLink' => 'Tenis Casual Esportivo', 'preco' => 189.90, 'ean' => '', 'segmento' => 'moda_vestuario', 'motivo' => 'Ticket médio elevado'],
        ];
    }
    if (strpos($catLower, 'casa') !== false || strpos($catLower, 'cozinha') !== false || strpos($catLower, 'decora') !== false) {
        return [
            ['nome' => 'Fritadeira Elétrica Air Fryer Mondial 4L', 'termoLink' => 'Air Fryer Mondial 4L', 'preco' => 349.90, 'ean' => '', 'segmento' => 'casa_cozinha', 'motivo' => 'Líder de vendas em eletroportáteis'],
            ['nome' => 'Kit 10 Potes Herméticos Organizadores', 'termoLink' => 'Kit Potes Hermeticos Organizadores', 'preco' => 129.90, 'ean' => '', 'segmento' => 'casa_cozinha', 'motivo' => 'Giro altíssimo em utilidades'],
            ['nome' => 'Cafeteira Elétrica Mondial Pratic 20 Xícaras', 'termoLink' => 'Cafeteira Mondial Pratic 20 Xicaras', 'preco' => 139.90, 'ean' => '7898490160495', 'segmento' => 'casa_cozinha', 'motivo' => 'Alta procura em cozinha'],
            ['nome' => 'Aspirador de Pó Vertical 2 em 1 1200W', 'termoLink' => 'Aspirador Po Vertical 1200W', 'preco' => 219.90, 'ean' => '', 'segmento' => 'casa_cozinha', 'motivo' => 'Forte demanda residencial'],
        ];
    }
    if (strpos($catLower, 'bebida') !== false || strpos($catLower, 'aliment') !== false || strpos($catLower, 'cafe') !== false) {
        return [
            ['nome' => 'Refrigerante Guaraná Antarctica 2L', 'termoLink' => 'Refrigerante Guarana Antarctica 2L', 'preco' => 9.90, 'ean' => '7891991010856', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Alta sinergia com mix de bebidas'],
            ['nome' => 'Cerveja Heineken Long Neck 330ml Pack 6un', 'termoLink' => 'Cerveja Heineken Long Neck 330ml', 'preco' => 42.90, 'ean' => '7896045506026', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Líder de giro e faturamento'],
            ['nome' => 'Café Torrado e Moído Melitta Tradicional 500g', 'termoLink' => 'Cafe Melitta Tradicional 500g', 'preco' => 21.90, 'ean' => '7891021001949', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Recorrência mensal alta'],
            ['nome' => 'Azeite de Oliva Extra Virgem Gallo 500ml', 'termoLink' => 'Azeite Gallo Extra Virgem 500ml', 'preco' => 44.90, 'ean' => '', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Alta procura em mercearia'],
        ];
    }
    if (strpos($catLower, 'inform') !== false || strpos($catLower, 'eletr') !== false) {
        return [
            ['nome' => 'Headset Gamer HyperX Cloud Stinger 2', 'termoLink' => 'Headset HyperX Cloud Stinger 2', 'preco' => 229.90, 'ean' => '0196188996218', 'segmento' => 'informatica_tech', 'motivo' => 'Complemento ideal para informática'],
            ['nome' => 'Monitor Gamer LG UltraGear 24 Full HD 144Hz', 'termoLink' => 'Monitor LG UltraGear 24 144Hz', 'preco' => 899.00, 'ean' => '8806091982216', 'segmento' => 'informatica_tech', 'motivo' => 'Alto ticket médio na categoria'],
            ['nome' => 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', 'termoLink' => 'Memoria Kingston Fury Beast 16GB DDR4', 'preco' => 259.90, 'ean' => '0740617319866', 'segmento' => 'informatica_tech', 'motivo' => 'Alta procura e giro contínuo'],
            ['nome' => 'SSD Kingston NV2 1TB NVMe M.2', 'termoLink' => 'SSD Kingston NV2 1TB NVMe', 'preco' => 429.90, 'ean' => '0740617329919', 'segmento' => 'informatica_tech', 'motivo' => 'Best-seller nacional em informática'],
            ['nome' => 'Hub USB-C 7 em 1 HDMI 4K Alumínio', 'termoLink' => 'Hub USB-C 7 em 1 HDMI', 'preco' => 119.90, 'ean' => '', 'segmento' => 'informatica_tech', 'motivo' => 'Acessório versátil de alta margem'],
        ];
    }
    if (strpos($catLower, 'cosm') !== false || strpos($catLower, 'perfum') !== false || strpos($catLower, 'beleza') !== false || strpos($catLower, 'protetor') !== false) {
        return [
            ['nome' => 'Sérum Facial Principia Vitamina C 10% 30ml', 'termoLink' => 'Serum Principia Vitamina C 10%', 'preco' => 59.90, 'ean' => '7898693310025', 'segmento' => 'beleza_cosmeticos', 'motivo' => 'Top vendas nacional em skincare'],
            ['nome' => 'Água Micelar LOréal Paris 400ml', 'termoLink' => 'Agua Micelar Loreal 400ml', 'preco' => 44.90, 'ean' => '7899706150910', 'segmento' => 'beleza_cosmeticos', 'motivo' => 'Sinergia direta com catálogo de beleza'],
            ['nome' => 'Loção Hidratante Corporal CeraVe 473ml', 'termoLink' => 'Hidratante CeraVe 473ml', 'preco' => 89.90, 'ean' => '3337875597210', 'segmento' => 'beleza_cosmeticos', 'motivo' => 'Alta recompra e margem'],
            ['nome' => 'Protetor Solar La Roche-Posay Anthelios FPS 60', 'termoLink' => 'Protetor Solar La Roche Anthelios FPS 60', 'preco' => 94.90, 'ean' => '3337875709330', 'segmento' => 'beleza_cosmeticos', 'motivo' => 'Forte demanda recorrente'],
        ];
    }
    if ($nichoManual !== '') {
        $segManual = detectarSegmentoProduto($nichoManual);
        $termoLimpo = sanitizarTermoBuscaLink($nichoManual);
        $labels = getSegmentosLabels();
        return [
            ['nome' => "{$termoCap} (Pesquisa Direta — Linha Principal)", 'termoLink' => $termoLimpo, 'preco' => 89.90, 'ean' => '', 'segmento' => $segManual, 'motivo' => "Busca direta nos marketplaces compatíveis com {$labels[$segManual]}"],
            ['nome' => "{$termoCap} — Opção Kit / Combo", 'termoLink' => "kit {$termoLimpo}", 'preco' => 149.90, 'ean' => '', 'segmento' => $segManual, 'motivo' => "Combo para elevar ticket médio em {$termoCap}"],
            ['nome' => "{$termoCap} — Linha Profissional", 'termoLink' => "{$termoLimpo} profissional", 'preco' => 199.90, 'ean' => '', 'segmento' => $segManual, 'motivo' => "Modelo de maior margem para {$termoCap}"],
            ['nome' => "{$termoCap} — Opção Atacado / Revenda", 'termoLink' => "{$termoLimpo} atacado", 'preco' => 129.90, 'ean' => '', 'segmento' => $segManual, 'motivo' => "Ideal para reposição de estoque em {$termoCap}"],
        ];
    }
    return [
        ['nome' => 'Mouse Sem Fio Logitech M280 Preto', 'termoLink' => 'Mouse Sem Fio Logitech M280', 'preco' => 99.90, 'ean' => '0097855109064', 'segmento' => 'informatica_tech', 'motivo' => 'Best-seller nacional com excelente margem'],
        ['nome' => 'SSD Kingston NV2 1TB NVMe M.2', 'termoLink' => 'SSD Kingston NV2 1TB NVMe', 'preco' => 429.90, 'ean' => '0740617329919', 'segmento' => 'informatica_tech', 'motivo' => 'Campeão de vendas em informática'],
        ['nome' => 'Café Torrado e Moído Melitta Tradicional 500g', 'termoLink' => 'Cafe Melitta Tradicional 500g', 'preco' => 21.90, 'ean' => '7891021001949', 'segmento' => 'alimentos_bebidas', 'motivo' => 'Recorrência mensal garantida'],
        ['nome' => 'Sérum Facial Principia Vitamina C 10% 30ml', 'termoLink' => 'Serum Principia Vitamina C 10%', 'preco' => 59.90, 'ean' => '7898693310025', 'segmento' => 'beleza_cosmeticos', 'motivo' => 'Alta demanda em beleza'],
        ['nome' => 'Fone Bluetooth Xiaomi Redmi Buds 4 Active', 'termoLink' => 'Fone Redmi Buds 4 Active', 'preco' => 139.90, 'ean' => '6941812718940', 'segmento' => 'informatica_tech', 'motivo' => 'Campeão de vendas em eletrônicos'],
        ['nome' => 'Fritadeira Elétrica Air Fryer Mondial 4L', 'termoLink' => 'Air Fryer Mondial 4L', 'preco' => 349.90, 'ean' => '', 'segmento' => 'casa_cozinha', 'motivo' => 'Alta procura em casa e cozinha'],
    ];
}

function formatSugestaoParaMarketplace(array $itemBase, string $marketplaceId, array $compativeis, array $catalog): array {
    $labels = getSegmentosLabels();
    $mkIdFinal = in_array($marketplaceId, $compativeis, true) ? $marketplaceId : ($compativeis[0] ?? 'mercadolivre');
    $mk = $catalog[$mkIdFinal] ?? $catalog['mercadolivre'];

    $preco = round((float)($itemBase['preco'] ?? 49.90), 2);
    if ($preco <= 0) $preco = 49.90;

    $custo = round($preco * $mk['fatorCusto'], 2);
    if ($custo >= $preco) $custo = round($preco * 0.65, 2);
    $lucroUnit    = round($preco - $custo, 2);
    $margemPct    = round(($lucroUnit / $preco) * 100, 1);
    $potencialMes = round($lucroUnit * $mk['volumeMes'], 2);

    $nome = (string)$itemBase['nome'];
    $termoLink = sanitizarTermoBuscaLink((string)($itemBase['termoLink'] ?? $nome), (string)($itemBase['categoria'] ?? ''));
    $permalinkOrig = (string)($itemBase['permalinkOriginal'] ?? '');
    $linkPrincipal = buildMarketplaceUrl($mk['id'], $termoLink, $permalinkOrig);

    $linksComparacao = [];
    foreach ($compativeis as $cid) {
        if ($cid === $mk['id'] || !isset($catalog[$cid])) continue;
        $cmk = $catalog[$cid];
        $linksComparacao[] = [
            'id'    => $cmk['id'],
            'nome'  => $cmk['nome'],
            'sigla' => $cmk['sigla'],
            'cor'   => $cmk['cor'],
            'url'   => buildMarketplaceUrl($cmk['id'], $termoLink, $permalinkOrig),
        ];
    }

    $seg = (string)($itemBase['segmento'] ?? detectarSegmentoProduto($nome . ' ' . ($itemBase['categoria'] ?? '')));

    return [
        'nome'              => mb_strimwidth($nome, 0, 72, '...'),
        'categoria'         => $itemBase['categoria'] ?? ($labels[$seg] ?? 'Geral'),
        'segmento'          => $seg,
        'segmentoLabel'     => $labels[$seg] ?? 'Varejo Geral',
        'ean'               => $itemBase['ean'] ?? '',
        'preco'             => $preco,
        'precoCusto'        => $custo,
        'margemPct'         => $margemPct,
        'potencialMes'      => $potencialMes,
        'imagem'            => $itemBase['imagem'] ?? '',
        'link'              => $linkPrincipal,
        'termoLink'         => $termoLink,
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
$segMap = getSegmentosMarketplaces();
$segLabels = getSegmentosLabels();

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
    $stmt = mvm_db_prepare($conexao, "SELECT nomeProduto, categoria FROM produto WHERE idUsuario = ?");
    if ($stmt) {
        mvm_db_stmt_bind_param($stmt, "i", $idUsuario);
        mvm_db_stmt_execute($stmt);
        $res = mvm_db_stmt_get_result($stmt);
        if ($res) {
            while ($r = mysqli_fetch_assoc($res)) {
                $nomesExistentes[] = mb_strtolower($r['nomeProduto'], 'UTF-8');
                if (!empty($r['categoria'])) {
                    $cat = trim($r['categoria']);
                    $categoriasPerfil[$cat] = ($categoriasPerfil[$cat] ?? 0) + 1;
                }
            }
        }
    }
    if ($conexao instanceof \mysqli) mysqli_close($conexao);
}

arsort($categoriasPerfil);
$topCategorias = array_slice(array_keys($categoriasPerfil), 0, 2);
$termosConsulta = $nichoManual !== '' ? [$nichoManual] : (!empty($topCategorias) ? $topCategorias : ['Informatica']);
$perfilExibicao = $nichoManual !== '' ? $nichoManual : (!empty($topCategorias) ? implode(' • ', $topCategorias) : 'Varejo Geral');

$itensColetados = [];
$fontesUsadas = [];
$limiteResultados = ($marketplaceReq === 'todos') ? 8 : 6;
$meliToken = trim((string)(getenv('MELI_ACCESS_TOKEN') ?: ''));

foreach ($termosConsulta as $termoAtual) {
    if (count($itensColetados) >= $limiteResultados) break;
    $segmentoTermo = detectarSegmentoProduto($termoAtual);
    $metaPorTermo = count($termosConsulta) > 1 ? (int)ceil($limiteResultados / count($termosConsulta)) : $limiteResultados;
    $coletadosNesteTermo = 0;

    // 1. Mercado Livre Brasil API (ao vivo)
    $mlHeaders = ['Accept: application/json'];
    if ($meliToken !== '') $mlHeaders[] = "Authorization: Bearer {$meliToken}";
    $mlData = fetchJsonCurl('https://api.mercadolibre.com/sites/MLB/search?q=' . urlencode($termoAtual) . '&limit=10', $mlHeaders, 4);
    if ($mlData && !empty($mlData['results']) && is_array($mlData['results'])) {
        foreach ($mlData['results'] as $item) {
            if ($coletadosNesteTermo >= $metaPorTermo || count($itensColetados) >= $limiteResultados) break;
            $titulo = trim((string)($item['title'] ?? ''));
            if ($titulo === '' || in_array(mb_strtolower($titulo, 'UTF-8'), $nomesExistentes, true)) continue;
            if (!itemEhRelevanteParaBusca($titulo, $termoAtual)) continue;
            $itensColetados[] = [
                'nome'              => $titulo,
                'termoLink'         => sanitizarTermoBuscaLink($titulo, $termoAtual),
                'categoria'         => $termoAtual,
                'segmento'          => detectarSegmentoProduto($titulo . ' ' . $termoAtual),
                'ean'               => '',
                'preco'             => round((float)($item['price'] ?? 49.90), 2),
                'imagem'            => str_replace('http://', 'https://', (string)($item['thumbnail'] ?? '')),
                'permalinkOriginal' => (string)($item['permalink'] ?? ''),
                'motivo'            => "Anúncio real ao vivo compatível com {$termoAtual}",
            ];
            $coletadosNesteTermo++;
            $fontesUsadas['Mercado Livre Brasil API'] = true;
        }
    }

    // 2. Open Food Facts Brasil API — SOMENTE para Alimentos & Bebidas
    if ($coletadosNesteTermo < $metaPorTermo && $segmentoTermo === 'alimentos_bebidas') {
        $offItens = buscarOpenFactsPhp('https://br.openfoodfacts.org', $termoAtual, $metaPorTermo - $coletadosNesteTermo, 'alimentos_bebidas', $nomesExistentes, $nichoManual !== '' ? 'Alimentos & Bebidas' : $termoAtual);
        foreach ($offItens as $oi) {
            if (count($itensColetados) >= $limiteResultados) break;
            $itensColetados[] = $oi;
            $coletadosNesteTermo++;
            $fontesUsadas['Open Food Facts Brasil API'] = true;
        }
    }

    // 3. Open Beauty Facts Brasil API — SOMENTE para Beleza & Cosméticos
    if ($coletadosNesteTermo < $metaPorTermo && $segmentoTermo === 'beleza_cosmeticos') {
        $obfItens = buscarOpenFactsPhp('https://br.openbeautyfacts.org', $termoAtual, $metaPorTermo - $coletadosNesteTermo, 'beleza_cosmeticos', $nomesExistentes, $nichoManual !== '' ? 'Beleza & Cosméticos' : $termoAtual);
        foreach ($obfItens as $bi) {
            if (count($itensColetados) >= $limiteResultados) break;
            $itensColetados[] = $bi;
            $coletadosNesteTermo++;
            $fontesUsadas['Open Beauty Facts Brasil API'] = true;
        }
    }

    // 4. Catálogo Verificado MVM por segmento
    if ($coletadosNesteTermo < $metaPorTermo) {
        $curados = obterCatalogoCuradoPhp($termoAtual, $nichoManual);
        $nomesJa = array_flip(array_map(fn($x) => normalizarTextoBusca($x['nome']), $itensColetados));
        foreach ($curados as $c) {
            if ($coletadosNesteTermo >= $metaPorTermo || count($itensColetados) >= $limiteResultados) break;
            $normC = normalizarTextoBusca($c['nome']);
            if (in_array(mb_strtolower($c['nome'], 'UTF-8'), $nomesExistentes, true) || isset($nomesJa[$normC])) continue;
            $itensColetados[] = [
                'nome'              => $c['nome'],
                'termoLink'         => $c['termoLink'] ?? sanitizarTermoBuscaLink($c['nome'], $termoAtual),
                'categoria'         => $nichoManual !== '' ? $nichoManual : $termoAtual,
                'segmento'          => $c['segmento'] ?? $segmentoTermo,
                'ean'               => $c['ean'] ?? '',
                'preco'             => $c['preco'],
                'imagem'            => '',
                'permalinkOriginal' => '',
                'motivo'            => $c['motivo'],
            ];
            $nomesJa[$normC] = true;
            $coletadosNesteTermo++;
            $fontesUsadas['Catálogo Verificado MVM'] = true;
        }
    }
}

$avisoCompatibilidade = '';
$segmentosIncompativeis = [];
$sugestoes = [];

foreach ($itensColetados as $idx => $itemBase) {
    $seg = (string)($itemBase['segmento'] ?? detectarSegmentoProduto($itemBase['nome'] . ' ' . ($itemBase['categoria'] ?? '')));
    $compativeis = $segMap[$seg] ?? $segMap['geral'];
    if ($marketplaceReq === 'todos') {
        $mkEscolhido = $compativeis[$idx % count($compativeis)];
    } elseif (in_array($marketplaceReq, $compativeis, true)) {
        $mkEscolhido = $marketplaceReq;
    } else {
        $segmentosIncompativeis[$segLabels[$seg] ?? 'este segmento'] = true;
        $mkEscolhido = $compativeis[$idx % count($compativeis)];
    }
    $sugestoes[] = formatSugestaoParaMarketplace($itemBase, $mkEscolhido, $compativeis, $catalogMarketplaces);
}

if ($marketplaceReq !== 'todos' && !empty($segmentosIncompativeis)) {
    $mkNomeSel = $catalogMarketplaces[$marketplaceReq]['nome'];
    $mkPerfilSel = $catalogMarketplaces[$marketplaceReq]['perfil'];
    $segsTxt = implode(', ', array_keys($segmentosIncompativeis));
    $avisoCompatibilidade = "{$mkNomeSel} ({$mkPerfilSel}) não comercializa itens de {$segsTxt}. Para evitar links sem resultados, exibimos apenas marketplaces compatíveis com estes produtos.";
}

$fonteBase = !empty($fontesUsadas) ? implode(' + ', array_keys($fontesUsadas)) : 'Catálogo Verificado MVM';
$fonteFinal = ($marketplaceReq === 'todos' || $avisoCompatibilidade !== '')
    ? "{$fonteBase} • Marketplaces Compatíveis"
    : "{$fonteBase} → {$catalogMarketplaces[$marketplaceReq]['nome']}";

echo json_encode([
    'sucesso'                 => true,
    'perfil_nicho'            => $perfilExibicao,
    'categorias'              => $topCategorias,
    'marketplace_selecionado' => $marketplaceReq,
    'aviso_compatibilidade'   => $avisoCompatibilidade,
    'marketplaces'            => array_values($catalogMarketplaces),
    'fonte'                   => $fonteFinal,
    'sugestoes'               => $sugestoes,
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
