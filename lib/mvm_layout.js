let staticAssets = {};
try {
  staticAssets = require('./mvm_static_assets.json');
} catch (e) {
  staticAssets = {};
}

function getInlineCss(key) {
  const item = staticAssets[key];
  if (!item || !item.b64) return '';
  return Buffer.from(item.b64, 'base64').toString('utf8');
}

function esc(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderLayout(paginaTitulo, paginaAtual, session, bodyHtml) {
  const logado = Boolean(session && session.usuarioLogado);
  const planoBadge = String((session && session.planoUsuario) || 'PREMIUM').toUpperCase();
  const iconePlano = planoBadge === 'PREMIUM' ? '👑' : (planoBadge === 'PADRAO' ? '⭐' : '📦');
  const corPlano = planoBadge === 'PREMIUM' ? '#f59e0b' : (planoBadge === 'PADRAO' ? '#38bdf8' : '#94a3b8');
  const roleUsuario = (session && session.roleUsuario) || (logado && String(session.usuarioLogado).toLowerCase() === 'admin' ? 'Administrador' : 'Operador');

  let triggerAviao = '';
  if (session && session.animacao_aviao_venda) {
    triggerAviao = `<div id="trigger-animacao-venda" style="display:none;" data-venda='${esc(JSON.stringify(session.animacao_aviao_venda))}'></div>`;
    delete session.animacao_aviao_venda;
  }

  let triggerCaminhao = '';
  if (session && session.animacao_caminhao_estoque) {
    triggerCaminhao = `<div id="trigger-animacao-caminhao" style="display:none;" data-caminhao='${esc(JSON.stringify(session.animacao_caminhao_estoque))}'></div>`;
    delete session.animacao_caminhao_estoque;
  }

  const inlineCss = [
    getInlineCss('/css/style.css'),
    getInlineCss('/css/powerbi.css'),
    getInlineCss('/css/paper_airplane.css'),
    getInlineCss('/css/truck_animation.css')
  ].join('\n');

  const temaPref = (session && session.temaPreferido === 'dark') ? 'dark' : 'light';
  const animPref = !(session && session.animacoesAtivas === false);
  const csrfMeta = (session && session.csrf_token) ? String(session.csrf_token) : '';

  return `<!DOCTYPE html>
<html lang="pt-BR" data-theme="${temaPref}" data-animations="${animPref ? 'enabled' : 'disabled'}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="${esc(csrfMeta)}">
    <meta name="mvm-prefs-url" content="/api/preferencias.php">
    <title>${esc(paginaTitulo || 'MVM - Gestão de Estoque')}</title>
    <link rel="icon" type="image/svg+xml" href="/img/mascote_mvm.svg?v=5">
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#00704A">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="MVM Estoque">
    <link rel="apple-touch-icon" href="/img/mascote_mvm.svg?v=5">
    <script src="/javaScript/theme.js?v=7"></script>
    <link rel="stylesheet" href="/css/style.css?v=6">
    <link rel="stylesheet" href="/css/powerbi.css?v=6">
    <link rel="stylesheet" href="/css/paper_airplane.css?v=6">
    <link rel="stylesheet" href="/css/truck_animation.css?v=6">
    <style id="mvm-bundled-styles">${inlineCss}</style>
    <script src="https://cdn.jsdelivr.net/npm/apexcharts"></script>
    <script src="/javaScript/paper_airplane.js?v=5"></script>
    <script src="/javaScript/truck_animation.js?v=5"></script>
    <script>
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js?v=7').catch(() => {});
            });
        }
    </script>
</head>
<body>
    ${triggerAviao}
    ${triggerCaminhao}
    <aside class="main-header">
        <div class="sidebar-top">
            <a href="/index.php" class="logo-brand" title="MVM Estoque">
                <img src="/img/mascote_mvm.svg?v=5" alt="MVM Mascote" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; box-shadow: 0 2px 8px rgba(0, 112, 74, 0.4); flex-shrink: 0;">
                <div class="logo-text">MVM Estoque</div>
            </a>
            <button type="button" id="btn-collapse-sidebar" class="btn-collapse-sidebar" title="Recolher / Expandir menu lateral">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
        </div>

        <nav>
            <span class="nav-label">Visão Geral</span>
            <a href="/index.php" class="${['index.php', 'dashboard.php'].includes(paginaAtual) ? 'active' : ''}">
                <span class="nav-icon">📊</span>
                <span class="nav-text">Dashboard BI</span>
            </a>

            ${logado ? `
                <span class="nav-label">Operações</span>
                <a href="/modulos/produtos/produto.php" class="${['produto.php', 'produto_editar.php'].includes(paginaAtual) ? 'active' : ''}">
                    <span class="nav-icon">📦</span>
                    <span class="nav-text">Catálogo de Produtos</span>
                </a>
                <a href="/modulos/movimentos/movimento.php" class="${['movimento.php', 'movimento_devolucao.php'].includes(paginaAtual) ? 'active' : ''}">
                    <span class="nav-icon">↔️</span>
                    <span class="nav-text">Vendas &amp; Movimento</span>
                </a>
                <a href="/modulos/relatorios/kardex.php" class="${paginaAtual === 'kardex.php' ? 'active' : ''}">
                    <span class="nav-icon">📜</span>
                    <span class="nav-text">Ficha Kardex</span>
                </a>
                <a href="/modulos/relatorios/etiquetas.php" class="${paginaAtual === 'etiquetas.php' ? 'active' : ''}">
                    <span class="nav-icon">🏷️</span>
                    <span class="nav-text">Etiquetas &amp; Barras</span>
                </a>
                <a href="/modulos/relatorios/ciclo_vida.php" class="${paginaAtual === 'ciclo_vida.php' ? 'active' : ''}">
                    <span class="nav-icon">♻️</span>
                    <span class="nav-text">Ciclo de Vida (PLM)</span>
                </a>

                <span class="nav-label">Contatos</span>
                <a href="/modulos/clientes/cliente.php" class="${['cliente.php', 'cliente_editar.php'].includes(paginaAtual) ? 'active' : ''}">
                    <span class="nav-icon">👥</span>
                    <span class="nav-text">Carteira de Clientes</span>
                </a>
                <a href="/modulos/fornecedores/fornecedor.php" class="${['fornecedor.php', 'fornecedor_editar.php'].includes(paginaAtual) ? 'active' : ''}">
                    <span class="nav-icon">🏢</span>
                    <span class="nav-text">Fornecedores</span>
                </a>

                <span class="nav-label">Institucional</span>
                <a href="/modulos/auth/perfil.php" class="${paginaAtual === 'perfil.php' ? 'active' : ''}">
                    <span class="nav-icon">👤</span>
                    <span class="nav-text">Meu Perfil</span>
                </a>
                <a href="/modulos/planos/planos.php" class="${paginaAtual === 'planos.php' ? 'active' : ''}">
                    <span class="nav-icon">💎</span>
                    <span class="nav-text">Planos &amp; Assinatura</span>
                </a>
                <a href="/docs/mascote.php" class="${paginaAtual === 'mascote.php' ? 'active' : ''}">
                    <span class="nav-icon">🐜</span>
                    <span class="nav-text">Mascote Oficial</span>
                </a>
            ` : `
                <span class="nav-label">Acesso</span>
                <a href="/modulos/auth/login.php" class="${paginaAtual === 'login.php' ? 'active' : ''}">
                    <span class="nav-icon">🔐</span>
                    <span class="nav-text">Entrar no Sistema</span>
                </a>
                <a href="/modulos/planos/planos.php" class="${paginaAtual === 'planos.php' ? 'active' : ''}">
                    <span class="nav-icon">💎</span>
                    <span class="nav-text">Planos &amp; Preços</span>
                </a>
                <a href="/docs/mascote.php" class="${paginaAtual === 'mascote.php' ? 'active' : ''}">
                    <span class="nav-icon">🐜</span>
                    <span class="nav-text">Mascote do Projeto</span>
                </a>
            `}
        </nav>

        <div class="sidebar-footer">
            ${logado ? `
                <div class="user-profile-card">
                    <div class="user-info">
                        <a href="/modulos/auth/perfil.php" class="user-avatar" style="text-decoration:none;" title="Editar perfil de ${esc(session.usuarioLogado)}">
                            ${esc(String(session.usuarioLogado).slice(0, 1).toUpperCase())}
                        </a>
                        <div class="user-names">
                            <a href="/modulos/auth/perfil.php" class="user-name-title" style="text-decoration:none; color:inherit; display:block;" title="Editar perfil (${esc(session.emailUsuario || '')})">${esc(session.usuarioLogado)} <span style="font-size:10px; opacity:0.75;">✏️</span></a>
                            <div class="user-role" style="display: flex; align-items: center; gap: 5px;">
                                <span>${esc(roleUsuario)}</span>
                                <a href="/modulos/planos/planos.php" style="color: ${corPlano}; font-weight: 800; font-size: 9.5px; text-decoration: none;" title="Plano Ativo (Clique para gerenciar)">
                                    &bull; ${iconePlano} ${esc(planoBadge)}
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="theme-toggle-row">
                    <button type="button" class="btn-toggle-theme" title="Alternar entre tema Claro (Stripe) e Escuro (Linear)">
                        <span class="theme-icon">🌓</span>
                        <span class="theme-toggle-text">Alternar Tema</span>
                    </button>
                </div>
                <div class="anim-toggle-row">
                    <button type="button" class="btn-toggle-animations is-active" title="Ativar ou desativar animações visuais">
                        <div class="anim-toggle-info">
                            <span class="anim-icon">✨</span>
                            <span class="anim-toggle-text">Animações: <strong class="anim-status-label">Ativas</strong></span>
                        </div>
                        <span class="anim-switch"><span class="anim-knob"></span></span>
                    </button>
                </div>
                <a href="/modulos/auth/logout.php" class="btn-sidebar-logout" title="Sair do sistema">
                    <span>🚪</span>
                    <span class="nav-text">Desconectar</span>
                </a>
            ` : `
                <div class="theme-toggle-row">
                    <button type="button" class="btn-toggle-theme" title="Alternar Tema">
                        <span>🌓</span>
                        <span class="theme-toggle-text">Alternar Tema</span>
                    </button>
                </div>
                <div class="anim-toggle-row">
                    <button type="button" class="btn-toggle-animations is-active" title="Ativar ou desativar animações visuais">
                        <div class="anim-toggle-info">
                            <span class="anim-icon">✨</span>
                            <span class="anim-toggle-text">Animações: <strong class="anim-status-label">Ativas</strong></span>
                        </div>
                        <span class="anim-switch"><span class="anim-knob"></span></span>
                    </button>
                </div>
            `}
        </div>
    </aside>

    <main>
        ${bodyHtml}
    </main>
    <footer class="main-footer">
        <div>
            <strong>MVM Gestão de Estoque</strong> &bull; Sistema de Controle de Armazém &amp; Inteligência Comercial
        </div>
        <div>
            Desenvolvido por: Vitor A., Murilo B. e Murilo D. &bull; ${new Date().getFullYear()}
        </div>
    </footer>
    ${logado ? `
    <div id="modal-notificar-gestor" class="modal-container modal-dialog-center" style="display:none;" onclick="if(event.target===this) fecharModalNotificarGestor();">
        <div class="confirm-dialog-card" style="max-width: 460px; text-align: left; padding: 0; overflow: hidden;">
            <div style="display:flex; align-items:center; justify-content:space-between; padding: 16px 20px; border-bottom: 1px solid var(--border);">
                <h3 style="margin:0; font-size:15.5px; display:flex; align-items:center; gap:8px;"><span>📧</span> Notificar Gestor por E-mail</h3>
                <button type="button" onclick="fecharModalNotificarGestor()" style="background:none; border:none; color:var(--text-muted); font-size:22px; line-height:1; cursor:pointer; padding:2px 6px;" title="Fechar">&times;</button>
            </div>
            <form action="/scripts/disparar_alerta.php" method="POST">
                <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
                <input type="hidden" name="origem" id="input-origem-alerta-email" value="/index.php">
                <div style="padding: 20px;">
                    <p style="margin: 0 0 14px; font-size: 13px; color: var(--text-muted); line-height: 1.5;">
                        Informe o endereço de e-mail do destinatário que receberá o relatório consolidado de estoque crítico e validades próximas (FEFO).
                    </p>
                    <div class="form-group" style="margin:0;">
                        <label for="input-email-destino-alerta" style="display:block; margin-bottom:6px;">E-mail do Destinatário *</label>
                        <input type="email" id="input-email-destino-alerta" name="emailDestino" required value="${esc(session.emailUsuario || '')}" placeholder="gestor@empresa.com" style="width: 100%; box-sizing: border-box;">
                    </div>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:10px; padding: 14px 20px; border-top: 1px solid var(--border); background: var(--bg-subtle);">
                    <button type="button" class="btn-secondary" onclick="fecharModalNotificarGestor()">Cancelar</button>
                    <button type="submit" class="btn-primary">📧 Enviar Alerta</button>
                </div>
            </form>
        </div>
    </div>
    <script>
        function abrirModalNotificarGestor(origem) {
            const modal = document.getElementById('modal-notificar-gestor');
            const inputOrigem = document.getElementById('input-origem-alerta-email');
            const inputEmail = document.getElementById('input-email-destino-alerta');
            if (inputOrigem && origem) inputOrigem.value = origem;
            if (modal) {
                modal.style.display = 'flex';
                modal.classList.add('active');
                document.body.style.overflow = 'hidden';
                if (inputEmail) setTimeout(() => { inputEmail.focus(); inputEmail.select(); }, 60);
            }
        }
        function fecharModalNotificarGestor() {
            const modal = document.getElementById('modal-notificar-gestor');
            if (modal) {
                modal.classList.remove('active');
                modal.style.display = 'none';
                document.body.style.overflow = '';
            }
        }
    </script>` : ''}
</body>
</html>`;
}

module.exports = { esc, renderLayout };
