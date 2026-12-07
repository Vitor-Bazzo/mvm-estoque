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

function slugifyMarketplaceTerm(nomeProduto) {
  const slug = String(nomeProduto || 'produto')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-');
  return slug || 'produto';
}

function buildMarketplaceUrl(marketplaceId, nomeProduto, permalinkOriginal = '') {
  const nomeLimpo = String(nomeProduto || 'produto').trim() || 'produto';
  const encoded = encodeURIComponent(nomeLimpo);
  const slug = slugifyMarketplaceTerm(nomeLimpo);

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

function formatSugestaoParaMarketplace(itemBase, marketplaceId) {
  const mk = MARKETPLACES_CATALOG[marketplaceId] || MARKETPLACES_CATALOG.mercadolivre;
  let preco = Number(Number(itemBase.preco || 49.9).toFixed(2));
  if (!Number.isFinite(preco) || preco <= 0) preco = 49.9;

  let precoCusto = Number((preco * mk.fatorCusto).toFixed(2));
  if (precoCusto >= preco) precoCusto = Number((preco * 0.65).toFixed(2));

  const lucroUnit = Number((preco - precoCusto).toFixed(2));
  const margemPct = Number(((lucroUnit / preco) * 100).toFixed(1));
  const potencialMes = Number((lucroUnit * mk.volumeMes).toFixed(2));

  const nome = String(itemBase.nome || '').trim();
  const permalinkOrig = String(itemBase.permalinkOriginal || '');
  const linkPrincipal = buildMarketplaceUrl(mk.id, nome, permalinkOrig);

  const linksComparacao = Object.values(MARKETPLACES_CATALOG)
    .filter(cmk => cmk.id !== mk.id)
    .map(cmk => ({
      id: cmk.id,
      nome: cmk.nome,
      sigla: cmk.sigla,
      cor: cmk.cor,
      url: buildMarketplaceUrl(cmk.id, nome, permalinkOrig)
    }));

  return {
    nome: nome.length > 72 ? nome.slice(0, 69) + '...' : nome,
    categoria: itemBase.categoria || 'Geral',
    ean: itemBase.ean || '',
    preco,
    precoCusto,
    margemPct,
    potencialMes,
    imagem: itemBase.imagem || '',
    link: linkPrincipal,
    origem: mk.nome,
    marketplaceId: mk.id,
    marketplaceNome: mk.nome,
    marketplaceCor: mk.cor,
    marketplacePerfil: mk.perfil,
    linksComparacao,
    motivo: itemBase.motivo || 'Tendência de alta demanda e ótima margem de lucro'
  };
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
  const termoBusca = nichoManual || (topCategorias.length > 0 ? topCategorias.join(' ') : 'eletronicos bebidas mais vendidos');
  const nomesExistentes = new Set(prods.map(p => String(p.nomeProduto || '').toLowerCase()));

  const itensColetados = [];
  let fonteBase = 'Mercado Livre Brasil API';
  const limiteResultados = marketplaceReq === 'todos' ? 8 : 6;

  // 1. Busca em tempo real na API pública do Mercado Livre Brasil
  try {
    const resp = await fetch(`https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(termoBusca)}&limit=12`, {
      headers: { 'User-Agent': 'MVM-Estoque-PLM/1.0', Accept: 'application/json' }
    });
    if (resp.ok) {
      const data = await resp.json();
      for (const item of (data.results || [])) {
        if (itensColetados.length >= limiteResultados) break;
        const titulo = String(item.title || '').trim();
        if (!titulo || nomesExistentes.has(titulo.toLowerCase())) continue;
        itensColetados.push({
          nome: titulo,
          categoria: topCategorias[0] || nichoManual || 'Geral',
          ean: '',
          preco: Number(Number(item.price || 49.9).toFixed(2)),
          imagem: String(item.thumbnail || '').replace('http://', 'https://'),
          permalinkOriginal: String(item.permalink || ''),
          motivo: topCategorias.length > 0
            ? `Alta sinergia com seu perfil (${topCategorias.join(' / ')})`
            : 'Tendência de alta demanda e ótima margem de lucro'
        });
      }
    }
  } catch (e) {
    // Segue para fallback Open Food Facts
  }

  // 2. Fallback / Complemento Open Food Facts
  if (itensColetados.length === 0) {
    fonteBase = 'Open Food Facts Global API';
    try {
      const resp2 = await fetch(`https://br.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(termoBusca)}&search_simple=1&action=process&json=1&page_size=10`, {
        headers: { 'User-Agent': 'MVM-Estoque-PLM/1.0', Accept: 'application/json' }
      });
      if (resp2.ok) {
        const d2 = await resp2.json();
        for (const p of (d2.products || [])) {
          if (itensColetados.length >= limiteResultados) break;
          const nome = String(p.product_name_pt || p.product_name || '').trim();
          if (!nome || nomesExistentes.has(nome.toLowerCase())) continue;
          itensColetados.push({
            nome,
            categoria: topCategorias[0] || nichoManual || 'Alimentos & Bebidas',
            ean: String(p.code || ''),
            preco: 24.90,
            imagem: p.image_front_small_url || p.image_url || '',
            permalinkOriginal: '',
            motivo: 'Produto real com EAN-13 validado e alto giro no varejo'
          });
        }
      }
    } catch (e2) {
      // fallback offline se a rede estiver restrita
    }
  }

  // 3. Fallback inteligente com produtos reais de alta demanda por nicho
  if (itensColetados.length === 0) {
    fonteBase = 'Inteligência de Mercado MVM';
    const catRef = nichoManual || topCategorias[0] || 'Geral';
    const catLower = catRef
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const termoCap = catRef.replace(/\b\w/g, l => l.toUpperCase());
    let catalogoMercado = [];

    if (catLower.includes('teclado')) {
      catalogoMercado = [
        { nome: 'Teclado Mecânico Gamer Redragon Kumara Switch Blue RGB', preco: 219.90, ean: '6950376750280', motivo: `Alta procura em ${catRef}` },
        { nome: 'Teclado Sem Fio Logitech K380 Multi-Device Bluetooth', preco: 249.90, ean: '0097855115324', motivo: `Best-seller corporativo para ${catRef}` },
        { nome: 'Combo Teclado e Mouse Sem Fio Logitech MK235 ABNT2', preco: 169.90, ean: '0097855120083', motivo: `Giro rápido e ótima margem em ${catRef}` },
        { nome: 'Teclado Gamer HyperX Alloy Core RGB Membrana ABNT2', preco: 279.90, ean: '0740617278668', motivo: `Excelente ticket médio para ${catRef}` },
        { nome: 'Teclado Mecânico Compacto 60% Machenike K500 Switch Red', preco: 199.90, ean: '', motivo: `Forte demanda em importados e gamers para ${catRef}` },
        { nome: 'Teclado Bluetooth Dobrável Portátil para Tablet e Celular', preco: 129.90, ean: '', motivo: `Acessório de alta margem em ${catRef}` }
      ];
    } else if (catLower.includes('mouse')) {
      catalogoMercado = [
        { nome: 'Mouse Sem Fio Logitech M280 Preto Conforto', preco: 99.90, ean: '0097855109064', motivo: `Best-seller nacional em ${catRef}` },
        { nome: 'Mouse Gamer Logitech G203 Lightsync RGB 8000 DPI', preco: 149.90, ean: '0097855157669', motivo: `Alta demanda e giro contínuo em ${catRef}` },
        { nome: 'Mouse Gamer Redragon Cobra M711 Chroma 10000 DPI', preco: 139.90, ean: '6950376771001', motivo: `Excelente margem para ampliar ${catRef}` },
        { nome: 'Mouse Ergonômico Vertical Logitech Lift Sem Fio', preco: 389.00, ean: '0097855172280', motivo: `Alto ticket médio para ${catRef}` },
        { nome: 'Mouse Gamer Sem Fio Attack Shark X3 Ultraleve 26000 DPI', preco: 219.90, ean: '', motivo: `Tendência viral em importados para ${catRef}` },
        { nome: 'Mousepad Gamer Speed Extra Grande 80x30cm Base Emborrachada', preco: 49.90, ean: '', motivo: `Venda casada de alto giro em ${catRef}` }
      ];
    } else if (catLower.includes('monitor')) {
      catalogoMercado = [
        { nome: 'Monitor Gamer LG UltraGear 24 Full HD 144Hz IPS', preco: 899.00, ean: '8806091982216', motivo: `Líder de faturamento em ${catRef}` },
        { nome: 'Monitor Samsung T350 24 Full HD IPS HDMI 75Hz', preco: 649.00, ean: '8806090837388', motivo: `Alta procura corporativa em ${catRef}` },
        { nome: 'Monitor Gamer AOC Hero 24 Full HD 144Hz 1ms', preco: 849.00, ean: '7898620271114', motivo: `Excelente saída em ${catRef}` },
        { nome: 'Suporte Articulado de Mesa ELG F80N para Monitor', preco: 189.90, ean: '7898378704224', motivo: `Complemento de alta margem para ${catRef}` },
        { nome: 'Barra de Luz LED para Monitor Baseus i-Wok USB', preco: 159.90, ean: '', motivo: `Acessório tendência para ${catRef}` },
        { nome: 'Monitor Portátil Full HD 15.6 IPS USB-C HDMI', preco: 599.00, ean: '', motivo: `Forte busca para home office em ${catRef}` }
      ];
    } else if (catLower.includes('headset') || catLower.includes('fone') || catLower.includes('audio')) {
      catalogoMercado = [
        { nome: 'Headset Gamer HyperX Cloud Stinger 2 Preto', preco: 229.90, ean: '0196188996218', motivo: `Best-seller em ${catRef}` },
        { nome: 'Fone de Ouvido JBL Tune 520BT Bluetooth Sem Fio', preco: 249.00, ean: '6925281969737', motivo: `Alta recompra e giro em ${catRef}` },
        { nome: 'Fone Bluetooth Xiaomi Redmi Buds 4 Active Preto', preco: 139.90, ean: '6941812718940', motivo: `Ótimo custo-benefício em ${catRef}` },
        { nome: 'Headset Logitech H390 USB com Cancelamento de Ruído', preco: 199.90, ean: '0097855052889', motivo: `Forte demanda home office em ${catRef}` },
        { nome: 'Fone Bluetooth QCY T13 ANC Cancelamento Ativo de Ruído', preco: 169.90, ean: '', motivo: `Campeão de custo-benefício em ${catRef}` },
        { nome: 'Caixa de Som Bluetooth JBL Go 4 Portátil À Prova Dágua', preco: 269.00, ean: '', motivo: `Alta saída recorrente em ${catRef}` }
      ];
    } else if (catLower.includes('cadeira')) {
      catalogoMercado = [
        { nome: 'Cadeira de Escritório Ergonômica Presidente Tela Mesh', preco: 599.00, ean: '', motivo: `Alta demanda contínua em ${catRef}` },
        { nome: 'Cadeira Gamer ThunderX3 TGC12 Preta e Vermelha', preco: 1099.00, ean: '', motivo: `Alto ticket médio para ${catRef}` },
        { nome: 'Cadeira Executiva Giratória NR17 com Apoio Lombar', preco: 489.00, ean: '', motivo: `Excelente margem para ${catRef}` },
        { nome: 'Apoio Ergonômico para Pés Escritório Antiderrapante', preco: 79.90, ean: '', motivo: `Venda casada ideal com ${catRef}` },
        { nome: 'Almofada Lombar Ortopédica Espuma Viscoelástica', preco: 89.90, ean: '', motivo: `Complemento de alto giro em ${catRef}` },
        { nome: 'Kit 5 Rodízios Silicone Anti-Risco para Cadeira Escritório', preco: 69.90, ean: '', motivo: `Acessório recorrente para ${catRef}` }
      ];
    } else if (catLower.includes('roupa') || catLower.includes('moda') || catLower.includes('camiseta') || catLower.includes('vestido') || catLower.includes('tenis')) {
      catalogoMercado = [
        { nome: 'Kit 3 Camisetas Básicas Algodão Premium Unissex', preco: 119.90, ean: '', motivo: `Alta recorrência e giro em ${catRef}` },
        { nome: 'Jaqueta Corta-Vento Impermeável Capuz Removível', preco: 149.90, ean: '', motivo: `Ótima margem em ${catRef}` },
        { nome: 'Calça Jogger Sarja Elastano Conforto Diário', preco: 129.90, ean: '', motivo: `Tendência de alta busca em ${catRef}` },
        { nome: 'Tênis Casual Esportivo Leve Solado Macio', preco: 189.90, ean: '', motivo: `Ticket médio elevado em ${catRef}` },
        { nome: 'Bolsa Transversal Tiracolo Minimalista Couro Sintético', preco: 94.90, ean: '', motivo: `Alta margem em acessórios de ${catRef}` },
        { nome: 'Conjunto Moletom Flanelado Inverno Unissex', preco: 179.90, ean: '', motivo: `Best-seller sazonal em ${catRef}` }
      ];
    } else if (catLower.includes('casa') || catLower.includes('cozinha') || catLower.includes('decora')) {
      catalogoMercado = [
        { nome: 'Fritadeira Elétrica Air Fryer Mondial 4L Family Inox', preco: 349.90, ean: '', motivo: `Líder de vendas nacionais em ${catRef}` },
        { nome: 'Kit 10 Potes Herméticos Organizadores Mantimentos', preco: 129.90, ean: '', motivo: `Giro altíssimo em ${catRef}` },
        { nome: 'Cafeteira Elétrica Mondial Pratic 20 Xícaras', preco: 139.90, ean: '7898490160495', motivo: `Alta procura em ${catRef}` },
        { nome: 'Luminária de Mesa LED Recarregável Touch 3 Tons', preco: 79.90, ean: '', motivo: `Excelente margem em importados de ${catRef}` },
        { nome: 'Aspirador de Pó Vertical 2 em 1 Portátil 1200W', preco: 219.90, ean: '', motivo: `Forte demanda residencial em ${catRef}` },
        { nome: 'Jogo de Panelas Antiaderente 5 Peças Tampa de Vidro', preco: 289.90, ean: '', motivo: `Ticket médio forte em ${catRef}` }
      ];
    } else if (catLower.includes('notebook') || catLower.includes('laptop')) {
      catalogoMercado = [
        { nome: 'Notebook Lenovo IdeaPad 1i Core i5 8GB 256GB SSD', preco: 2699.00, ean: '', motivo: `Alto faturamento em ${catRef}` },
        { nome: 'Notebook Acer Aspire 5 Ryzen 5 8GB 512GB SSD', preco: 2899.00, ean: '', motivo: `Líder de buscas em ${catRef}` },
        { nome: 'Suporte Dobrável para Notebook Alumínio Ergonômico', preco: 59.90, ean: '', motivo: `Acessório de altíssima margem para ${catRef}` },
        { nome: 'Mochila Executiva Impermeável para Notebook 15.6', preco: 149.90, ean: '', motivo: `Complemento ideal para ${catRef}` },
        { nome: 'Base Cooler Refrigerada para Notebook com 6 Ventoinhas', preco: 109.90, ean: '', motivo: `Venda casada popular em ${catRef}` },
        { nome: 'Hub USB-C 7 em 1 HDMI 4K Power Delivery Alumínio', preco: 119.90, ean: '', motivo: `Alta procura corporativa em ${catRef}` }
      ];
    } else if (catLower.includes('ssd') || catLower.includes('memoria') || catLower.includes('ram') || catLower.includes('hd')) {
      catalogoMercado = [
        { nome: 'SSD Kingston NV2 1TB NVMe M.2 Leitura 3500MB/s', preco: 429.90, ean: '0740617329919', motivo: `Campeão de vendas em ${catRef}` },
        { nome: 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', preco: 259.90, ean: '0740617319866', motivo: `Alta procura contínua em ${catRef}` },
        { nome: 'SSD Crucial BX500 480GB SATA III 2.5', preco: 239.90, ean: '0649528788689', motivo: `Giro rápido em ${catRef}` },
        { nome: 'HD Externo Portátil Seagate Expansion 2TB USB 3.0', preco: 479.00, ean: '0763649160589', motivo: `Boa margem para ampliar ${catRef}` },
        { nome: 'Case Externa USB 3.0 para HD e SSD SATA 2.5', preco: 44.90, ean: '', motivo: `Acessório complementar de alto giro` },
        { nome: 'Pen Drive SanDisk Ultra Flair 128GB USB 3.0 Metal', preco: 69.90, ean: '', motivo: `Recorrência elevada em ${catRef}` }
      ];
    } else if (catLower.includes('celular') || catLower.includes('smartphone') || catLower.includes('carregador')) {
      catalogoMercado = [
        { nome: 'Smartphone Samsung Galaxy A55 5G 128GB 8GB RAM', preco: 1899.00, ean: '', motivo: `Top vendas nacional em ${catRef}` },
        { nome: 'Carregador Portátil Power Bank Anker 10000mAh Turbo', preco: 179.90, ean: '', motivo: `Alta margem em acessórios de ${catRef}` },
        { nome: 'Carregador Parede USB-C 25W Super Fast Charging', preco: 89.90, ean: '', motivo: `Giro diário elevado em ${catRef}` },
        { nome: 'Cabo USB-C Reforçado Nylon 2 Metros Carregamento Rápido', preco: 44.90, ean: '', motivo: `Recorrência e margem acima de 50%` },
        { nome: 'Película Vidro 3D + Capa Anti-Impacto Transparente', preco: 39.90, ean: '', motivo: `Altíssima margem de revenda em ${catRef}` },
        { nome: 'Suporte Veicular Magnético Rotação 360 Graus para Celular', preco: 49.90, ean: '', motivo: `Item de impulso muito procurado` }
      ];
    } else if (catLower.includes('impressora') || catLower.includes('papelaria') || catLower.includes('toner')) {
      catalogoMercado = [
        { nome: 'Impressora Multifuncional Epson EcoTank L3250 Wi-Fi', preco: 1149.00, ean: '', motivo: `Mais vendida da categoria ${catRef}` },
        { nome: 'Papel Sulfite A4 Chamex 75g Caixa com 10 Resmas 5000fls', preco: 279.00, ean: '', motivo: `Recorrência garantida em ${catRef}` },
        { nome: 'Kit 4 Refis Tinta Epson T544 Original EcoTank', preco: 199.90, ean: '', motivo: `Alta recompra para ${catRef}` },
        { nome: 'Fragmentadora de Papel 8 Folhas Cesto 15L Bivolt', preco: 329.00, ean: '', motivo: `Ótima margem em ${catRef}` },
        { nome: 'Etiquetadora Térmica Bluetooth Portátil para Envios', preco: 189.90, ean: '', motivo: `Tendência forte para e-commerce` },
        { nome: 'Kit Canetas Marca-Texto Pastel 12 Cores + Organizador', preco: 54.90, ean: '', motivo: `Giro rápido em ${catRef}` }
      ];
    } else if (catLower.includes('bebida') || catLower.includes('aliment') || catLower.includes('cafe') || catLower.includes('cerveja')) {
      catalogoMercado = [
        { nome: 'Fardo Refrigerante Guaraná Antarctica 2L 6 Unidades', preco: 52.90, ean: '7891991010856', motivo: `Alta sinergia com seu mix de ${catRef}` },
        { nome: 'Pack Cerveja Heineken Long Neck 330ml 12 Unidades', preco: 79.90, ean: '7896045506026', motivo: `Líder de giro e faturamento em ${catRef}` },
        { nome: 'Café Torrado e Moído Melitta Tradicional 500g', preco: 21.90, ean: '7891021001949', motivo: `Recorrência mensal alta para ${catRef}` },
        { nome: 'Kit Isotônico Gatorade Sabores Sortidos 500ml 6un', preco: 34.90, ean: '7892840812423', motivo: `Margem saudável em ${catRef}` },
        { nome: 'Azeite de Oliva Extra Virgem Gallo Clássico 500ml', preco: 44.90, ean: '', motivo: `Alta procura em ${catRef}` },
        { nome: 'Cápsulas Café Nescafé Dolce Gusto Espresso Caixa 16un', preco: 32.90, ean: '', motivo: `Recompra frequente em ${catRef}` }
      ];
    } else if (catLower.includes('inform') || catLower.includes('eletr') || catLower.includes('pc') || catLower.includes('computador')) {
      catalogoMercado = [
        { nome: 'Headset Gamer HyperX Cloud Stinger 2', preco: 229.90, ean: '0196188996218', motivo: `Complemento ideal para ${catRef}` },
        { nome: 'Monitor Gamer LG UltraGear 24 Full HD 144Hz', preco: 899.00, ean: '8806091982216', motivo: `Alto ticket médio para elevar faturamento em ${catRef}` },
        { nome: 'Memória RAM Kingston Fury Beast 16GB DDR4 3200MHz', preco: 259.90, ean: '0740617319866', motivo: `Alta procura e giro contínuo em ${catRef}` },
        { nome: 'Webcam Full HD Logitech C920s Pro', preco: 389.00, ean: '0097855148759', motivo: `Excelente margem para ampliar ${catRef}` },
        { nome: 'SSD Kingston NV2 1TB NVMe M.2 Leitura 3500MB/s', preco: 429.90, ean: '0740617329919', motivo: `Best-seller nacional em ${catRef}` },
        { nome: 'Hub USB-C 7 em 1 HDMI 4K Power Delivery Alumínio', preco: 119.90, ean: '', motivo: `Acessório versátil de alta margem` }
      ];
    } else if (catLower.includes('cosm') || catLower.includes('perfum') || catLower.includes('beleza') || catLower.includes('pele')) {
      catalogoMercado = [
        { nome: 'Sérum Facial Principia Vitamina C 10% 30ml', preco: 59.90, ean: '7898693310025', motivo: `Top vendas nacional em ${catRef}` },
        { nome: 'Água Micelar LOréal Paris Solução de Limpeza 400ml', preco: 44.90, ean: '7899706150910', motivo: `Sinergia direta com seu catálogo de ${catRef}` },
        { nome: 'Hidratante Corporal Cerave Loção Hidratante 473ml', preco: 89.90, ean: '3337875597210', motivo: `Alta recompra e margem em ${catRef}` },
        { nome: 'Protetor Solar Facial La Roche-Posay Anthelios FPS 60', preco: 94.90, ean: '3337875709330', motivo: `Forte demanda recorrente em ${catRef}` },
        { nome: 'Kit Pincéis de Maquiagem Profissional 12 Peças + Case', preco: 69.90, ean: '', motivo: `Excelente margem para revenda em ${catRef}` },
        { nome: 'Escova Secadora Rotativa Britânia Soft 1200W', preco: 149.90, ean: '', motivo: `Campeã de buscas em ${catRef}` }
      ];
    } else if (nichoManual) {
      catalogoMercado = [
        { nome: `${termoCap} Profissional Alta Performance`, preco: 189.90, ean: '', motivo: `Alta procura online para ${termoCap}` },
        { nome: `${termoCap} Edição Premium Mais Vendido`, preco: 249.90, ean: '', motivo: `Excelente margem e ticket médio em ${termoCap}` },
        { nome: `${termoCap} Compacto Custo-Benefício`, preco: 119.90, ean: '', motivo: `Giro rápido para atrair novos clientes em ${termoCap}` },
        { nome: `Kit ${termoCap} Completo Linha Comercial`, preco: 329.90, ean: '', motivo: `Combo estratégico para ampliar faturamento com ${termoCap}` },
        { nome: `${termoCap} Portátil Novo Modelo 2026`, preco: 149.90, ean: '', motivo: `Tendência crescente de busca em ${termoCap}` },
        { nome: `${termoCap} Atacado Pack Econômico`, preco: 279.90, ean: '', motivo: `Alta margem para revenda em ${termoCap}` }
      ];
    } else {
      catalogoMercado = [
        { nome: 'Fardo Refrigerante Guaraná Antarctica 2L 6 Unidades', preco: 52.90, ean: '7891991010856', motivo: 'Produto de giro rápido para alavancar vendas' },
        { nome: 'Mouse Sem Fio Logitech M280 Preto', preco: 99.90, ean: '0097855109064', motivo: 'Best-seller nacional com excelente margem' },
        { nome: 'Cafeteira Elétrica Mondial Pratic 20 Xícaras', preco: 139.90, ean: '7898490160495', motivo: 'Alto ticket médio para aumentar faturamento' },
        { nome: 'Sérum Facial Principia Vitamina C 10% 30ml', preco: 59.90, ean: '7898693310025', motivo: 'Alta demanda e recorrência no varejo' },
        { nome: 'Fone Bluetooth Xiaomi Redmi Buds 4 Active Preto', preco: 139.90, ean: '6941812718940', motivo: 'Campeão de vendas em eletrônicos' },
        { nome: 'Fritadeira Elétrica Air Fryer Mondial 4L Family Inox', preco: 349.90, ean: '', motivo: 'Alta procura em casa e cozinha' },
        { nome: 'SSD Kingston NV2 1TB NVMe M.2 Leitura 3500MB/s', preco: 429.90, ean: '0740617329919', motivo: 'Best-seller em informática' },
        { nome: 'Kit 10 Potes Herméticos Organizadores Mantimentos', preco: 129.90, ean: '', motivo: 'Alto giro em utilidades domésticas' }
      ];
    }

    for (const c of catalogoMercado) {
      if (itensColetados.length >= limiteResultados) break;
      if (nomesExistentes.has(c.nome.toLowerCase())) continue;
      itensColetados.push({
        nome: c.nome,
        categoria: catRef,
        ean: c.ean,
        preco: c.preco,
        imagem: '',
        permalinkOriginal: '',
        motivo: c.motivo
      });
    }
  }

  const marketplaceKeys = Object.keys(MARKETPLACES_CATALOG);
  const sugestoes = itensColetados.map((itemBase, idx) => {
    const mkId = marketplaceReq === 'todos'
      ? marketplaceKeys[idx % marketplaceKeys.length]
      : marketplaceReq;
    return formatSugestaoParaMarketplace(itemBase, mkId);
  });

  const fonteFinal = marketplaceReq === 'todos'
    ? `${fonteBase} • Multi-Marketplace (10 canais)`
    : `${fonteBase} → ${MARKETPLACES_CATALOG[marketplaceReq].nome}`;

  return {
    json: {
      sucesso: true,
      perfil_nicho: termoBusca,
      categorias: topCategorias,
      marketplace_selecionado: marketplaceReq,
      marketplaces: Object.values(MARKETPLACES_CATALOG),
      fonte: fonteFinal,
      sugestoes
    }
  };
}

module.exports = { handleExportacao, handleConsultaEan, handleDispararAlerta, handleSugestoesProdutos };
