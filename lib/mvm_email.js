/**
 * Módulo Central de Envio de E-mails (SMTP/TLS Nativo + Resend API)
 * Zero dependências externas — compatível com Vercel Serverless (Node.js) e ambiente local.
 *
 * Variáveis de ambiente suportadas (Vercel / produção):
 *   SMTP_HOST     (ou MVM_SMTP_HOST)      Ex: smtp.gmail.com
 *   SMTP_PORT     (ou MVM_SMTP_PORTA)     Ex: 465 ou 587
 *   SMTP_SECURE   (ou MVM_SMTP_SEGURANCA) Ex: ssl, tls, true, false
 *   SMTP_USER     (ou MVM_SMTP_USUARIO)   Ex: mvm.centralestoque@gmail.com
 *   SMTP_PASS     (ou MVM_SMTP_SENHA)     Ex: Senha de App de 16 caracteres do Gmail
 *   SMTP_FROM     (opcional)              Ex: MVM Central de Estoque <email@dominio.com>
 *   RESEND_API_KEY (opcional)             Caso prefira envio via API HTTP da Resend
 *
 * Em desenvolvimento local, se as variáveis de ambiente não estiverem definidas,
 * o módulo lê automaticamente as constantes de config/email_credenciais.php (se existir).
 */
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoneyBR(val) {
  return 'R$ ' + Number(val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateTimeBRNow() {
  try {
    const d = new Date();
    const data = d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const hora = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    return `${data} às ${hora}`;
  } catch (e) {
    return new Date().toISOString().replace('T', ' ').slice(0, 16);
  }
}

function readLocalPhpCredentials() {
  try {
    const credPath = path.join(__dirname, '..', 'config', 'email_credenciais.php');
    if (!fs.existsSync(credPath)) return null;
    const raw = fs.readFileSync(credPath, 'utf8');
    const getConst = (name) => {
      const m = raw.match(new RegExp(`define\\(\\s*['"]${name}['"]\\s*,\\s*['"]?([^'"\\)\\r\\n]+)['"]?\\s*\\)`));
      return m ? m[1].trim() : '';
    };
    const host = getConst('MVM_SMTP_HOST');
    const port = Number(getConst('MVM_SMTP_PORTA')) || 465;
    const secure = getConst('MVM_SMTP_SEGURANCA') || (port === 465 ? 'ssl' : 'tls');
    const user = getConst('MVM_SMTP_USUARIO');
    const pass = getConst('MVM_SMTP_SENHA');
    if (!host || !user || !pass) return null;
    return { host, port, secure, user, pass };
  } catch (e) {
    return null;
  }
}

function getSmtpConfig() {
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const hostEnv = String(process.env.SMTP_HOST || process.env.MVM_SMTP_HOST || '').trim();
  const userEnv = String(process.env.SMTP_USER || process.env.MVM_SMTP_USUARIO || '').trim();
  const passEnv = String(process.env.SMTP_PASS || process.env.MVM_SMTP_SENHA || '').trim();
  const portEnv = Number(process.env.SMTP_PORT || process.env.MVM_SMTP_PORTA || 0);
  const secEnv = String(process.env.SMTP_SECURE || process.env.MVM_SMTP_SEGURANCA || '').trim().toLowerCase();
  const fromEnv = String(process.env.SMTP_FROM || process.env.MVM_SMTP_FROM || '').trim();

  if (userEnv && passEnv) {
    const host = hostEnv || 'smtp.gmail.com';
    const port = portEnv || (secEnv === 'tls' || secEnv === 'starttls' || secEnv === 'false' ? 587 : 465);
    const useImplicitTls = secEnv ? (secEnv === 'ssl' || secEnv === 'true' || secEnv === 'smtps') : (port === 465);
    return {
      provider: 'smtp',
      host,
      port,
      useImplicitTls,
      user: userEnv,
      pass: passEnv.replace(/\s+/g, ''),
      fromEmail: userEnv,
      fromName: fromEnv || 'MVM Central de Estoque'
    };
  }

  if (resendKey) {
    return {
      provider: 'resend',
      apiKey: resendKey,
      from: fromEnv || 'MVM Central de Estoque <onboarding@resend.dev>'
    };
  }

  const local = readLocalPhpCredentials();
  if (local && local.user !== 'seu_email@gmail.com') {
    const sec = String(local.secure || '').toLowerCase();
    return {
      provider: 'smtp',
      host: local.host,
      port: local.port || 465,
      useImplicitTls: sec === 'ssl' || sec === 'smtps' || local.port === 465,
      user: local.user,
      pass: String(local.pass).replace(/\s+/g, ''),
      fromEmail: local.user,
      fromName: 'MVM Central de Estoque'
    };
  }

  return null;
}

function encodeHeaderUtf8(str) {
  const s = String(str || '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function wrapBase64(str) {
  const b64 = Buffer.from(String(str || ''), 'utf8').toString('base64');
  return b64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
}

function buildMimeMessage({ fromEmail, fromName, toEmail, toName, subject, html, text }) {
  const boundary = '----=_MVM_Boundary_' + crypto.randomBytes(12).toString('hex');
  const domain = (fromEmail.split('@')[1] || 'mvm-estoque.local').replace(/[^a-zA-Z0-9.-]/g, '');
  const messageId = `<${Date.now()}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const fromHeader = fromName ? `${encodeHeaderUtf8(fromName)} <${fromEmail}>` : `<${fromEmail}>`;
  const toHeader = toName ? `${encodeHeaderUtf8(toName)} <${toEmail}>` : `<${toEmail}>`;

  const headers = [
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    `From: ${fromHeader}`,
    `To: ${toHeader}`,
    `Subject: ${encodeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`
  ];

  const plainBody = text || String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(plainBody),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(html || plainBody),
    '',
    `--${boundary}--`,
    ''
  ];

  const raw = headers.join('\r\n') + '\r\n\r\n' + parts.join('\r\n');
  // RFC 5321 dot-stuffing
  return raw.replace(/\r\n\./g, '\r\n..');
}

function createSmtpSession(socket, timeoutMs = 15000) {
  let buffer = '';
  let currentResolve = null;
  let currentReject = null;
  let closed = false;
  let linesAcc = [];

  const cleanup = () => {
    socket.removeListener('data', onData);
    socket.removeListener('error', onError);
    socket.removeListener('close', onClose);
  };

  const failPending = (err) => {
    if (currentReject) {
      const rej = currentReject;
      currentResolve = null;
      currentReject = null;
      rej(err);
    }
  };

  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      linesAcc.push(line);
      // Código final de resposta SMTP tem espaço na posição 3 (ex: "250 OK"), continuação tem hífen ("250-...")
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const code = Number(line.slice(0, 3));
        const text = linesAcc.join('\n');
        linesAcc = [];
        if (currentResolve) {
          const res = currentResolve;
          currentResolve = null;
          currentReject = null;
          res({ code, text });
        }
      }
    }
  };

  const onError = (err) => {
    closed = true;
    failPending(err);
  };

  const onClose = () => {
    closed = true;
    failPending(new Error('Conexão SMTP encerrada inesperadamente pelo servidor.'));
  };

  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error('Tempo limite (timeout) excedido na comunicação SMTP.'));
  });
  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);

  const readResponse = () => new Promise((resolve, reject) => {
    if (closed) return reject(new Error('Conexão SMTP já encerrada.'));
    currentResolve = resolve;
    currentReject = reject;
  });

  const sendCommand = async (cmd, expectedCodes) => {
    const p = readResponse();
    socket.write(cmd + '\r\n');
    const resp = await p;
    if (expectedCodes && !expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP ${resp.code}: ${resp.text}`);
    }
    return resp;
  };

  return { readResponse, sendCommand, cleanup };
}

async function sendViaSmtp(cfg, { toEmail, toName, subject, html, text }) {
  const connectPlainOrTls = () => new Promise((resolve, reject) => {
    const opts = { host: cfg.host, port: cfg.port, rejectUnauthorized: false };
    const sock = cfg.useImplicitTls
      ? tls.connect({ ...opts, servername: cfg.host }, () => resolve(sock))
      : net.connect(opts, () => resolve(sock));
    sock.once('error', reject);
  });

  let socket = await connectPlainOrTls();
  let sess = createSmtpSession(socket, 15000);

  try {
    const greeting = await sess.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`Saudação SMTP inesperada (${greeting.code}): ${greeting.text}`);
    }

    const ehloResp = await sess.sendCommand('EHLO mvm-estoque.local', [250]);

    // Se porta 587 (não TLS implícito) e servidor suportar STARTTLS, faz upgrade para TLS
    if (!cfg.useImplicitTls && /STARTTLS/i.test(ehloResp.text)) {
      await sess.sendCommand('STARTTLS', [220]);
      sess.cleanup();
      socket = await new Promise((resolve, reject) => {
        const tlsSock = tls.connect(
          { socket, servername: cfg.host, rejectUnauthorized: false },
          () => resolve(tlsSock)
        );
        tlsSock.once('error', reject);
      });
      sess = createSmtpSession(socket, 15000);
      await sess.sendCommand('EHLO mvm-estoque.local', [250]);
    }

    // Autenticação SMTP (AUTH LOGIN)
    await sess.sendCommand('AUTH LOGIN', [334]);
    await sess.sendCommand(Buffer.from(cfg.user, 'utf8').toString('base64'), [334]);
    await sess.sendCommand(Buffer.from(cfg.pass, 'utf8').toString('base64'), [235]);

    await sess.sendCommand(`MAIL FROM:<${cfg.fromEmail}>`, [250]);
    await sess.sendCommand(`RCPT TO:<${toEmail}>`, [250, 251]);
    await sess.sendCommand('DATA', [354]);

    const mime = buildMimeMessage({
      fromEmail: cfg.fromEmail,
      fromName: cfg.fromName,
      toEmail,
      toName,
      subject,
      html,
      text
    });

    const dataPromise = sess.readResponse();
    socket.write(mime + '\r\n.\r\n');
    const dataResp = await dataPromise;
    if (dataResp.code !== 250) {
      throw new Error(`Falha ao finalizar envio SMTP (${dataResp.code}): ${dataResp.text}`);
    }

    try { await sess.sendCommand('QUIT', [221, 250]); } catch (e) {}
    return { ok: true, provider: 'smtp' };
  } finally {
    try { sess.cleanup(); } catch (e) {}
    try { socket.end(); } catch (e) {}
  }
}

async function sendViaResend(cfg, { toEmail, subject, html, text }) {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: cfg.from,
      to: [toEmail],
      subject,
      html,
      text
    })
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Resend HTTP ${resp.status}: ${txt}`);
  }
  return { ok: true, provider: 'resend' };
}

async function sendEmail({ to, toName = '', subject, html, text = '' }) {
  const toEmail = String(to || '').trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(toEmail)) {
    return { ok: false, error: 'Endereço de e-mail do destinatário inválido.' };
  }

  const cfg = getSmtpConfig();
  if (!cfg) {
    return {
      ok: false,
      notConfigured: true,
      error: 'Credenciais de envio de e-mail não configuradas no servidor. Defina SMTP_USER e SMTP_PASS (Senha de App do Gmail) nas variáveis de ambiente da Vercel.'
    };
  }

  try {
    if (cfg.provider === 'resend') {
      return await sendViaResend(cfg, { toEmail, subject, html, text });
    }
    return await sendViaSmtp(cfg, { toEmail, toName, subject, html, text });
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Erro desconhecido ao enviar e-mail.' };
  }
}

async function enviarEmailAlertasEstoque({ destino, nomeGestor = 'Gestor MVM', criticos = [], vencendo = [] }) {
  const dataHora = formatDateTimeBRNow();
  const qtdEst = criticos.length;
  const qtdVal = vencendo.length;

  const linhasEstoque = qtdEst > 0
    ? criticos.map(item => {
        const qtd = Number(item.quantidade || 0);
        const min = Number(item.estoqueMinimo || 10);
        const badge = qtd <= 0
          ? `<span style="background:#fee2e2;color:#991b1b;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">ESGOTADO (0)</span>`
          : `<span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">CRÍTICO (${qtd}/${min})</span>`;
        return `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#1e293b;"><b>${escHtml(item.nomeProduto)}</b><br><small style="color:#64748b;">${escHtml(item.categoria || 'Geral')}</small></td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">${escHtml(item.nomeFornecedor || 'Não informado')}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">${badge}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;font-size:13px;color:#0f172a;">${qtd} un</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:13px;color:#64748b;">${min} un</td>
          </tr>`;
      }).join('')
    : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#059669;font-weight:600;">✓ Todos os produtos estão com níveis saudáveis de estoque.</td></tr>`;

  const linhasValidade = qtdVal > 0
    ? vencendo.map(item => {
        const dias = Number(item.diasParaVencer ?? 0);
        const badge = dias < 0
          ? `<span style="background:#fee2e2;color:#991b1b;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">VENCIDO há ${Math.abs(dias)} dia(s)</span>`
          : dias === 0
            ? `<span style="background:#fef2f2;color:#dc2626;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">VENCE HOJE!</span>`
            : `<span style="background:#fef3c7;color:#b45309;padding:2px 8px;border-radius:12px;font-weight:700;font-size:11px;">Vence em ${dias} dia(s)</span>`;
        return `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#1e293b;"><b>${escHtml(item.nomeProduto)}</b></td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:12px;color:#475569;">${escHtml(item.lote || 'S/L')}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:600;font-size:13px;color:#0f172a;">${escHtml(item.dataValidadeBR || item.dataValidade || '-')}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">${badge}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;font-size:13px;color:#0f172a;">${Number(item.quantidade || 0)} un</td>
          </tr>`;
      }).join('')
    : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#059669;font-weight:600;">✓ Nenhum produto vencendo nos próximos 60 dias.</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px 10px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.06);border:1px solid #cbd5e1;">
    <div style="background:linear-gradient(135deg,#00704A 0%,#004b32 100%);padding:26px 24px;color:#ffffff;">
      <h1 style="margin:0 0 4px;font-size:22px;font-weight:800;">MVM ESTOQUE</h1>
      <p style="margin:0;font-size:13px;opacity:0.9;">Relatório Gerencial de Alertas de Estoque &amp; Validade (FEFO)</p>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:15px;color:#334155;">
        Olá, <b>${escHtml(nomeGestor)}</b>! Confira o balanço de itens que demandam atenção emitido em <b>${escHtml(dataHora)}</b>:
      </p>
      <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 22px;">
        <tr>
          <td style="width:50%;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px;text-align:center;">
            <div style="font-size:11px;font-weight:700;color:#991b1b;text-transform:uppercase;">Estoque Crítico / Esgotado</div>
            <div style="font-size:26px;font-weight:900;color:#dc2626;margin-top:4px;">${qtdEst}</div>
            <div style="font-size:11px;color:#7f1d1d;">Itens abaixo do mínimo</div>
          </td>
          <td style="width:50%;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px;text-align:center;">
            <div style="font-size:11px;font-weight:700;color:#92400e;text-transform:uppercase;">Validade Próxima (FEFO)</div>
            <div style="font-size:26px;font-weight:900;color:#d97706;margin-top:4px;">${qtdVal}</div>
            <div style="font-size:11px;color:#78350f;">Itens vencidos ou a vencer</div>
          </td>
        </tr>
      </table>
      <h2 style="margin:0 0 10px;font-size:15.5px;color:#1e293b;">🚨 Produtos com Estoque Crítico (${qtdEst})</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:24px;">
        <thead><tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;">
          <th style="padding:8px 10px;font-size:12px;color:#475569;">Produto</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;">Fornecedor</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:center;">Status</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:right;">Atual</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:right;">Mínimo</th>
        </tr></thead>
        <tbody>${linhasEstoque}</tbody>
      </table>
      <h2 style="margin:0 0 10px;font-size:15.5px;color:#1e293b;">⏳ Produtos Próximos do Vencimento — FEFO (${qtdVal})</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:22px;">
        <thead><tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;">
          <th style="padding:8px 10px;font-size:12px;color:#475569;">Produto</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:center;">Lote</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:center;">Validade</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:center;">Condição</th>
          <th style="padding:8px 10px;font-size:12px;color:#475569;text-align:right;">Estoque</th>
        </tr></thead>
        <tbody>${linhasValidade}</tbody>
      </table>
      <div style="background:#f0fdf4;border:1px dashed #86efac;border-radius:8px;padding:14px;text-align:center;font-size:12.5px;color:#166534;">
        💡 <b>Dica MVM:</b> Use a aba <b>Ciclo de Vida (FEFO)</b> no painel para aplicar descontos promocionais e acelerar a saída dos lotes próximos do vencimento.
      </div>
    </div>
    <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;text-align:center;color:#94a3b8;font-size:12px;">
      MVM Estoque — Relatório enviado para ${escHtml(destino)}
    </div>
  </div>
</body></html>`;

  const text = `MVM Estoque - Relatório de Alertas (${dataHora})\n\n`
    + `Estoque Crítico: ${qtdEst} item(ns)\n`
    + `Validade Próxima (FEFO): ${qtdVal} item(ns)\n\n`
    + `Acesse o painel MVM para repor o estoque e aplicar descontos FEFO.`;

  return sendEmail({
    to: destino,
    toName: nomeGestor,
    subject: `⚠️ MVM Alerta: ${qtdEst} produto(s) em estoque crítico e ${qtdVal} a vencer`,
    html,
    text
  });
}

async function enviarEmailCompra({ emailCliente, nomeCliente, nomeProduto, quantidade, precoUnitario = 0, valorTotal = 0, itensDetalhados = [] }) {
  const dataHora = formatDateTimeBRNow();
  const totalTexto = fmtMoneyBR(valorTotal || (Number(precoUnitario) * Number(quantidade)));

  const linhasItens = Array.isArray(itensDetalhados) && itensDetalhados.length > 0
    ? itensDetalhados.map(it => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b;"><b>${escHtml(it.nome)}</b></td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:center;font-size:13px;color:#334155;">${Number(it.quantidade)} un</td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:right;font-size:13px;color:#334155;">${fmtMoneyBR(it.precoUnitario)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:700;font-size:13px;color:#00704A;">${fmtMoneyBR(it.subtotal)}</td>
        </tr>`).join('')
    : `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b;"><b>${escHtml(nomeProduto)}</b></td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:center;font-size:13px;color:#334155;">${Number(quantidade)} un</td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:right;font-size:13px;color:#334155;">${fmtMoneyBR(precoUnitario)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:700;font-size:13px;color:#00704A;">${totalTexto}</td>
        </tr>`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px 10px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
    <div style="background:linear-gradient(135deg,#00704A 0%,#005035 100%);padding:26px 24px;text-align:center;color:#ffffff;">
      <h1 style="margin:0 0 6px;font-size:22px;font-weight:800;">MVM ESTOQUE &amp; VENDAS</h1>
      <div style="display:inline-block;background:rgba(255,255,255,0.2);padding:4px 14px;border-radius:20px;font-size:12px;font-weight:700;text-transform:uppercase;">✓ Compra Realizada com Sucesso</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 12px;font-size:16px;color:#1e293b;">Olá, <b>${escHtml(nomeCliente)}</b>!</p>
      <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.5;">Sua compra na <b>MVM</b> foi registrada em <b>${escHtml(dataHora)}</b>. Confira o comprovante abaixo:</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:18px;">
        <thead><tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;">
          <th style="padding:8px 10px;text-align:left;font-size:12px;color:#475569;">Produto</th>
          <th style="padding:8px 10px;text-align:center;font-size:12px;color:#475569;">Qtd</th>
          <th style="padding:8px 10px;text-align:right;font-size:12px;color:#475569;">Unitário</th>
          <th style="padding:8px 10px;text-align:right;font-size:12px;color:#475569;">Subtotal</th>
        </tr></thead>
        <tbody>${linhasItens}</tbody>
      </table>
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;">
        <span style="color:#065f46;font-size:14px;font-weight:700;">Valor Total da Compra:</span>
        <strong style="color:#047857;font-size:18px;">${totalTexto}</strong>
      </div>
    </div>
    <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;text-align:center;color:#94a3b8;font-size:12px;">
      MVM - Sistema de Controle de Estoque &amp; Vendas
    </div>
  </div>
</body></html>`;

  const text = `Olá, ${nomeCliente}!\n\nSua compra na MVM foi confirmada em ${dataHora}.\nPedido: ${nomeProduto}\nQuantidade: ${quantidade}\nValor Total: ${totalTexto}\n\nObrigado pela preferência!`;

  return sendEmail({
    to: emailCliente,
    toName: nomeCliente,
    subject: `MVM - Compra realizada com sucesso! (${totalTexto})`,
    html,
    text
  });
}

async function enviarEmailRecuperacaoSenha({ emailDestino, nomeUsuario, codigo, linkDireto }) {
  const dataHora = formatDateTimeBRNow();
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px 10px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
    <div style="background:linear-gradient(135deg,#00704A 0%,#005035 100%);padding:26px 24px;text-align:center;color:#ffffff;">
      <h1 style="margin:0 0 6px;font-size:21px;font-weight:800;">MVM ESTOQUE &amp; LOGÍSTICA</h1>
      <div style="display:inline-block;background:rgba(255,255,255,0.2);padding:4px 14px;border-radius:20px;font-size:11.5px;font-weight:700;text-transform:uppercase;">🔐 Recuperação de Senha</div>
    </div>
    <div style="padding:26px 24px;">
      <p style="margin:0 0 12px;font-size:15px;color:#1e293b;">Olá, <b>${escHtml(nomeUsuario)}</b>!</p>
      <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.5;">Recebemos uma solicitação para redefinir a senha da sua conta em ${escHtml(dataHora)}. Utilize o código abaixo (válido por <b>30 minutos</b>):</p>
      <div style="background:#f8fafc;border:2px dashed #00704A;border-radius:10px;padding:18px;text-align:center;margin-bottom:22px;">
        <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;letter-spacing:1px;margin-bottom:6px;">Código de Segurança</div>
        <div style="font-size:32px;font-weight:900;letter-spacing:6px;color:#00704A;font-family:monospace;">${escHtml(codigo)}</div>
      </div>
      <div style="text-align:center;margin-bottom:20px;">
        <a href="${escHtml(linkDireto)}" style="display:inline-block;background:#635bff;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">🔑 Redefinir Minha Senha Agora</a>
      </div>
      <p style="margin:0;font-size:12px;color:#64748b;text-align:center;">Se você não solicitou esta alteração, ignore este e-mail com segurança.</p>
    </div>
  </div>
</body></html>`;

  const text = `Olá, ${nomeUsuario}!\n\nSeu código de recuperação de senha do Sistema MVM é: ${codigo} (válido por 30 minutos).\n\nLink direto: ${linkDireto}`;

  return sendEmail({
    to: emailDestino,
    toName: nomeUsuario,
    subject: `🔐 MVM Estoque - Código de Recuperação de Senha: ${codigo}`,
    html,
    text
  });
}

module.exports = {
  getSmtpConfig,
  sendEmail,
  enviarEmailAlertasEstoque,
  enviarEmailCompra,
  enviarEmailRecuperacaoSenha
};
