/**
 * Front Controller Serverless Nativo (Node.js) para Vercel
 * Serve tanto os assets estáticos (CSS, JS, SVG, Fotos) com MIME type exato
 * quanto todas as rotas dinâmicas da aplicação MVM Estoque.
 */
const fs = require('fs');
const path = require('path');
const querystring = require('querystring');
const { loadDb, loadSession, serializeSessionCookie } = require('../lib/mvm_db');
const {
  handleLogin,
  handleCriarConta,
  handleEsqueciSenha,
  handleRedefinirSenha,
  handlePlanos,
  handlePerfil,
  handlePreferencias
} = require('../lib/mvm_pages_auth');
const {
  handleDashboard,
  handleProdutos,
  handleClientes,
  handleFornecedores
} = require('../lib/mvm_pages_core');
const {
  handleMovimentos,
  handleKardex,
  handleEtiquetas,
  handleCicloVida,
  handleMascote,
  handleApiRest,
  handleApiDocs
} = require('../lib/mvm_pages_extra');
const {
  handleExportacao,
  handleConsultaEan,
  handleDispararAlerta,
  handleSugestoesProdutos
} = require('../lib/mvm_exports');

let staticAssets = {};
try {
  staticAssets = require('../lib/mvm_static_assets.json');
} catch (e) {
  staticAssets = {};
}

const MIME_MAP = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function tryServeStaticAsset(pathname, res) {
  const cleanPath = decodeURIComponent(pathname).replace(/\/+/g, '/');

  // 1. Verifica no bundle estático pré-compilado (garantido na Lambda da Vercel)
  const hit = staticAssets[cleanPath] || staticAssets[cleanPath.toLowerCase()];
  if (hit) {
    res.statusCode = 200;
    res.setHeader('Content-Type', hit.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.end(Buffer.from(hit.b64, 'base64'));
  }

  // 2. Fallback no filesystem se for requisição de pasta estática
  if (/^\/(css|javaScript|img|uploads)\//i.test(cleanPath) || cleanPath === '/manifest.json' || cleanPath === '/sw.js') {
    const ext = path.extname(cleanPath).toLowerCase();
    if (MIME_MAP[ext]) {
      const candidate = path.join(path.resolve(__dirname, '..'), cleanPath.slice(1));
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME_MAP[ext]);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.end(fs.readFileSync(candidate));
      }
    }
  }
  return false;
}

function readRequestBody(req) {
  return new Promise(resolve => {
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return resolve(JSON.parse(req.body));
      } catch (e) {
        return resolve(querystring.parse(req.body));
      }
    }
    let raw = '';
    req.on('data', chunk => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (ct.includes('application/json')) {
        try {
          return resolve(JSON.parse(raw));
        } catch (e) {
          return resolve({});
        }
      }
      return resolve(querystring.parse(raw));
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = async (req, res) => {
  const urlObj = new URL(req.url || '/', `https://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname.replace(/\/+/g, '/');

  // Serve imediatamente qualquer asset estático (CSS, JS, SVG, PNG, JPG, WebP)
  if (tryServeStaticAsset(pathname, res) !== false) {
    return;
  }

  const query = Object.fromEntries(urlObj.searchParams.entries());
  const body = req.method === 'POST' ? await readRequestBody(req) : {};

  // Cabeçalhos globais de segurança HTTP
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https:; frame-ancestors 'none';"
  );

  const session = loadSession(req);
  const basename = pathname.split('/').filter(Boolean).pop() || 'index.php';
  const isHttps = String(req.headers['x-forwarded-proto'] || 'https').toLowerCase() === 'https';

  // Validação centralizada de CSRF para requisições POST autenticadas (exceto API REST com X-API-KEY)
  if (req.method === 'POST' && basename !== 'estoque.php' && session.usuarioLogado) {
    const tokenRecebido = String(body.csrf_token || req.headers['x-csrf-token'] || '');
    const { safeEqualHex } = require('../lib/mvm_db');
    if (!tokenRecebido || !safeEqualHex(tokenRecebido, session.csrf_token)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Acesso Negado (CSRF)</title></head><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>403 — Token de segurança (CSRF) inválido ou expirado.</h2><p>Recarregue a página anterior e tente novamente.</p><a href="/index.php">Voltar ao sistema</a></body></html>');
    }
  }

  const db = await loadDb(session);

  let result;

  if (pathname === '/' || basename === 'index.php' || basename === 'dashboard.php' || pathname === '/api/index' || pathname === '/api/index.js') {
    result = await handleDashboard(req, query, db, session);
  } else if (basename === 'login.php' || basename === 'login') {
    result = await handleLogin(req, body, db, session);
  } else if (basename === 'criar_conta.php' || basename === 'criar_conta') {
    result = await handleCriarConta(req, body, query, db, session);
  } else if (basename === 'esqueci_senha.php' || basename === 'esqueci_senha') {
    result = await handleEsqueciSenha(req, body, db, session);
  } else if (basename === 'redefinir_senha.php' || basename === 'redefinir_senha') {
    result = await handleRedefinirSenha(req, body, query, db, session);
  } else if (basename === 'logout.php' || basename === 'logout') {
    const temaSalvo = session.temaPreferido;
    const animSalvas = session.animacoesAtivas;
    Object.keys(session).forEach(k => delete session[k]);
    if (temaSalvo) session.temaPreferido = temaSalvo;
    if (animSalvas !== undefined) session.animacoesAtivas = animSalvas;
    result = { redirect: '/modulos/auth/login.php' };
  } else if (basename === 'preferencias.php' || pathname === '/api/preferencias') {
    result = await handlePreferencias(req, body, db, session);
  } else if (basename === 'planos.php' || basename === 'planos') {
    result = await handlePlanos(req, body, db, session);
  } else if (basename === 'perfil.php' || basename === 'perfil') {
    result = await handlePerfil(req, body, db, session);
  } else if (['produto.php', 'produto_editar.php', 'produto_excluir.php'].includes(basename)) {
    result = await handleProdutos(req, body, query, db, session, basename);
  } else if (['cliente.php', 'cliente_editar.php', 'cliente_excluir.php'].includes(basename)) {
    result = await handleClientes(req, body, query, db, session, basename);
  } else if (['fornecedor.php', 'fornecedor_editar.php', 'fornecedor_excluir.php'].includes(basename)) {
    result = await handleFornecedores(req, body, query, db, session, basename);
  } else if (['movimento.php', 'movimento_devolucao.php', 'movimento_excluir.php', 'recibo.php'].includes(basename)) {
    result = await handleMovimentos(req, body, query, db, session, basename);
  } else if (basename === 'kardex.php' || basename === 'kardex') {
    result = await handleKardex(req, query, db, session);
  } else if (basename === 'etiquetas.php' || basename === 'etiquetas') {
    result = await handleEtiquetas(req, db, session);
  } else if (basename === 'ciclo_vida.php' || basename === 'ciclo_vida') {
    result = await handleCicloVida(req, body, query, db, session);
  } else if (basename === 'mascote.php' || basename === 'mascote') {
    result = handleMascote(session);
  } else if (basename === 'api_docs.php') {
    result = handleApiDocs(req, db, session);
  } else if (basename === 'consulta_ean.php') {
    result = await handleConsultaEan(query, session);
  } else if (basename === 'sugestoes_produtos.php') {
    result = await handleSugestoesProdutos(query, db, session);
  } else if (basename === 'disparar_alerta.php') {
    result = await handleDispararAlerta(body, db, session);
  } else if (basename === 'estoque.php') {
    result = await handleApiRest(req, body, query, db, session);
  } else if (pathname.startsWith('/exportacao/')) {
    result = handleExportacao(pathname, query, db, session);
  } else {
    result = await handleDashboard(req, query, db, session);
  }

  res.setHeader('Set-Cookie', serializeSessionCookie(session, isHttps));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (result.redirect) {
    res.statusCode = 302;
    res.setHeader('Location', result.redirect);
    return res.end();
  }

  if (result.download) {
    res.statusCode = 200;
    res.setHeader('Content-Type', result.download.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.download.filename}"`);
    return res.end(result.download.body);
  }

  if (result.json) {
    res.statusCode = result.statusCode || 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify(result.json, null, 2));
  }

  res.statusCode = result.statusCode || 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline');
  return res.end(result.html || '');
};
