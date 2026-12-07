const { esc } = require('./mvm_layout');
const { formatDateBR, formatDateTimeBR, formatCurrencyBR } = require('./mvm_db');
const { enviarEmailAlertasEstoque } = require('./mvm_email');

function sendCsvExcel(filename, headers, rows) {
  const bom = '\uFEFF';
  const escapeCsv = v => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const lines = [headers.map(escapeCsv).join(';')];
  rows.forEach(r => lines.push(r.map(escapeCsv).join(';')));
  return {
    download: {
      filename,
      contentType: 'text/csv; charset=utf-8',
      body: bom + lines.join('\r\n')
    }
  };
}

function handleExportacao(pathname, query, db, session) {
  const uid = Number(session.idUsuario) || 1;
  const prods = db.produtos.filter(p => Number(p.idUsuario) === uid);
  const clientes = db.clientes.filter(c => Number(c.idUsuario) === uid);
  const forns = db.fornecedores.filter(f => Number(f.idUsuario) === uid);
  const movs = db.movimentos.filter(m => Number(m.idUsuario) === uid);

  const file = pathname.split('/').pop();

  if (file === 'exportar_clientes.php') {
    return sendCsvExcel(
      'clientes_mvm.csv',
      ['ID', 'Nome', 'Email', 'Telefone', 'Cidade', 'UF', 'Endereco'],
      clientes.map(c => [c.idCliente, c.nomeCliente, c.email, c.telefone, c.cidade, c.uf, c.endereco])
    );
  }

  if (file === 'exportar_fornecedor.php') {
    return sendCsvExcel(
      'fornecedores_mvm.csv',
      ['ID', 'Fornecedor', 'Segmento', 'CNPJ', 'Email', 'Telefone', 'Cidade', 'UF'],
      forns.map(f => [f.idFornecedor, f.nomeFornecedor, f.segmento, f.cnpj, f.email, f.telefone, f.cidade, f.uf])
    );
  }

  if (file === 'exportar_produtos.php' || file === 'relatorio_inventario_excel.php') {
    return sendCsvExcel(
      'inventario_mvm.csv',
      ['ID', 'EAN-13', 'Produto', 'Categoria', 'WMS', 'Lote', 'Validade', 'Estoque Sistema', 'Contagem Fisica', 'Custo Unit', 'Preco Venda'],
      prods.map(p => [
        p.idProduto, p.codigoBarras, p.nomeProduto, p.categoria, p.localizacao || 'A-01-01',
        p.lote || '', p.dataValidade ? formatDateBR(p.dataValidade) : '', p.quantidade, '',
        Number(p.precoCusto || 0).toFixed(2).replace('.', ','), Number(p.preco || 0).toFixed(2).replace('.', ',')
      ])
    );
  }

  if (file === 'relatorio_balanco_excel.php') {
    const mes = String(query.mes || new Date().toISOString().slice(0, 7));
    const movsMes = movs.filter(m => String(m.dataMovimento).startsWith(mes) && !m.dataDevolucao);
    return sendCsvExcel(
      `balanco_mvm_${mes}.csv`,
      ['Data', 'Documento', 'Operacao', 'Produto', 'Quantidade', 'Valor Unit', 'Total (R$)'],
      movsMes.map(m => {
        const p = prods.find(x => x.idProduto === Number(m.idProduto));
        return [
          formatDateTimeBR(m.dataMovimento), m.codigoPedido || ('MOV-' + m.idMovimento), m.tipoMovimento,
          p ? p.nomeProduto : ('#' + m.idProduto), m.quantidade,
          Number(m.precoUnitario || 0).toFixed(2).replace('.', ','),
          Number(m.valorTotal || 0).toFixed(2).replace('.', ',')
        ];
      })
    );
  }

  if (file === 'relatorio_kardex_excel.php') {
    const idProd = Number(query.idProduto || query.produto || (prods[0] && prods[0].idProduto) || 1);
    const prod = prods.find(p => p.idProduto === idProd) || prods[0];
    const movsProd = movs.filter(m => Number(m.idProduto) === (prod ? prod.idProduto : 0));
    return sendCsvExcel(
      `kardex_${prod ? prod.idProduto : 'sku'}.csv`,
      ['Data', 'Documento', 'Operacao', 'Quantidade', 'Valor Unit', 'Total (R$)', 'Observacao'],
      movsProd.map(m => [
        formatDateTimeBR(m.dataMovimento), m.codigoPedido || ('MOV-' + m.idMovimento),
        m.dataDevolucao ? 'ESTORNO' : m.tipoMovimento, m.quantidade,
        Number(m.precoUnitario || 0).toFixed(2).replace('.', ','),
        Number(m.valorTotal || 0).toFixed(2).replace('.', ','),
        m.observacao || ''
      ])
    );
  }

  if (file === 'relatorio_balanco_pdf.php') {
    const mes = String(query.mes || new Date().toISOString().slice(0, 7));
    const movsMes = movs.filter(m => String(m.dataMovimento).startsWith(mes) && !m.dataDevolucao);
    const saidas = movsMes.filter(m => m.tipoMovimento === 'SAIDA');
    const entradas = movsMes.filter(m => m.tipoMovimento === 'ENTRADA');
    const fat = saidas.reduce((s, m) => s + Number(m.valorTotal || 0), 0);
    const cmv = saidas.reduce((s, m) => s + (Number(m.quantidade || 0) * Number(m.custoUnitario || 0)), 0);
    const lucro = fat - cmv;

    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Balanço Mensal ${esc(mes)} - MVM</title><style>body{font-family:sans-serif;padding:30px;color:#0f172a;} .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0;} .kpi{border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#f8fafc;} table{width:100%;border-collapse:collapse;margin-top:16px;} th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left;} th{background:#f1f5f9;} @media print{button{display:none;}}</style></head><body><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #00704A;padding-bottom:12px;"><div><h1 style="margin:0;font-size:20px;">BALANÇO FINANCEIRO MENSAL — ${esc(mes)}</h1><p style="margin:4px 0 0;font-size:12px;">MVM Gestão de Estoque &amp; Logística</p></div><button onclick="window.print()" style="padding:8px 16px;background:#00704A;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;">🖨️ Imprimir / Salvar PDF</button></div><div class="kpis"><div class="kpi"><small>Faturamento (Saídas)</small><div style="font-size:18px;font-weight:800;color:#00704A;">R$ ${formatCurrencyBR(fat)}</div></div><div class="kpi"><small>CMV (Custo Mercadoria)</small><div style="font-size:18px;font-weight:800;">R$ ${formatCurrencyBR(cmv)}</div></div><div class="kpi"><small>Lucro Bruto</small><div style="font-size:18px;font-weight:800;color:#10b981;">R$ ${formatCurrencyBR(lucro)}</div></div><div class="kpi"><small>Movimentações no Mês</small><div style="font-size:18px;font-weight:800;">${saidas.length} saídas / ${entradas.length} entradas</div></div></div><table><thead><tr><th>Data</th><th>Documento</th><th>Tipo</th><th>Produto</th><th>Qtd</th><th>Total (R$)</th></tr></thead><tbody>${movsMes.map(m => { const p = prods.find(x => x.idProduto === Number(m.idProduto)); return `<tr><td>${esc(formatDateTimeBR(m.dataMovimento))}</td><td>${esc(m.codigoPedido || 'MOV-' + m.idMovimento)}</td><td>${esc(m.tipoMovimento)}</td><td>${esc(p ? p.nomeProduto : '#' + m.idProduto)}</td><td>${m.quantidade} un</td><td>R$ ${formatCurrencyBR(m.valorTotal)}</td></tr>`; }).join('')}</tbody></table></body></html>`;
    return { html };
  }

  if (file === 'relatorio_kardex_pdf.php') {
    const idProd = Number(query.idProduto || query.produto || (prods[0] && prods[0].idProduto) || 1);
    const prod = prods.find(p => p.idProduto === idProd) || prods[0];
    const movsProd = movs.filter(m => Number(m.idProduto) === (prod ? prod.idProduto : 0));
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Livro Kardex - ${esc(prod ? prod.nomeProduto : '')}</title><style>body{font-family:sans-serif;padding:30px;color:#0f172a;} table{width:100%;border-collapse:collapse;margin-top:16px;} th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left;} th{background:#f1f5f9;} @media print{button{display:none;}}</style></head><body><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #00704A;padding-bottom:12px;"><div><h1 style="margin:0;font-size:20px;">FICHA KARDEX OFICIAL — ${esc(prod ? prod.nomeProduto : '')}</h1><p style="margin:4px 0 0;font-size:12px;">Posição WMS: ${esc(prod ? prod.localizacao : 'A-01-01')} &bull; Saldo Atual: ${prod ? prod.quantidade : 0} un</p></div><button onclick="window.print()" style="padding:8px 16px;background:#00704A;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;">🖨️ Imprimir / Salvar PDF</button></div><table><thead><tr><th>Data/Hora</th><th>Documento</th><th>Operação</th><th>Qtd</th><th>Valor Total</th><th>Observação</th></tr></thead><tbody>${movsProd.map(m => `<tr><td>${esc(formatDateTimeBR(m.dataMovimento))}</td><td>${esc(m.codigoPedido || 'MOV-' + m.idMovimento)}</td><td>${esc(m.dataDevolucao ? 'ESTORNO' : m.tipoMovimento)}</td><td>${m.quantidade} un</td><td>R$ ${formatCurrencyBR(m.valorTotal)}</td><td>${esc(m.observacao || '')}</td></tr>`).join('')}</tbody></table></body></html>`;
    return { html };
  }

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Folha de Inventário Físico - MVM Estoque</title><style>body{font-family:sans-serif;padding:30px;color:#0f172a;} table{width:100%;border-collapse:collapse;margin-top:20px;} th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:12px;} th{background:#f1f5f9;} @media print{button{display:none;}}</style></head><body><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #00704A;padding-bottom:12px;"><div><h1 style="margin:0;font-size:20px;">MVM GESTÃO DE ESTOQUE &amp; LOGÍSTICA</h1><p style="margin:4px 0 0;font-size:12px;">Folha Oficial de Inventário Físico para Contagem Cega &amp; Auditoria</p></div><button onclick="window.print()" style="padding:8px 16px;background:#00704A;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;">🖨️ Imprimir / Salvar PDF</button></div><table><thead><tr><th>ID</th><th>EAN-13</th><th>Produto</th><th>WMS</th><th>Lote</th><th>Saldo Sistema</th><th>Contagem Física</th><th>Valor Unit.</th></tr></thead><tbody>${prods.map(p => `<tr><td>#${p.idProduto}</td><td>${esc(p.codigoBarras || '')}</td><td>${esc(p.nomeProduto)}</td><td>${esc(p.localizacao || 'A-01-01')}</td><td>${esc(p.lote || '-')}</td><td>${p.quantidade} un</td><td style="width:110px;"></td><td>R$ ${formatCurrencyBR(p.preco)}</td></tr>`).join('')}</tbody></table></body></html>`;
  return { html };
}

async function handleConsultaEan(query, session) {
  if (!session.usuarioLogado) {
    return { statusCode: 401, json: { sucesso: false, mensagem: 'Não autorizado. Faça login no sistema para consultar a API.' } };
  }
  const ean = String(query.ean || '').replace(/\D/g, '').trim();
  if (!ean || ean.length < 7 || ean.length > 14) {
    return { statusCode: 400, json: { sucesso: false, mensagem: 'Código de barras (EAN/GTIN) inválido. Informe entre 7 e 14 dígitos numéricos.' } };
  }
  try {
    const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json`, {
      headers: {
        'User-Agent': 'MVM-Estoque-Logistica-TCC/1.0 (https://github.com/Vitor-Bazzo/mvm-estoque)',
        'Accept': 'application/json',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
      }
    });
    const dados = await resp.json();
    if (!dados || Number(dados.status) !== 1 || !dados.product) {
      return { statusCode: 404, json: { sucesso: false, mensagem: `Produto com código EAN '${ean}' não foi localizado no catálogo global.`, ean } };
    }
    const prod = dados.product;
    const nome = prod.product_name_pt || prod.product_name || prod.generic_name_pt || prod.generic_name || 'Produto Identificado';
    const marca = prod.brands ? String(prod.brands).split(',')[0].trim() : '';
    let categoria = 'Geral';
    if (prod.categories) {
      const partes = String(prod.categories).split(',').map(s => s.trim()).filter(Boolean);
      if (partes.length > 0) categoria = partes[partes.length - 1];
    }
    let descricao = '';
    if (prod.quantity) descricao += `Embalagem/Conteúdo: ${prod.quantity}. `;
    if (prod.ingredients_text_pt) descricao += `Ingredientes: ${String(prod.ingredients_text_pt).slice(0, 160)}`;
    else if (prod.ingredients_text) descricao += `Ingredientes: ${String(prod.ingredients_text).slice(0, 160)}`;

    return {
      json: {
        sucesso: true,
        origem: 'Open Food Facts Global API',
        ean,
        nome: String(nome).trim(),
        marca,
        categoria,
        descricao: descricao.trim(),
        imagem_url: prod.image_front_url || prod.image_url || ''
      }
    };
  } catch (e) {
    return { statusCode: 502, json: { sucesso: false, mensagem: 'Falha de comunicação temporária com a base Open Food Facts. Tente novamente.' } };
  }
}

async function handleDispararAlerta(body, db, session) {
  if (!session.usuarioLogado) return { redirect: '/modulos/auth/login.php' };
  const uid = Number(session.idUsuario) || 1;
  const prods = db.produtos.filter(p => Number(p.idUsuario) === uid);
  const criticos = prods.filter(p => Number(p.quantidade) <= Math.max(1, Number(p.estoqueMinimo || 10)));
  const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const vencendo = prods
    .filter(p => p.dataValidade && Number(p.quantidade) > 0)
    .map(p => {
      const dias = Math.round((new Date(String(p.dataValidade).slice(0, 10)).getTime() - todayMs) / 86400000);
      return { ...p, diasParaVencer: dias, dataValidadeBR: formatDateBR(p.dataValidade) };
    })
    .filter(p => p.diasParaVencer <= 60)
    .sort((a, b) => a.diasParaVencer - b.diasParaVencer);

  const emailInformado = String(body.emailDestino || '').trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const origem = String(body.origem || '/index.php');
  const redirectUrl = origem.startsWith('/') ? origem : '/index.php';

  if (emailInformado && !emailRegex.test(emailInformado)) {
    const errMsg = '⚠️ Informe um endereço de e-mail válido para o destinatário.';
    session.flash_dashboard = { tipo: 'erro', texto: errMsg };
    session.flash_mensagem = { tipo: 'erro', texto: errMsg };
    return { redirect: redirectUrl };
  }

  const destino = emailInformado || session.emailUsuario || '';
  if (!emailRegex.test(destino)) {
    const errMsg = '⚠️ Nenhum e-mail de destinatário válido configurado. Atualize seu e-mail em Meu Perfil ou informe o destinatário.';
    session.flash_dashboard = { tipo: 'erro', texto: errMsg };
    session.flash_mensagem = { tipo: 'erro', texto: errMsg };
    return { redirect: redirectUrl };
  }

  const envio = await enviarEmailAlertasEstoque({
    destino,
    nomeGestor: session.usuarioLogado || 'Gestor MVM',
    criticos,
    vencendo
  });

  if (envio.ok) {
    const msg = `📧 E-mail de alertas enviado com sucesso para <strong>${esc(destino)}</strong>! (${criticos.length} produto(s) em estoque crítico e ${vencendo.length} com validade próxima FEFO).`;
    session.flash_dashboard = { tipo: 'sucesso', texto: msg };
    session.flash_mensagem = { tipo: 'sucesso', texto: msg };
  } else {
    const errMsg = `⚠️ Falha ao enviar e-mail para ${esc(destino)}: ${esc(envio.error || 'erro desconhecido')}`;
    session.flash_dashboard = { tipo: 'erro', texto: errMsg };
    session.flash_mensagem = { tipo: 'erro', texto: errMsg };
  }
  return { redirect: redirectUrl };
}

const MARKETPLACES_CATALOG = {
  mercadolivre: {
    id: 'mercadolivre',
    nome: 'Mercado Livre',
    sigla: 'ML',
    cor: '#eab308',
    perfil: 'Varejo Nacional',
    fatorCusto: 0.62,
    volumeMes: 25
  },
  amazon: {
    id: 'amazon',
    nome: 'Amazon Brasil',
    sigla: 'Amazon',
    cor: '#f97316',
    perfil: 'Varejo Nacional',
    fatorCusto: 0.64,
    volumeMes: 24
  },
  shopee: {
    id: 'shopee',
    nome: 'Shopee',
    sigla: 'Shopee',
    cor: '#ef4444',
    perfil: 'Atacado / Alto Giro',
    fatorCusto: 0.52,
    volumeMes: 32
  },
  aliexpress: {
    id: 'aliexpress',
    nome: 'AliExpress',
    sigla: 'AliExpress',
    cor: '#dc2626',
    perfil: 'Importação Direta',
    fatorCusto: 0.45,
    volumeMes: 28
  },
  shein: {
    id: 'shein',
    nome: 'Shein',
    sigla: 'Shein',
    cor: '#a855f7',
    perfil: 'Importação / Tendência',
    fatorCusto: 0.48,
    volumeMes: 30
  },
  magalu: {
    id: 'magalu',
    nome: 'Magazine Luiza',
    sigla: 'Magalu',
    cor: '#2563eb',
    perfil: 'Varejo Nacional',
    fatorCusto: 0.65,
    volumeMes: 22
  },
  kabum: {
    id: 'kabum',
    nome: 'KaBuM!',
    sigla: 'KaBuM!',
    cor: '#ea580c',
    perfil: 'Tech & Eletrônicos',
    fatorCusto: 0.66,
    volumeMes: 20
  },
  google_shopping: {
    id: 'google_shopping',
    nome: 'Google Shopping',
    sigla: 'Google',
    cor: '#0ea5e9',
    perfil: 'Comparador Geral',
    fatorCusto: 0.60,
    volumeMes: 25
  },
  temu: {
    id: 'temu',
    nome: 'Temu',
    sigla: 'Temu',
    cor: '#f59e0b',
    perfil: 'Importação / Baixo Custo',
    fatorCusto: 0.44,
    volumeMes: 34
  },
  casas_bahia: {
    id: 'casas_bahia',
    nome: 'Casas Bahia',
    sigla: 'Casas Bahia',
    cor: '#1d4ed8',
    perfil: 'Varejo Nacional',
    fatorCusto: 0.65,
    volumeMes: 22
  }
};

const SEGMENTOS_MARKETPLACES = {
  alimentos_bebidas: ['mercadolivre', 'amazon', 'shopee', 'magalu', 'google_shopping'],
  informatica_tech: ['kabum', 'mercadolivre', 'amazon', 'shopee', 'magalu', 'aliexpress', 'casas_bahia', 'google_shopping', 'temu'],
  beleza_cosmeticos: ['mercadolivre', 'amazon', 'shopee', 'magalu', 'shein', 'google_shopping', 'temu'],
  moda_vestuario: ['shein', 'shopee', 'mercadolivre', 'amazon', 'magalu', 'temu', 'aliexpress', 'google_shopping'],
  casa_cozinha: ['mercadolivre', 'amazon', 'magalu', 'casas_bahia', 'shopee', 'google_shopping', 'temu', 'aliexpress'],
  moveis_escritorio: ['mercadolivre', 'amazon', 'magalu', 'casas_bahia', 'kabum', 'shopee', 'google_shopping'],
  geral: ['mercadolivre', 'amazon', 'shopee', 'magalu', 'google_shopping']
};

const SEGMENTOS_LABELS = {
  alimentos_bebidas: 'Alimentos & Bebidas',
  informatica_tech: 'Informática & Tecnologia',
  beleza_cosmeticos: 'Beleza & Cosméticos',
  moda_vestuario: 'Moda & Vestuário',
  casa_cozinha: 'Casa & Eletrodomésticos',
  moveis_escritorio: 'Móveis & Escritório',
  geral: 'Varejo Geral'
};

function normalizarTextoBusca(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectarSegmentoProduto(texto) {
  const t = normalizarTextoBusca(texto);
  if (!t) return 'geral';

  if (/\b(leite|condensado|creme de leite|cafe|refrigerante|guarana|coca|suco|agua|cerveja|heineken|vinho|energetico|red bull|chocolate|achocolatado|biscoito|bolacha|arroz|feijao|azeite|queijo|manteiga|iogurte|bebida|bebidas|alimento|alimentos|alimenticios|mercearia|comida|doce|acucar|farinha|molho|macarrao|isotonico|gatorade|cha|pao|oleo|sal|tempero|pipoca|lanche|whey|proteina|suplemento|nescau|toddy|piracanjuba|moca|italac|nestle|melitta|pilao)\b/.test(t)) {
    return 'alimentos_bebidas';
  }
  if (/\b(teclado|mouse|mousepad|monitor|headset|fone|earbud|caixa de som|audio|ssd|hd externo|memoria ram|ddr4|ddr5|placa de video|processador|gabinete|webcam|notebook|laptop|computador|pc|gamer|informatica|eletronico|eletronicos|celular|smartphone|iphone|galaxy|tablet|carregador|power bank|cabo usb|hub usb|roteador|impressora|toner|pendrive|pen drive|microfone|smartwatch|smart tv|televisor|kingston|logitech|redragon|hyperx|samsung|anker|sandisk)\b/.test(t)) {
    return 'informatica_tech';
  }
  if (/\b(protetor solar|filtro solar|serum|hidratante|agua micelar|shampoo|condicionador|sabonete|perfume|desodorante|maquiagem|batom|base facial|pincel|pinceis|escova secadora|chapinha|secador|cosmetico|cosmeticos|beleza|skincare|pele|cabelo|esmalte|locao|principia|cerave|loreal|roche|nivea|dove|natura|boticario)\b/.test(t)) {
    return 'beleza_cosmeticos';
  }
  if (/\b(camiseta|camisa|calca|jogger|bermuda|short|vestido|saia|jaqueta|casaco|moletom|tenis|sapato|sandalia|bota|chinelo|bolsa|mochila|bone|oculos|relogio|meia|cueca|lingerie|roupa|roupas|moda|vestuario|calcado|calcados)\b/.test(t)) {
    return 'moda_vestuario';
  }
  if (/\b(cadeira|mesa|escrivaninha|estante|armario|sofa|colchao|apoio ergonomico|rodizio|suporte articulado|papel sulfite|caderno|caneta|papelaria|escritorio|etiquetadora|fragmentadora)\b/.test(t)) {
    return 'moveis_escritorio';
  }
  if (/\b(air fryer|fritadeira|cafeteira|liquidificador|batedeira|microondas|geladeira|fogao|aspirador|ferro de passar|ventilador|panela|panelas|frigideira|pote|potes|hermetico|garrafa termica|copo|prato|talher|toalha|lencol|travesseiro|luminaria|decoracao|cozinha|casa|eletrodomestico|ferramenta|furadeira|mondial)\b/.test(t)) {
    return 'casa_cozinha';
  }
  return 'geral';
}

function sanitizarTermoBuscaLink(nomeProduto, termoFallback = '') {
  let limpo = String(nomeProduto || termoFallback || 'produto')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(fardo|pack|economico|atacado|edicao|premium|mais\s+vendido|alta\s+performance|linha\s+comercial|custo[\s-]?beneficio|novo\s+modelo\s*\d*|solucao\s+de\s+limpeza|base\s+emborrachada|com\s+cancelamento\s+de\s+ruido|leitura\s+\d+\s*mb\/?s|switch\s+blue|switch\s+red|lightsync|chroma|\d+\s*unidades|\d+\s*un|\d+\s*pecas|\d+\s*resmas|\d+fls)\b/gi, ' ')
    .replace(/[\/|,;:+*•·]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const palavras = limpo.split(' ').filter(p => p.length > 0);
  if (palavras.length > 5) {
    limpo = palavras.slice(0, 5).join(' ');
  }
  if (limpo.length < 3 && termoFallback) {
    limpo = String(termoFallback).trim();
  }
  return limpo || 'produto';
}

function slugifyMarketplaceTerm(nomeProduto) {
  const slug = String(nomeProduto || 'produto')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-');
  return slug || 'produto';
}

function buildMarketplaceUrl(marketplaceId, termoBuscaLink, permalinkOriginal = '') {
  const termo = sanitizarTermoBuscaLink(termoBuscaLink);
  const encoded = encodeURIComponent(termo);
  const slug = slugifyMarketplaceTerm(termo);

  switch (marketplaceId) {
    case 'mercadolivre':
      if (permalinkOriginal && permalinkOriginal.toLowerCase().includes('mercadolivre')) {
        return permalinkOriginal;
      }
      return `https://lista.mercadolivre.com.br/${encodeURIComponent(slug)}`;
    case 'amazon':
      return `https://www.amazon.com.br/s?k=${encoded}`;
    case 'shopee':
      return `https://shopee.com.br/search?keyword=${encoded}`;
    case 'aliexpress':
      return `https://pt.aliexpress.com/wholesale?SearchText=${encoded}`;
    case 'shein':
      return `https://br.shein.com/pdsearch/${encoded}/`;
    case 'magalu':
      return `https://www.magazineluiza.com.br/busca/${encoded}/`;
    case 'kabum':
      return `https://www.kabum.com.br/busca/${encodeURIComponent(slug)}`;
    case 'google_shopping':
      return `https://www.google.com/search?tbm=shop&q=${encoded}`;
    case 'temu':
      return `https://www.temu.com/br/search_result.html?search_key=${encoded}`;
    case 'casas_bahia':
      return `https://www.casasbahia.com.br/${encodeURIComponent(slug)}/b`;
    default:
      return `https://lista.mercadolivre.com.br/${encodeURIComponent(slug)}`;
  }
}

function formatSugestaoParaMarketplace(itemBase, marketplaceId, compativeis) {
  const listaComp = (Array.isArray(compativeis) && compativeis.length > 0)
    ? compativeis
    : SEGMENTOS_MARKETPLACES.geral;
  const mkIdFinal = listaComp.includes(marketplaceId) ? marketplaceId : listaComp[0];
  const mk = MARKETPLACES_CATALOG[mkIdFinal] || MARKETPLACES_CATALOG.mercadolivre;

  let preco = Number(Number(itemBase.preco || 49.9).toFixed(2));
  if (!Number.isFinite(preco) || preco <= 0) preco = 49.9;

  let precoCusto = Number((preco * mk.fatorCusto).toFixed(2));
  if (precoCusto >= preco) precoCusto = Number((preco * 0.65).toFixed(2));

  const lucroUnit = Number((preco - precoCusto).toFixed(2));
  const margemPct = Number(((lucroUnit / preco) * 100).toFixed(1));
  const potencialMes = Number((lucroUnit * mk.volumeMes).toFixed(2));

  const nome = String(itemBase.nome || '').trim();
  const termoLink = sanitizarTermoBuscaLink(itemBase.termoLink || nome, itemBase.categoria || '');
  const permalinkOrig = String(itemBase.permalinkOriginal || '');
  const linkPrincipal = buildMarketplaceUrl(mk.id, termoLink, permalinkOrig);

  const linksComparacao = listaComp
    .filter(cid => cid !== mk.id && MARKETPLACES_CATALOG[cid])
    .map(cid => {
      const cmk = MARKETPLACES_CATALOG[cid];
      return {
        id: cmk.id,
        nome: cmk.nome,
        sigla: cmk.sigla,
        cor: cmk.cor,
        url: buildMarketplaceUrl(cmk.id, termoLink, permalinkOrig)
      };
    });

  const segmento = itemBase.segmento || detectarSegmentoProduto(`${nome} ${itemBase.categoria || ''}`);

  return {
    nome: nome.length > 72 ? nome.slice(0, 69) + '...' : nome,
    categoria: itemBase.categoria || SEGMENTOS_LABELS[segmento] || 'Geral',
    segmento,
    segmentoLabel: SEGMENTOS_LABELS[segmento] || 'Varejo Geral',
    ean: itemBase.ean || '',
    preco,
    precoCusto,
    margemPct,
    potencialMes,
    imagem: itemBase.imagem || '',
    link: linkPrincipal,
    termoLink,
    origem: mk.nome,
    marketplaceId: mk.id,
    marketplaceNome: mk.nome,
    marketplaceCor: mk.cor,
    marketplacePerfil: mk.perfil,
    linksComparacao,
    motivo: itemBase.motivo || 'Tendência de alta demanda e ótima margem de lucro'
  };
}

function extrairPalavrasRelevantes(termo) {
  const stop = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'para', 'por', 'em', 'no', 'na', 'e', 'ou', 'um', 'uma', 'kit', 'mais', 'vendidos']);
  return normalizarTextoBusca(termo)
    .split(' ')
    .filter(w => w.length >= 3 && !stop.has(w));
}

function itemEhRelevanteParaBusca(nomeItem, termoBusca) {
  const palavras = extrairPalavrasRelevantes(termoBusca);
  if (palavras.length === 0) return true;
  const normNome = normalizarTextoBusca(nomeItem);
  return palavras.some(p => normNome.includes(p));
}

function estimarPrecoPorTermoAlimento(nome) {
  const t = normalizarTextoBusca(nome);
  if (t.includes('azeite')) return 44.90;
  if (t.includes('cerveja') || t.includes('pack') || t.includes('fardo')) return 59.90;
  if (t.includes('cafe')) return 21.90;
  if (t.includes('leite condensado')) return 7.90;
  if (t.includes('creme de leite')) return 4.90;
  if (t.includes('chocolate') || t.includes('achocolatado')) return 14.90;
  if (t.includes('refrigerante') || t.includes('suco')) return 9.90;
  if (t.includes('whey') || t.includes('suplemento')) return 119.90;
  return 16.90;
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 4000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { headers, signal: ctrl.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function buscarOpenFactsApi(baseUrl, termo, limite, segmentoEsperado, nomesExistentes, categoriaPadrao) {
  const encontrados = [];
  const url = `${baseUrl}/cgi/search.pl?search_terms=${encodeURIComponent(termo)}&search_simple=1&action=process&json=1&page_size=14`;
  const data = await fetchJsonWithTimeout(url, {
    'User-Agent': 'MVM-Estoque-PLM/2.0 (https://mvm-estoque.vercel.app)',
    Accept: 'application/json'
  }, 4500);

  if (!data || !Array.isArray(data.products)) return encontrados;

  const vistos = new Set();
  for (const p of data.products) {
    if (encontrados.length >= limite) break;
    let nomeBase = String(p.product_name_pt || p.product_name || '').trim();
    if (!nomeBase || nomeBase.length < 4) continue;
    const marca = String(p.brands || '').split(',')[0].trim();
    const qtdEmb = String(p.quantity || '').trim();

    let nomeFinal = nomeBase;
    if (marca && marca.length >= 2 && !normalizarTextoBusca(nomeFinal).includes(normalizarTextoBusca(marca))) {
      nomeFinal = `${nomeFinal} ${marca}`;
    }
    if (qtdEmb && qtdEmb.length <= 12 && !normalizarTextoBusca(nomeFinal).includes(normalizarTextoBusca(qtdEmb))) {
      nomeFinal = `${nomeFinal} ${qtdEmb}`;
    }

    const chaveNorm = normalizarTextoBusca(nomeFinal);
    if (!chaveNorm || vistos.has(chaveNorm) || nomesExistentes.has(nomeFinal.toLowerCase())) continue;
    if (!itemEhRelevanteParaBusca(nomeFinal, termo)) continue;

    vistos.add(chaveNorm);
    const preco = segmentoEsperado === 'alimentos_bebidas'
      ? estimarPrecoPorTermoAlimento(nomeFinal)
      : (segmentoEsperado === 'beleza_cosmeticos' ? 54.90 : 89.90);

    encontrados.push({
      nome: nomeFinal,
      termoLink: sanitizarTermoBuscaLink(nomeFinal, termo),
      categoria: categoriaPadrao,
      segmento: segmentoEsperado,
      ean: String(p.code || '').replace(/\D/g, ''),
      preco,
      imagem: p.image_front_small_url || p.image_url || '',
      permalinkOriginal: '',
      motivo: segmentoEsperado === 'alimentos_bebidas'
        ? 'Produto real validado (EAN-13) com alto giro no varejo'
        : 'Produto real validado com código EAN-13 no catálogo global'
    });
  }
  return encontrados;
}

function obterCatalogoCuradoPorTermo(termo, nichoManual) {
  const catLower = normalizarTextoBusca(termo);
  const termoCap = String(termo || 'Produto').trim().replace(/\b\w/g, l => l.toUpperCase());

  if (catLower.includes('leite condensado') || catLower.includes('laticinio') || catLower.includes('creme de leite')) {
    return [
      { nome: 'Leite Condensado Moça Nestlé Lata 395g', termoLink: 'Leite Condensado Moca 395g', preco: 8.90, ean: '7891000100103', segmento: 'alimentos_bebidas', motivo: 'Líder absoluto de giro em mercearia e confeitaria' },
      { nome: 'Leite Condensado Piracanjuba Integral TP 395g', termoLink: 'Leite Condensado Piracanjuba 395g', preco: 6.90, ean: '7898215151784', segmento: 'alimentos_bebidas', motivo: 'Excelente giro e margem competitiva no varejo' },
      { nome: 'Leite Condensado Italac Semidesnatado 395g', termoLink: 'Leite Condensado Italac 395g', preco: 6.49, ean: '7898080640611', segmento: 'alimentos_bebidas', motivo: 'Ótimo preço de entrada para alto volume' },
      { nome: 'Creme de Leite Nestlé Tradicional Caixinha 200g', termoLink: 'Creme de Leite Nestle 200g', preco: 4.50, ean: '7891000053508', segmento: 'alimentos_bebidas', motivo: 'Venda casada natural com leite condensado' },
      { nome: 'Leite Condensado Itambé Integral 395g', termoLink: 'Leite Condensado Itambe 395g', preco: 7.49, ean: '7896051111016', segmento: 'alimentos_bebidas', motivo: 'Marca tradicional com recompra frequente' }
    ];
  }
  if (catLower.includes('teclado')) {
    return [
      { nome: 'Teclado Mecânico Gamer Redragon Kumara Switch Blue RGB', termoLink: 'Teclado Mecanico Redragon Kumara', preco: 219.90, ean: '6950376750280', segmento: 'informatica_tech', motivo: 'Alta procura em periféricos gamer' },
      { nome: 'Teclado Sem Fio Logitech K380 Multi-Device Bluetooth', termoLink: 'Teclado Logitech K380', preco: 249.90, ean: '0097855115324', segmento: 'informatica_tech', motivo: 'Best-seller corporativo e home office' },
      { nome: 'Combo Teclado e Mouse Sem Fio Logitech MK235 ABNT2', termoLink: 'Combo Teclado Mouse Logitech MK235', preco: 169.90, ean: '0097855120083', segmento: 'informatica_tech', motivo: 'Giro rápido e ótima margem' },
      { nome: 'Teclado Gamer HyperX Alloy Core RGB Membrana ABNT2', termoLink: 'Teclado HyperX Alloy Core RGB', preco: 279.90, ean: '0740617278668', segmento: 'informatica_tech', motivo: 'Excelente ticket médio na categoria' },
      { nome: 'Teclado Mecânico Machenike K500 60% Switch Red', termoLink: 'Teclado Mecanico Machenike K500', preco: 199.90, ean: '', segmento: 'informatica_tech', motivo: 'Forte demanda em importados e gamers' },
      { nome: 'Teclado Logitech K120 USB ABNT2 Resistente a Respingos', termoLink: 'Teclado Logitech K120 USB', preco: 79.90, ean: '0097855065629', segmento: 'informatica_tech', motivo: 'Item de giro constante para escritórios' }
    ];
  }
  if (catLower.includes('mouse')) {
    return [
      { nome: 'Mouse Sem Fio Logitech M280 Preto', termoLink: 'Mouse Sem Fio Logitech M280', preco: 99.90, ean: '0097855109064', segmento: 'informatica_tech', motivo: 'Best-seller nacional em periféricos' },
      { nome: 'Mouse Gamer Logitech G203 Lightsync RGB', termoLink: 'Mouse Gamer Logitech G203', preco: 149.90, ean: '0097855157669', segmento: 'informatica_tech', motivo: 'Alta demanda e giro contínuo' },
      { nome: 'Mouse Gamer Redragon Cobra M711 Chroma', termoLink: 'Mouse Gamer Redragon Cobra M711', preco: 139.90, ean: '6950376771001', segmento: 'informatica_tech', motivo: 'Excelente margem em periféricos gamer' },
      { nome: 'Mouse Ergonômico Vertical Logitech Lift Sem Fio', termoLink: 'Mouse Vertical Logitech Lift', preco: 389.00, ean: '0097855172280', segmento: 'informatica_tech', motivo: 'Alto ticket médio para home office' },
      { nome: 'Mouse Gamer Sem Fio Attack Shark X3', termoLink: 'Mouse Attack Shark X3', preco: 219.90, ean: '', segmento: 'informatica_tech', motivo: 'Tendência em alta em importados' },
      { nome: 'Mousepad Gamer Speed Extra Grande 80x30cm', termoLink: 'Mousepad Gamer 80x30', preco: 49.90, ean: '', segmento: 'informatica_tech', motivo: 'Venda casada de alto giro' }
    ];
  }
  if (catLower.includes('monitor')) {
    return [
      { nome: 'Monitor Gamer LG UltraGear 24 Full HD 144Hz IPS', termoLink: 'Monitor LG UltraGear 24 144Hz', preco: 899.00, ean: '8806091982216', segmento: 'informatica_tech', motivo: 'Líder de faturamento em monitores' },
      { nome: 'Monitor Samsung T350 24 Full HD IPS 75Hz', termoLink: 'Monitor Samsung T350 24', preco: 649.00, ean: '8806090837388', segmento: 'informatica_tech', motivo: 'Alta procura corporativa' },
      { nome: 'Monitor Gamer AOC Hero 24 Full HD 144Hz 1ms', termoLink: 'Monitor AOC Hero 24 144Hz', preco: 849.00, ean: '7898620271114', segmento: 'informatica_tech', motivo: 'Excelente saída no varejo tech' },
      { nome: 'Suporte Articulado de Mesa ELG F80N para Monitor', termoLink: 'Suporte Monitor ELG F80N', preco: 189.90, ean: '7898378704224', segmento: 'moveis_escritorio', motivo: 'Complemento de alta margem' },
      { nome: 'Barra de Luz LED para Monitor Baseus i-Wok', termoLink: 'Barra Luz Monitor Baseus', preco: 159.90, ean: '', segmento: 'informatica_tech', motivo: 'Acessório tendência para setups' },
      { nome: 'Monitor Portátil Full HD 15.6 IPS USB-C', termoLink: 'Monitor Portatil 15.6 USB-C', preco: 599.00, ean: '', segmento: 'informatica_tech', motivo: 'Forte busca para trabalho remoto' }
    ];
  }
  if (catLower.includes('headset') || catLower.includes('fone') || catLower.includes('audio')) {
    return [
      { nome: 'Headset Gamer HyperX Cloud Stinger 2 Preto', termoLink: 'Headset HyperX Cloud Stinger 2', preco: 229.90, ean: '0196188996218', segmento: 'informatica_tech', motivo: 'Best-seller em áudio gamer' },
      { nome: 'Fone de Ouvido JBL Tune 520BT Bluetooth', termoLink: 'Fone JBL Tune 520BT', preco: 249.00, ean: '6925281969737', segmento: 'informatica_tech', motivo: 'Alta recompra e giro no varejo' },
      { nome: 'Fone Bluetooth Xiaomi Redmi Buds 4 Active', termoLink: 'Fone Redmi Buds 4 Active', preco: 139.90, ean: '6941812718940', segmento: 'informatica_tech', motivo: 'Ótimo custo-benefício em áudio' },
      { nome: 'Headset Logitech H390 USB', termoLink: 'Headset Logitech H390 USB', preco: 199.90, ean: '0097855052889', segmento: 'informatica_tech', motivo: 'Forte demanda corporativa' },
      { nome: 'Fone Bluetooth QCY T13 ANC', termoLink: 'Fone Bluetooth QCY T13 ANC', preco: 169.90, ean: '', segmento: 'informatica_tech', motivo: 'Campeão de custo-benefício' },
      { nome: 'Caixa de Som Bluetooth JBL Go 4 Portátil', termoLink: 'Caixa de Som JBL Go 4', preco: 269.00, ean: '', segmento: 'informatica_tech', motivo: 'Alta saída recorrente' }
    ];
  }
  if (catLower.includes('cadeira')) {
    return [
      { nome: 'Cadeira de Escritório Ergonômica Presidente Tela Mesh', termoLink: 'Cadeira Escritorio Ergonomica Mesh', preco: 599.00, ean: '', segmento: 'moveis_escritorio', motivo: 'Alta demanda contínua em escritório' },
      { nome: 'Cadeira Gamer ThunderX3 TGC12', termoLink: 'Cadeira Gamer ThunderX3 TGC12', preco: 1099.00, ean: '', segmento: 'moveis_escritorio', motivo: 'Alto ticket médio na categoria' },
      { nome: 'Cadeira Executiva Giratória NR17 Apoio Lombar', termoLink: 'Cadeira Giratoria NR17 Lombar', preco: 489.00, ean: '', segmento: 'moveis_escritorio', motivo: 'Excelente margem para empresas' },
      { nome: 'Apoio Ergonômico para Pés Escritório', termoLink: 'Apoio Ergonomico Pes Escritorio', preco: 79.90, ean: '', segmento: 'moveis_escritorio', motivo: 'Venda casada ideal com cadeiras' },
      { nome: 'Almofada Lombar Ortopédica Viscoelástica', termoLink: 'Almofada Lombar Ortopedica', preco: 89.90, ean: '', segmento: 'moveis_escritorio', motivo: 'Complemento de alto giro' }
    ];
  }
  if (catLower.includes('roupa') || catLower.includes('moda') || catLower.includes('camiseta') || catLower.includes('vestido') || catLower.includes('tenis')) {
    return [
      { nome: 'Kit 3 Camisetas Básicas Algodão Unissex', termoLink: 'Kit 3 Camisetas Basicas Algodao', preco: 119.90, ean: '', segmento: 'moda_vestuario', motivo: 'Alta recorrência e giro em moda' },
      { nome: 'Jaqueta Corta-Vento Impermeável com Capuz', termoLink: 'Jaqueta Corta Vento Impermeavel', preco: 149.90, ean: '', segmento: 'moda_vestuario', motivo: 'Ótima margem em vestuário' },
      { nome: 'Calça Jogger Sarja Elastano', termoLink: 'Calca Jogger Sarja Elastano', preco: 129.90, ean: '', segmento: 'moda_vestuario', motivo: 'Tendência de alta busca' },
      { nome: 'Tênis Casual Esportivo Leve', termoLink: 'Tenis Casual Esportivo', preco: 189.90, ean: '', segmento: 'moda_vestuario', motivo: 'Ticket médio elevado em calçados' },
      { nome: 'Bolsa Transversal Tiracolo Minimalista', termoLink: 'Bolsa Transversal Tiracolo', preco: 94.90, ean: '', segmento: 'moda_vestuario', motivo: 'Alta margem em acessórios' },
      { nome: 'Conjunto Moletom Flanelado Unissex', termoLink: 'Conjunto Moletom Flanelado', preco: 179.90, ean: '', segmento: 'moda_vestuario', motivo: 'Best-seller sazonal' }
    ];
  }
  if (catLower.includes('casa') || catLower.includes('cozinha') || catLower.includes('decora')) {
    return [
      { nome: 'Fritadeira Elétrica Air Fryer Mondial 4L', termoLink: 'Air Fryer Mondial 4L', preco: 349.90, ean: '', segmento: 'casa_cozinha', motivo: 'Líder de vendas em eletroportáteis' },
      { nome: 'Kit 10 Potes Herméticos Organizadores', termoLink: 'Kit Potes Hermeticos Organizadores', preco: 129.90, ean: '', segmento: 'casa_cozinha', motivo: 'Giro altíssimo em utilidades domésticas' },
      { nome: 'Cafeteira Elétrica Mondial Pratic 20 Xícaras', termoLink: 'Cafeteira Mondial Pratic 20 Xicaras', preco: 139.90, ean: '7898490160495', segmento: 'casa_cozinha', motivo: 'Alta procura em cozinha' },
      { nome: 'Luminária de Mesa LED Touch Recarregável', termoLink: 'Luminaria Mesa LED Touch', preco: 79.90, ean: '', segmento: 'casa_cozinha', motivo: 'Excelente margem em iluminação' },
      { nome: 'Aspirador de Pó Vertical 2 em 1 1200W', termoLink: 'Aspirador Po Vertical 1200W', preco: 219.90, ean: '', segmento: 'casa_cozinha', motivo: 'Forte demanda residencial' },
      { nome: 'Jogo de Panelas Antiaderente 5 Peças', termoLink: 'Jogo Panelas Antiaderente 5 Pecas', preco: 289.90, ean: '', segmento: 'casa_cozinha', motivo: 'Ticket médio forte em cozinha' }
    ];
  }
  if (catLower.includes('notebook') || catLower.includes('laptop')) {
    return [
      { nome: 'Notebook Lenovo IdeaPad 1i Core i5 8GB 256GB SSD', termoLink: 'Notebook Lenovo IdeaPad i5 8GB', preco: 2699.00, ean: '', segmento: 'informatica_tech', motivo: 'Alto faturamento em notebooks' },
      { nome: 'Notebook Acer Aspire 5 Ryzen 5 8GB 512GB SSD', termoLink: 'Notebook Acer Aspire 5 Ryzen 5', preco: 2899.00, ean: '', segmento: 'informatica_tech', motivo: 'Líder de buscas na categoria' },
      { nome: 'Suporte Dobrável para Notebook Alumínio', termoLink: 'Suporte Notebook Aluminio Dobravel', preco: 59.90, ean: '', segmento: 'informatica_tech', motivo: 'Acessório de altíssima margem' },
      { nome: 'Mochila Executiva Impermeável para Notebook 15.6', termoLink: 'Mochila Notebook 15.6 Impermeavel', preco: 149.90, ean: '', segmento: 'moda_vestuario', motivo: 'Complemento ideal para notebooks' },
      { nome: 'Hub USB-C 7 em 1 HDMI 4K Alumínio', termoLink: 'Hub USB-C 7 em 1 HDMI', preco: 119.90, ean: '', segmento: 'informatica_tech', motivo: 'Alta procura corporativa' }
    ];
  }
  if (catLower.includes('ssd') || catLower.includes('memoria') || catLower.includes('ram') || catLower.includes('hd')) {
    return [
      { nome: 'SSD Kingston NV2 1TB NVMe M.2', termoLink: 'SSD Kingston NV2 1TB NVMe', preco: 429.90, ean: '0740617329919', segmento: 'informatica_tech', motivo: 'Campeão de vendas em armazenamento' },
      { nome: 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', termoLink: 'Memoria Kingston Fury Beast 16GB DDR4', preco: 259.90, ean: '0740617319866', segmento: 'informatica_tech', motivo: 'Alta procura contínua em upgrades' },
      { nome: 'SSD Crucial BX500 480GB SATA III', termoLink: 'SSD Crucial BX500 480GB', preco: 239.90, ean: '0649528788689', segmento: 'informatica_tech', motivo: 'Giro rápido em manutenção' },
      { nome: 'HD Externo Portátil Seagate Expansion 2TB', termoLink: 'HD Externo Seagate 2TB', preco: 479.00, ean: '0763649160589', segmento: 'informatica_tech', motivo: 'Boa margem em backup' },
      { nome: 'Pen Drive SanDisk Ultra Flair 128GB USB 3.0', termoLink: 'Pen Drive SanDisk 128GB', preco: 69.90, ean: '', segmento: 'informatica_tech', motivo: 'Recorrência elevada' }
    ];
  }
  if (catLower.includes('celular') || catLower.includes('smartphone') || catLower.includes('carregador')) {
    return [
      { nome: 'Smartphone Samsung Galaxy A55 5G 128GB', termoLink: 'Samsung Galaxy A55 5G 128GB', preco: 1899.00, ean: '', segmento: 'informatica_tech', motivo: 'Top vendas nacional em smartphones' },
      { nome: 'Power Bank Anker 10000mAh Carregamento Rápido', termoLink: 'Power Bank Anker 10000mAh', preco: 179.90, ean: '', segmento: 'informatica_tech', motivo: 'Alta margem em acessórios' },
      { nome: 'Carregador Parede Samsung USB-C 25W Turbo', termoLink: 'Carregador Samsung USB-C 25W', preco: 89.90, ean: '', segmento: 'informatica_tech', motivo: 'Giro diário elevado' },
      { nome: 'Cabo USB-C Reforçado Nylon 2 Metros', termoLink: 'Cabo USB-C Nylon 2 Metros', preco: 44.90, ean: '', segmento: 'informatica_tech', motivo: 'Recorrência e margem acima de 50%' },
      { nome: 'Suporte Veicular Magnético 360 para Celular', termoLink: 'Suporte Veicular Magnetico Celular', preco: 49.90, ean: '', segmento: 'informatica_tech', motivo: 'Item de impulso muito procurado' }
    ];
  }
  if (catLower.includes('bebida') || catLower.includes('aliment') || catLower.includes('cafe') || catLower.includes('cerveja')) {
    return [
      { nome: 'Refrigerante Guaraná Antarctica 2L', termoLink: 'Refrigerante Guarana Antarctica 2L', preco: 9.90, ean: '7891991010856', segmento: 'alimentos_bebidas', motivo: 'Alta sinergia com seu mix de bebidas' },
      { nome: 'Cerveja Heineken Long Neck 330ml Pack 6un', termoLink: 'Cerveja Heineken Long Neck 330ml', preco: 42.90, ean: '7896045506026', segmento: 'alimentos_bebidas', motivo: 'Líder de giro e faturamento em bebidas' },
      { nome: 'Café Torrado e Moído Melitta Tradicional 500g', termoLink: 'Cafe Melitta Tradicional 500g', preco: 21.90, ean: '7891021001949', segmento: 'alimentos_bebidas', motivo: 'Recorrência mensal alta' },
      { nome: 'Isotônico Gatorade 500ml Kit 6 Unidades', termoLink: 'Isotonico Gatorade 500ml', preco: 34.90, ean: '7892840812423', segmento: 'alimentos_bebidas', motivo: 'Margem saudável em bebidas' },
      { nome: 'Azeite de Oliva Extra Virgem Gallo 500ml', termoLink: 'Azeite Gallo Extra Virgem 500ml', preco: 44.90, ean: '', segmento: 'alimentos_bebidas', motivo: 'Alta procura em mercearia' },
      { nome: 'Cápsulas Nescafé Dolce Gusto Espresso 16un', termoLink: 'Capsulas Dolce Gusto Espresso', preco: 32.90, ean: '', segmento: 'alimentos_bebidas', motivo: 'Recompra frequente' }
    ];
  }
  if (catLower.includes('inform') || catLower.includes('eletr') || catLower.includes('pc') || catLower.includes('computador')) {
    return [
      { nome: 'Headset Gamer HyperX Cloud Stinger 2', termoLink: 'Headset HyperX Cloud Stinger 2', preco: 229.90, ean: '0196188996218', segmento: 'informatica_tech', motivo: 'Complemento ideal para informática' },
      { nome: 'Monitor Gamer LG UltraGear 24 Full HD 144Hz', termoLink: 'Monitor LG UltraGear 24 144Hz', preco: 899.00, ean: '8806091982216', segmento: 'informatica_tech', motivo: 'Alto ticket médio na categoria' },
      { nome: 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', termoLink: 'Memoria Kingston Fury Beast 16GB DDR4', preco: 259.90, ean: '0740617319866', segmento: 'informatica_tech', motivo: 'Alta procura e giro contínuo' },
      { nome: 'Webcam Full HD Logitech C920s Pro', termoLink: 'Webcam Logitech C920s', preco: 389.00, ean: '0097855148759', segmento: 'informatica_tech', motivo: 'Excelente margem em periféricos' },
      { nome: 'SSD Kingston NV2 1TB NVMe M.2', termoLink: 'SSD Kingston NV2 1TB NVMe', preco: 429.90, ean: '0740617329919', segmento: 'informatica_tech', motivo: 'Best-seller nacional em informática' },
      { nome: 'Hub USB-C 7 em 1 HDMI 4K Alumínio', termoLink: 'Hub USB-C 7 em 1 HDMI', preco: 119.90, ean: '', segmento: 'informatica_tech', motivo: 'Acessório versátil de alta margem' }
    ];
  }
  if (catLower.includes('cosm') || catLower.includes('perfum') || catLower.includes('beleza') || catLower.includes('pele') || catLower.includes('protetor')) {
    return [
      { nome: 'Sérum Facial Principia Vitamina C 10% 30ml', termoLink: 'Serum Principia Vitamina C 10%', preco: 59.90, ean: '7898693310025', segmento: 'beleza_cosmeticos', motivo: 'Top vendas nacional em skincare' },
      { nome: 'Água Micelar LOréal Paris 400ml', termoLink: 'Agua Micelar Loreal 400ml', preco: 44.90, ean: '7899706150910', segmento: 'beleza_cosmeticos', motivo: 'Sinergia direta com catálogo de beleza' },
      { nome: 'Loção Hidratante Corporal CeraVe 473ml', termoLink: 'Hidratante CeraVe 473ml', preco: 89.90, ean: '3337875597210', segmento: 'beleza_cosmeticos', motivo: 'Alta recompra e margem' },
      { nome: 'Protetor Solar La Roche-Posay Anthelios FPS 60', termoLink: 'Protetor Solar La Roche Anthelios FPS 60', preco: 94.90, ean: '3337875709330', segmento: 'beleza_cosmeticos', motivo: 'Forte demanda recorrente' },
      { nome: 'Escova Secadora Britânia Soft 1200W', termoLink: 'Escova Secadora Britania 1200W', preco: 149.90, ean: '', segmento: 'beleza_cosmeticos', motivo: 'Campeã de buscas em beleza' }
    ];
  }
  if (nichoManual) {
    const segManual = detectarSegmentoProduto(nichoManual);
    const termoLimpo = sanitizarTermoBuscaLink(nichoManual);
    return [
      { nome: `${termoCap} (Pesquisa Direta — Linha Principal)`, termoLink: termoLimpo, preco: 89.90, ean: '', segmento: segManual, motivo: `Busca direta nos marketplaces compatíveis com ${SEGMENTOS_LABELS[segManual]}` },
      { nome: `${termoCap} — Opção Kit / Combo`, termoLink: `kit ${termoLimpo}`, preco: 149.90, ean: '', segmento: segManual, motivo: `Combo para elevar ticket médio em ${termoCap}` },
      { nome: `${termoCap} — Linha Profissional`, termoLink: `${termoLimpo} profissional`, preco: 199.90, ean: '', segmento: segManual, motivo: `Modelo de maior margem para ${termoCap}` },
      { nome: `${termoCap} — Opção Atacado / Revenda`, termoLink: `${termoLimpo} atacado`, preco: 129.90, ean: '', segmento: segManual, motivo: `Ideal para reposição de estoque em ${termoCap}` }
    ];
  }
  return [
    { nome: 'Mouse Sem Fio Logitech M280 Preto', termoLink: 'Mouse Sem Fio Logitech M280', preco: 99.90, ean: '0097855109064', segmento: 'informatica_tech', motivo: 'Best-seller nacional com excelente margem' },
    { nome: 'SSD Kingston NV2 1TB NVMe M.2', termoLink: 'SSD Kingston NV2 1TB NVMe', preco: 429.90, ean: '0740617329919', segmento: 'informatica_tech', motivo: 'Campeão de vendas em informática' },
    { nome: 'Café Torrado e Moído Melitta Tradicional 500g', termoLink: 'Cafe Melitta Tradicional 500g', preco: 21.90, ean: '7891021001949', segmento: 'alimentos_bebidas', motivo: 'Recorrência mensal garantida' },
    { nome: 'Sérum Facial Principia Vitamina C 10% 30ml', termoLink: 'Serum Principia Vitamina C 10%', preco: 59.90, ean: '7898693310025', segmento: 'beleza_cosmeticos', motivo: 'Alta demanda e recorrência em beleza' },
    { nome: 'Fone Bluetooth Xiaomi Redmi Buds 4 Active', termoLink: 'Fone Redmi Buds 4 Active', preco: 139.90, ean: '6941812718940', segmento: 'informatica_tech', motivo: 'Campeão de vendas em eletrônicos' },
    { nome: 'Fritadeira Elétrica Air Fryer Mondial 4L', termoLink: 'Air Fryer Mondial 4L', preco: 349.90, ean: '', segmento: 'casa_cozinha', motivo: 'Alta procura em casa e cozinha' }
  ];
}

async function handleSugestoesProdutos(query, db, session) {
  if (!session.usuarioLogado) {
    return { statusCode: 401, json: { sucesso: false, mensagem: 'Não autorizado.' } };
  }
  const uid = Number(session.idUsuario) || 1;
  const prods = db.produtos.filter(p => Number(p.idUsuario) === uid);
  const forns = db.fornecedores.filter(f => Number(f.idUsuario) === uid);
  const movs = db.movimentos.filter(m => Number(m.idUsuario) === uid && m.tipoMovimento === 'SAIDA' && !m.dataDevolucao);

  // Analisa perfil do usuário: categorias com mais produtos e mais vendas
  const scoreCategorias = new Map();
  prods.forEach(p => {
    const cat = String(p.categoria || '').trim();
    if (cat) scoreCategorias.set(cat, (scoreCategorias.get(cat) || 0) + 1);
  });
  movs.forEach(m => {
    const p = prods.find(x => x.idProduto === Number(m.idProduto));
    if (p && p.categoria) {
      const cat = String(p.categoria).trim();
      scoreCategorias.set(cat, (scoreCategorias.get(cat) || 0) + 3);
    }
  });
  forns.forEach(f => {
    const seg = String(f.segmento || '').trim();
    if (seg) scoreCategorias.set(seg, (scoreCategorias.get(seg) || 0) + 1);
  });

  const topCategorias = Array.from(scoreCategorias.entries())
    .sort((a, b) => b[1] - a[1])
    .map(e => e[0])
    .slice(0, 2);

  const nichoManual = String(query.nicho || '').trim();
  const mkRaw = String(query.marketplace || 'todos').trim().toLowerCase();
  const marketplaceReq = (mkRaw !== 'todos' && MARKETPLACES_CATALOG[mkRaw]) ? mkRaw : 'todos';
  const termosConsulta = nichoManual
    ? [nichoManual]
    : (topCategorias.length > 0 ? topCategorias : ['Informatica']);
  const perfilExibicao = nichoManual || (topCategorias.length > 0 ? topCategorias.join(' • ') : 'Varejo Geral');
  const nomesExistentes = new Set(prods.map(p => String(p.nomeProduto || '').toLowerCase()));

  const itensColetados = [];
  const fontesUsadas = new Set();
  const limiteResultados = marketplaceReq === 'todos' ? 8 : 6;
  const meliToken = String(process.env.MELI_ACCESS_TOKEN || '').trim();

  // 1. Tenta APIs públicas reais para cada termo/categoria separadamente (evita concatenar categorias distintas!)
  for (const termoAtual of termosConsulta) {
    if (itensColetados.length >= limiteResultados) break;
    const segmentoTermo = detectarSegmentoProduto(termoAtual);
    const metaPorTermo = termosConsulta.length > 1 ? Math.ceil(limiteResultados / termosConsulta.length) : limiteResultados;
    let coletadosNesteTermo = 0;

    // 1a. Mercado Livre Brasil API (ao vivo, com suporte a token OAuth opcional)
    const mlHeaders = {
      'User-Agent': 'MVM-Estoque-PLM/2.0',
      Accept: 'application/json',
      ...(meliToken ? { Authorization: `Bearer ${meliToken}` } : {})
    };
    const mlData = await fetchJsonWithTimeout(
      `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(termoAtual)}&limit=10`,
      mlHeaders,
      3500
    );
    if (mlData && Array.isArray(mlData.results) && mlData.results.length > 0) {
      for (const item of mlData.results) {
        if (coletadosNesteTermo >= metaPorTermo || itensColetados.length >= limiteResultados) break;
        const titulo = String(item.title || '').trim();
        if (!titulo || nomesExistentes.has(titulo.toLowerCase())) continue;
        if (!itemEhRelevanteParaBusca(titulo, termoAtual)) continue;
        const segItem = detectarSegmentoProduto(`${titulo} ${termoAtual}`);
        itensColetados.push({
          nome: titulo,
          termoLink: sanitizarTermoBuscaLink(titulo, termoAtual),
          categoria: termoAtual,
          segmento: segItem,
          ean: '',
          preco: Number(Number(item.price || 49.9).toFixed(2)),
          imagem: String(item.thumbnail || '').replace('http://', 'https://'),
          permalinkOriginal: String(item.permalink || ''),
          motivo: `Anúncio real ao vivo compatível com ${termoAtual}`
        });
        coletadosNesteTermo++;
        fontesUsadas.add('Mercado Livre Brasil API');
      }
    }

    // 1b. Open Food Facts Brasil API — SOMENTE para Alimentos & Bebidas!
    if (coletadosNesteTermo < metaPorTermo && segmentoTermo === 'alimentos_bebidas') {
      const offItens = await buscarOpenFactsApi(
        'https://br.openfoodfacts.org',
        termoAtual,
        metaPorTermo - coletadosNesteTermo,
        'alimentos_bebidas',
        nomesExistentes,
        nichoManual ? 'Alimentos & Bebidas' : termoAtual
      );
      for (const oi of offItens) {
        if (itensColetados.length >= limiteResultados) break;
        itensColetados.push(oi);
        coletadosNesteTermo++;
        fontesUsadas.add('Open Food Facts Brasil API');
      }
    }

    // 1c. Open Beauty Facts Brasil API — SOMENTE para Beleza & Cosméticos!
    if (coletadosNesteTermo < metaPorTermo && segmentoTermo === 'beleza_cosmeticos') {
      const obfItens = await buscarOpenFactsApi(
        'https://br.openbeautyfacts.org',
        termoAtual,
        metaPorTermo - coletadosNesteTermo,
        'beleza_cosmeticos',
        nomesExistentes,
        nichoManual ? 'Beleza & Cosméticos' : termoAtual
      );
      for (const bi of obfItens) {
        if (itensColetados.length >= limiteResultados) break;
        itensColetados.push(bi);
        coletadosNesteTermo++;
        fontesUsadas.add('Open Beauty Facts Brasil API');
      }
    }

    // 1d. Fallback curado com produtos reais de alta demanda no Brasil para o segmento
    if (coletadosNesteTermo < metaPorTermo) {
      const curados = obterCatalogoCuradoPorTermo(termoAtual, nichoManual);
      const nomesJaColetados = new Set(itensColetados.map(x => normalizarTextoBusca(x.nome)));
      for (const c of curados) {
        if (coletadosNesteTermo >= metaPorTermo || itensColetados.length >= limiteResultados) break;
        if (nomesExistentes.has(c.nome.toLowerCase()) || nomesJaColetados.has(normalizarTextoBusca(c.nome))) continue;
        itensColetados.push({
          nome: c.nome,
          termoLink: c.termoLink || sanitizarTermoBuscaLink(c.nome, termoAtual),
          categoria: nichoManual || termoAtual,
          segmento: c.segmento || segmentoTermo,
          ean: c.ean || '',
          preco: c.preco,
          imagem: '',
          permalinkOriginal: '',
          motivo: c.motivo
        });
        nomesJaColetados.add(normalizarTextoBusca(c.nome));
        coletadosNesteTermo++;
        fontesUsadas.add('Catálogo Verificado MVM');
      }
    }
  }

  // 2. Mapeia cada item APENAS para marketplaces realmente compatíveis com o seu segmento!
  let avisoCompatibilidade = '';
  const segmentosIncompativeis = new Set();
  const sugestoes = itensColetados.map((itemBase, idx) => {
    const seg = itemBase.segmento || detectarSegmentoProduto(`${itemBase.nome} ${itemBase.categoria || ''}`);
    const compativeis = SEGMENTOS_MARKETPLACES[seg] || SEGMENTOS_MARKETPLACES.geral;
    let mkEscolhido;
    if (marketplaceReq === 'todos') {
      mkEscolhido = compativeis[idx % compativeis.length];
    } else if (compativeis.includes(marketplaceReq)) {
      mkEscolhido = marketplaceReq;
    } else {
      segmentosIncompativeis.add(SEGMENTOS_LABELS[seg] || 'este segmento');
      mkEscolhido = compativeis[idx % compativeis.length];
    }
    return formatSugestaoParaMarketplace(itemBase, mkEscolhido, compativeis);
  });

  if (marketplaceReq !== 'todos' && segmentosIncompativeis.size > 0) {
    const mkNomeSel = MARKETPLACES_CATALOG[marketplaceReq].nome;
    const mkPerfilSel = MARKETPLACES_CATALOG[marketplaceReq].perfil;
    const segsTxt = Array.from(segmentosIncompativeis).join(', ');
    avisoCompatibilidade = `${mkNomeSel} (${mkPerfilSel}) não comercializa itens de ${segsTxt}. Para evitar links sem resultados, exibimos apenas marketplaces compatíveis com estes produtos.`;
  }

  const fonteBase = fontesUsadas.size > 0 ? Array.from(fontesUsadas).join(' + ') : 'Catálogo Verificado MVM';
  const fonteFinal = (marketplaceReq === 'todos' || avisoCompatibilidade)
    ? `${fonteBase} • Marketplaces Compatíveis`
    : `${fonteBase} → ${MARKETPLACES_CATALOG[marketplaceReq].nome}`;

  return {
    json: {
      sucesso: true,
      perfil_nicho: perfilExibicao,
      categorias: topCategorias,
      marketplace_selecionado: marketplaceReq,
      aviso_compatibilidade: avisoCompatibilidade,
      marketplaces: Object.values(MARKETPLACES_CATALOG),
      fonte: fonteFinal,
      sugestoes
    }
  };
}

module.exports = { handleExportacao, handleConsultaEan, handleDispararAlerta, handleSugestoesProdutos };
