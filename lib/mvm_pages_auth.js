const crypto = require('crypto');
const { esc, renderLayout } = require('./mvm_layout');
const { saveDb, hashPassword, verifyPassword, needsPasswordRehash, safeEqualHex, addDaysStr, addDaysDateTimeStr, formatDateBR } = require('./mvm_db');
const { enviarEmailRecuperacaoSenha } = require('./mvm_email');

async function handleLogin(req, body, db, session) {
  let erro = '';
  if (req.method === 'POST') {
    const agora = Date.now();
    if (session.login_bloqueado_ate && agora < Number(session.login_bloqueado_ate)) {
      const minRest = Math.max(1, Math.ceil((Number(session.login_bloqueado_ate) - agora) / 60000));
      erro = `Muitas tentativas inválidas. Acesso bloqueado temporariamente por ${minRest} minuto(s).`;
    } else {
      if (session.login_bloqueado_ate && agora >= Number(session.login_bloqueado_ate)) {
        delete session.login_bloqueado_ate;
        session.login_tentativas = 0;
      }
      const usuario = String(body.usuario || '').trim();
      const senha = String(body.senha || '').trim();
      if (!usuario || !senha) {
        erro = 'Preencha o nome do usuário e a senha.';
      } else {
        const u = db.usuarios.find(
          x => x.nomeUsuario.toLowerCase() === usuario.toLowerCase() || (x.emailUsuario && x.emailUsuario.toLowerCase() === usuario.toLowerCase())
        );
        if (u && verifyPassword(senha, u.senhaUsuario)) {
          // Upgrade transparente de senha legada para scrypt com sal aleatório
          if (needsPasswordRehash(u.senhaUsuario)) {
            u.senhaUsuario = hashPassword(senha);
            await saveDb(db);
          }
          delete session.login_tentativas;
          delete session.login_bloqueado_ate;
          session.usuarioLogado = u.nomeUsuario;
          session.emailUsuario = u.emailUsuario || '';
          session.idUsuario = u.idUsuario;
          session.planoUsuario = u.planoAssinatura || 'PREMIUM';
          session.roleUsuario = u.nomeUsuario.toLowerCase() === 'admin' ? 'Administrador' : 'Operador';
          if (u.temaPreferido === 'dark' || u.temaPreferido === 'light') {
            session.temaPreferido = u.temaPreferido;
          }
          if (u.animacoesAtivas !== undefined && u.animacoesAtivas !== null) {
            session.animacoesAtivas = Boolean(u.animacoesAtivas) && u.animacoesAtivas !== 'false' && u.animacoesAtivas !== 0;
          }
          return { redirect: '/index.php' };
        } else {
          const tentativas = Number(session.login_tentativas || 0) + 1;
          session.login_tentativas = tentativas;
          if (tentativas >= 5) {
            session.login_bloqueado_ate = agora + (15 * 60 * 1000);
            erro = 'Limite de 5 tentativas excedido. Acesso bloqueado por 15 minutos por segurança.';
          } else {
            const restantes = 5 - tentativas;
            erro = `Usuário ou senha incorretos. (${restantes} tentativa(s) restante(s)).`;
          }
        }
      }
    }
  }

  const flashLogin = session.flash_login;
  delete session.flash_login;

  const html = `
<div class="auth-wrapper">
    <div class="auth-card">
        <div class="auth-header">
            <a href="/docs/mascote.php" title="Conheça o Mascote Oficial MVM" style="display: inline-block; text-decoration: none;">
                <img src="/img/mascote_mvm.svg?v=5" alt="Mascote MVM Estoque" style="width: 84px; height: 84px; margin: 0 auto 12px; display: block; border-radius: 50%; box-shadow: 0 8px 24px rgba(0, 112, 74, 0.35); transition: transform 0.3s ease; object-fit: cover;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'">
            </a>
            <h1>Acesso ao Sistema</h1>
            <p>Entre com suas credenciais para gerenciar o estoque</p>
        </div>

        ${flashLogin ? `
            <div class="alert-box ${flashLogin.tipo === 'sucesso' ? 'success' : 'error'}" style="margin-bottom: 20px;">
                <span>${flashLogin.tipo === 'sucesso' ? '✅' : '⚠️'}</span>
                <p>${esc(flashLogin.texto)}</p>
            </div>
        ` : ''}

        ${erro ? `
            <div class="alert-box error" style="margin-bottom: 20px;">
                <span>⚠️</span>
                <p>${esc(erro)}</p>
            </div>
        ` : ''}

        <form action="/modulos/auth/login.php" method="POST" autocomplete="off">
            <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
            <input type="hidden" name="acao" value="acessar">
            <div class="form-group">
                <label for="usuario">Usuário ou E-mail</label>
                <input type="text" id="usuario" name="usuario" required placeholder="Digite seu usuário ou e-mail" autocomplete="off" value="">
            </div>
            <div class="form-group">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <label for="senha" style="margin-bottom: 0;">Senha de Acesso</label>
                    <a href="/modulos/auth/esqueci_senha.php" style="font-size: 12px; font-weight: 700; color: var(--primary); text-decoration: none;">Esqueceu sua senha?</a>
                </div>
                <input type="password" id="senha" name="senha" required placeholder="Digite sua senha" autocomplete="new-password" value="">
            </div>
            <button type="submit" class="btn-primary" style="width: 100%; justify-content: center; padding: 12px; font-size: 14px; margin-top: 8px;">Entrar no Sistema</button>
        </form>

        <div class="auth-footer">
            Ainda não possui uma conta? <a href="/modulos/auth/criar_conta.php">Cadastre-se agora</a>
        </div>
    </div>
</div>`;

  return { html: renderLayout('MVM - Acesso ao Sistema', 'login.php', session, html) };
}

async function handleCriarConta(req, body, query, db, session) {
  let erro = '';
  const planoPre = ['ESSENCIAL', 'PADRAO', 'PREMIUM'].includes(String(query.plano || '').toUpperCase())
    ? String(query.plano).toUpperCase()
    : 'ESSENCIAL';

  if (req.method === 'POST') {
    const usuario = String(body.usuario || '').trim();
    const email = String(body.email || '').trim();
    const senha = String(body.senha || '');
    const planoEscolhido = ['ESSENCIAL', 'PADRAO', 'PREMIUM'].includes(String(body.plano || '').toUpperCase())
      ? String(body.plano).toUpperCase()
      : 'ESSENCIAL';
    const aceitouTermos = String(body.aceitou_termos || '') === '1';

    if (!aceitouTermos) {
      erro = 'Você precisa ler e aceitar os Termos e Condições de Uso para criar sua conta.';
    } else if (senha.length < 8 || !/[a-zA-Z]/.test(senha) || !/[0-9]/.test(senha)) {
      erro = 'A senha deve conter no mínimo 8 caracteres, incluindo letras e números.';
    } else if (!usuario || !email) {
      erro = 'Por favor, preencha todos os campos obrigatórios.';
    } else {
      const existe = db.usuarios.find(
        x => x.nomeUsuario.toLowerCase() === usuario.toLowerCase() || (x.emailUsuario && x.emailUsuario.toLowerCase() === email.toLowerCase())
      );
      if (existe) {
        erro = 'Este nome de usuário ou e-mail já está cadastrado no sistema.';
      } else {
        const novoId = db.usuarios.reduce((m, x) => Math.max(m, x.idUsuario), 0) + 1;
        const senhaHash = hashPassword(senha);
        const novoU = {
          idUsuario: novoId,
          nomeUsuario: usuario,
          emailUsuario: email,
          senhaUsuario: senhaHash,
          planoAssinatura: planoEscolhido,
          cicloPlano: 'MENSAL',
          validadePlano: addDaysStr(30),
          dataAceiteTermos: addDaysDateTimeStr(0),
          apiToken: 'mvm_live_' + crypto.randomBytes(8).toString('hex'),
          tokenRecuperacao: null,
          expiraRecuperacao: null,
          temaPreferido: session.temaPreferido === 'dark' ? 'dark' : 'light',
          animacoesAtivas: session.animacoesAtivas !== false
        };
        db.usuarios.push(novoU);
        await saveDb(db);

        // Limpa qualquer resquício de sessão anterior para garantir isolamento total
        delete session.flash_plano;
        delete session.flash_mensagem;
        delete session.mensagem_movimento;
        delete session.recToken;
        delete session.recUserId;
        delete session.cicloPlano;
        delete session.validadePlano;

        session.usuarioLogado = usuario;
        session.emailUsuario = email;
        session.idUsuario = novoId;
        session.senhaHash = senhaHash;
        session.planoUsuario = planoEscolhido;
        session.roleUsuario = usuario.toLowerCase() === 'admin' ? 'Administrador' : 'Operador';
        session.flash_dashboard = {
          tipo: 'sucesso',
          texto: `Conta criada com sucesso! Seu ambiente isolado e zerado está pronto para <strong>${esc(usuario)}</strong>.`
        };
        return { redirect: '/index.php' };
      }
    }
  }

  const html = `
<div class="auth-wrapper">
    <div class="auth-card">
        <div class="auth-header">
            <a href="/docs/mascote.php" title="Conheça o Mascote Oficial MVM" style="display: inline-block; text-decoration: none;">
                <img src="/img/mascote_mvm.svg?v=5" alt="Mascote MVM Estoque" style="width: 84px; height: 84px; margin: 0 auto 12px; display: block; border-radius: 50%; box-shadow: 0 8px 24px rgba(0, 112, 74, 0.35); transition: transform 0.3s ease; object-fit: cover;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'">
            </a>
            <h1>Criar Nova Conta</h1>
            <p>Cadastre um novo operador no sistema MVM</p>
        </div>

        ${erro ? `
            <div class="alert-box error" style="margin-bottom: 20px;">
                <span>⚠️</span>
                <p>${esc(erro)}</p>
            </div>
        ` : ''}

        <form id="signupForm" action="/modulos/auth/criar_conta.php" method="POST">
            <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
            <div class="form-group">
                <label for="username">Nome de Usuário *</label>
                <input type="text" id="username" name="usuario" required placeholder="Escolha seu login de acesso">
            </div>
            <div class="form-group">
                <label for="email">E-mail Corporativo *</label>
                <input type="email" id="email" name="email" required placeholder="seu.email@empresa.com">
            </div>
            <div class="form-group">
                <label for="password">Senha de Acesso *</label>
                <input type="password" id="password" name="senha" required minlength="8" placeholder="Mínimo 8 caracteres">
            </div>
            <div class="form-group">
                <label for="confirmPassword">Confirmar Senha *</label>
                <input type="password" id="confirmPassword" required placeholder="Digite a senha novamente">
            </div>
            <div class="form-group">
                <label for="plano">Plano de Assinatura (<a href="/modulos/planos/planos.php" style="color: var(--primary); text-decoration: none; font-weight: 700;">Comparar planos</a>)</label>
                <select id="plano" name="plano">
                    <option value="ESSENCIAL" ${planoPre === 'ESSENCIAL' ? 'selected' : ''}>📦 Essencial — R$ 1.499,00/mês (Pequenas empresas • Até 100 produtos)</option>
                    <option value="PADRAO" ${planoPre === 'PADRAO' ? 'selected' : ''}>⭐ Padrão Comercial — R$ 3.499,00/mês (Médias empresas • Mais Popular)</option>
                    <option value="PREMIUM" ${planoPre === 'PREMIUM' ? 'selected' : ''}>👑 Premium Enterprise — Preços a consultar (Grandes empresas • Sob medida)</option>
                </select>
            </div>

            <div class="form-group" style="margin-top: 12px; margin-bottom: 18px;">
                <label style="display: flex; align-items: flex-start; gap: 10px; font-size: 12.5px; font-weight: 500; color: var(--text-muted); cursor: pointer; line-height: 1.45; background: var(--bg-subtle); padding: 12px 14px; border-radius: var(--radius-sm); border: 1px solid var(--border);">
                    <input type="checkbox" id="aceitou_termos" name="aceitou_termos" value="1" required style="width: 17px; height: 17px; margin-top: 2px; accent-color: var(--primary); cursor: pointer; flex-shrink: 0;">
                    <span>
                        Li e concordo com os <a href="javascript:void(0)" onclick="document.getElementById('modal-termos-uso').classList.add('active')" style="color: var(--primary); font-weight: 700; text-decoration: underline;">Termos e Condições de Uso</a> e a <a href="javascript:void(0)" onclick="document.getElementById('modal-termos-uso').classList.add('active')" style="color: var(--primary); font-weight: 700; text-decoration: underline;">Política de Privacidade (LGPD)</a> do Sistema MVM Estoque. *
                    </span>
                </label>
            </div>

            <button type="submit" class="btn-primary" style="width: 100%; justify-content: center; padding: 12px; font-size: 14px;">Criar Minha Conta</button>
        </form>

        <div class="auth-footer">
            Já possui uma conta? <a href="/modulos/auth/login.php">Fazer Login</a>
        </div>
    </div>
</div>

<div id="modal-termos-uso" class="modal-container modal-dialog-center">
    <div class="confirm-dialog-card" style="max-width: 740px; text-align: left;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--border);">
            <div>
                <h3 style="margin: 0; font-size: 17px;">📜 Termos de Uso e Política de Privacidade — MVM Gestão de Estoque</h3>
                <p style="margin: 2px 0 0; font-size: 11.5px; color: var(--text-muted);">Última atualização: Novembro de 2026</p>
            </div>
            <button type="button" class="btn-close-drawer" onclick="document.getElementById('modal-termos-uso').classList.remove('active')">✕</button>
        </div>
        <div style="max-height: 400px; overflow-y: auto; font-size: 12.8px; color: var(--text-muted); line-height: 1.65; padding: 14px 16px; background: var(--bg-subtle); border: 1px solid var(--border); border-radius: var(--radius-sm);">
            <p>Este documento estabelece as regras de utilização da plataforma SaaS (Software as a Service) <strong>MVM Gestão de Estoque</strong> e esclarece como os dados pessoais e empresariais são coletados, protegidos e tratados em conformidade com a Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018) e o Marco Civil da Internet (Lei nº 12.965/2014).</p>

            <h4 style="color: var(--primary); margin: 14px 0 6px; font-size: 13.5px;">Parte I — Termos e Condições de Uso</h4>

            <p><strong>1. Objeto e Aceitação</strong><br>
            O presente instrumento regula o acesso e a utilização da plataforma MVM Gestão de Estoque, voltada ao controle de inventário, movimentações de produtos, gestão de cadastros e emissão de recibos operacionais. Ao marcar a caixa de confirmação no momento do cadastro ou utilizar o sistema, o usuário declara ter lido, compreendido e manifestado seu consentimento livre, expresso e informado com todas as disposições deste documento.</p>

            <p><strong>2. Cadastro, Credenciais e Uso Adequado</strong><br>
            O usuário é integralmente responsável pela veracidade e atualização dos dados fornecidos no cadastro, bem como pela guarda e sigilo de suas credenciais de acesso (login e senha).<br>
            Toda ação executada dentro da plataforma por meio das credenciais de um operador será presumida como de sua autoria.<br>
            É estritamente proibido utilizar o sistema para fins ilícitos, tentar burlar mecanismos de autenticação, realizar engenharia reversa, compartilhar acessos individuais não autorizados ou comprometer a estabilidade da infraestrutura.</p>

            <p><strong>3. Planos, Assinatura, Upgrade e Cancelamento</strong><br>
            O acesso à plataforma é disponibilizado por meio dos planos <strong>Essencial</strong>, <strong>Padrão</strong> e <strong>Premium</strong>, cujos limites de recursos, operadores e funcionalidades são detalhados na página de contratação.<br>
            <strong>Sem fidelidade:</strong> Nenhum dos planos possui cláusula de fidelidade ou multa rescisória.<br>
            <strong>Alteração de plano:</strong> O usuário pode realizar o upgrade ou downgrade entre os planos a qualquer momento, com ajuste proporcional ou aplicação no ciclo de faturamento seguinte, conforme a regra vigente no painel financeiro.<br>
            <strong>Cancelamento:</strong> O cancelamento pode ser efetuado a qualquer momento pelo próprio usuário, interrompendo cobranças futuras a partir do próximo ciclo.</p>

            <p><strong>4. Propriedade Intelectual</strong><br>
            Todo o código-fonte, arquitetura, interface, marca, logotipos e funcionalidades do MVM Gestão de Estoque são de propriedade exclusiva de seus desenvolvedores. A assinatura concede apenas uma licença de uso revogável, não exclusiva e intransferível. Todos os dados, cadastros e relatórios inseridos pelo usuário permanecem de propriedade exclusiva do respectivo usuário.</p>

            <p><strong>5. Limitação de Responsabilidade e Disponibilidade</strong><br>
            Empregamos boas práticas de hospedagem e segurança para manter a alta disponibilidade do serviço, mas não garantimos operação ininterrupta em casos de manutenção programada, falhas de conexão do usuário ou instabilidades em provedores externos de nuvem.<br>
            O MVM Gestão de Estoque é uma ferramenta de apoio operacional e não substitui sistemas fiscais ou contábeis oficiais, não se responsabilizando por prejuízos financeiros, divergências de inventário ou perdas comerciais decorrentes de lançamentos incorretos, exclusões acidentais ou falhas operacionais cometidas pelos próprios operadores da conta.</p>

            <h4 style="color: var(--primary); margin: 16px 0 6px; font-size: 13.5px;">Parte II — Segurança e Política de Privacidade (LGPD)</h4>

            <p><strong>6. Papéis no Tratamento de Dados (Controlador vs. Operador)</strong><br>
            <strong>Dados da Conta e Assinatura (Controlador):</strong> Em relação aos dados cadastrais e financeiros do próprio assinante e de seus operadores (nome, e-mail, credenciais de acesso e dados de cobrança), a MVM Gestão de Estoque atua como Controladora.<br>
            <strong>Dados Operacionais de Terceiros (Operadora):</strong> Em relação aos dados de clientes, fornecedores, produtos e movimentações inseridos pelos usuários dentro de seus respectivos ambientes isolados, o usuário assinante atua como Controlador e a MVM Gestão de Estoque atua exclusivamente como Operadora, processando tais informações estritamente para executar as rotinas de inventário e emissão de recibos contratadas.</p>

            <p><strong>7. Dados Coletados e Finalidades</strong><br>
            Coletamos apenas os dados estritamente necessários para a operação segura do sistema:</p>
            <table style="width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 11.8px; background: var(--card);">
                <thead>
                    <tr style="background: var(--bg-subtle); color: var(--text);">
                        <th style="padding: 8px; border: 1px solid var(--border); text-align: left;">Categoria de Dados</th>
                        <th style="padding: 8px; border: 1px solid var(--border); text-align: left;">Exemplos de Informações</th>
                        <th style="padding: 8px; border: 1px solid var(--border); text-align: left;">Finalidade e Base Legal (LGPD)</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td style="padding: 8px; border: 1px solid var(--border); font-weight: 700; color: var(--text);">Cadastro e Operadores</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Nome completo, e-mail, telefone, perfil de permissão e senha (armazenada em formato criptografado/hash).</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Criação de conta, autenticação segura e controle de acesso (Execução de contrato — Art. 7º, V).</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid var(--border); font-weight: 700; color: var(--text);">Operacionais (Inventário)</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Cadastros de clientes e fornecedores (nome/razão social, CPF/CNPJ, contato), entradas/saídas de estoque e recibos emitidos.</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Execução das rotinas de inventário e emissão de recibos (Execução de contrato — Art. 7º, V).</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid var(--border); font-weight: 700; color: var(--text);">Assinatura e Cobrança</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Plano contratado (Essencial, Padrão ou Premium), histórico de faturas e status de pagamento (processados via gateway seguro; não armazenamos dados completos de cartão).</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Gestão financeira e obrigações fiscais (Execução de contrato e obrigação legal — Art. 7º, II e V).</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px; border: 1px solid var(--border); font-weight: 700; color: var(--text);">Auditoria e Segurança</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Registros de movimentação Kardex (data, hora, item alterado e operador), endereço IP e tokens de sessão/CSRF.</td>
                        <td style="padding: 8px; border: 1px solid var(--border);">Rastreabilidade do estoque, prevenção a fraudes e guarda legal (Legítimo interesse e obrigação legal — Art. 7º, II e IX).</td>
                    </tr>
                </tbody>
            </table>

            <p><strong>8. Isolamento de Ambiente e Segurança da Informação</strong><br>
            A plataforma adota arquitetura multi-tenant com medidas técnicas rigorosas de proteção:<br>
            <strong>Isolamento Lógico:</strong> Cada conta/organização opera em ambiente logicamente isolado, impedindo que outros usuários da plataforma visualizem ou acessem seus registros.<br>
            <strong>Criptografia e Proteção de Sessão:</strong> As senhas são armazenadas com criptografia irreversível (hash), as comunicações são cifradas via HTTPS/TLS e as requisições são protegidas contra ataques de falsificação por meio de tokens CSRF (Cross-Site Request Forgery).<br>
            <strong>Auditoria Kardex:</strong> Todas as movimentações críticas de estoque geram histórico imutável de auditoria para rastreabilidade operacional do próprio assinante.</p>

            <p><strong>9. Compartilhamento de Dados e Cookies</strong><br>
            <strong>Sem comercialização:</strong> A MVM Gestão de Estoque não vende, aluga ou comercializa dados pessoais ou empresariais sob nenhuma hipótese. O compartilhamento ocorre apenas com provedores essenciais de infraestrutura em nuvem, gateways de pagamento (para processar os planos) ou mediante requisição legal/judicial.<br>
            <strong>Cookies:</strong> Utilizamos apenas cookies e armazenamento local estritamente necessários para manter a sessão autenticada do operador e validar tokens de segurança (CSRF), sem rastreamento publicitário de terceiros.</p>

            <p><strong>10. Retenção, Exclusão e Direitos dos Titulares (Art. 18 da LGPD)</strong><br>
            O usuário pode solicitar a qualquer momento a confirmação de tratamento, acesso, correção (disponível no próprio painel), exportação/portabilidade ou eliminação de seus dados cadastrais.<br>
            Após o cancelamento da assinatura, recomenda-se a exportação prévia dos relatórios. Os dados operacionais serão excluídos ou anonimizados após o encerramento definitivo da conta, ressalvados os registros mínimos de acesso (logs) mantidos pelo prazo legal de 6 meses conforme o Art. 15 do Marco Civil da Internet e obrigações fiscais aplicáveis.<br>
            Solicitações de exclusão feitas por clientes ou fornecedores cadastrados por um assinante devem ser tratadas diretamente pelo próprio assinante (Controlador) dentro do sistema.</p>

            <h4 style="color: var(--primary); margin: 16px 0 6px; font-size: 13.5px;">Parte III — Disposições Gerais e Foro</h4>

            <p style="margin-bottom: 0;"><strong>11. Atualizações, Contato (DPO) e Foro</strong><br>
            Este documento poderá ser atualizado periodicamente para refletir melhorias técnicas ou adequações legais, sendo as alterações relevantes comunicadas na plataforma. Dúvidas ou solicitações relacionadas à privacidade e à LGPD podem ser enviadas ao Encarregado pelo Tratamento de Dados (DPO) através do canal oficial de suporte indicado no rodapé do sistema. Fica eleito o foro da comarca de domicílio do responsável pela plataforma no Brasil para dirimir quaisquer controvérsias oriundas deste instrumento.</p>
        </div>
        <div class="confirm-dialog-actions" style="margin-top: 16px;">
            <button type="button" class="btn-secondary" onclick="document.getElementById('modal-termos-uso').classList.remove('active')">Fechar</button>
            <button type="button" class="btn-primary" onclick="document.getElementById('aceitou_termos').checked = true; document.getElementById('modal-termos-uso').classList.remove('active');">✓ Li e Aceito os Termos</button>
        </div>
    </div>
</div>`;

  return { html: renderLayout('MVM - Criar Conta', 'criar_conta.php', session, html) };
}

async function handleEsqueciSenha(req, body, db, session) {
  let msgErro = '';
  let identificadorDigitado = '';

  if (req.method === 'POST') {
    const identificador = String(body.identificador || '').trim();
    identificadorDigitado = identificador;

    if (!identificador) {
      msgErro = 'Por favor, informe seu e-mail cadastrado ou nome de usuário.';
    } else {
      const u = db.usuarios.find(
        x => String(x.nomeUsuario || '').toLowerCase() === identificador.toLowerCase()
          || (x.emailUsuario && String(x.emailUsuario).toLowerCase() === identificador.toLowerCase())
      );

      if (!u) {
        msgErro = 'Nenhuma conta foi encontrada com este e-mail ou nome de usuário.';
      } else if (!u.emailUsuario || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(u.emailUsuario).trim())) {
        msgErro = `A conta "${u.nomeUsuario}" não possui um endereço de e-mail válido cadastrado. Atualize o e-mail em Meu Perfil.`;
      } else {
        const codigo = String(crypto.randomInt(100000, 1000000));
        const codigoHash = crypto.createHash('sha256').update(codigo).digest('hex');

        u.tokenRecuperacao = codigoHash;
        u.expiraRecuperacao = Date.now() + 30 * 60 * 1000;
        await saveDb(db);

        const host = (req.headers && req.headers.host) || 'mvm-estoque.vercel.app';
        const proto = (req.headers && req.headers['x-forwarded-proto']) || 'https';
        const linkAbsoluto = `${proto}://${host}/modulos/auth/redefinir_senha.php?identificador=${encodeURIComponent(u.emailUsuario)}&codigo=${encodeURIComponent(codigo)}`;

        const envio = await enviarEmailRecuperacaoSenha({
          emailDestino: u.emailUsuario,
          nomeUsuario: u.nomeUsuario,
          codigo,
          linkDireto: linkAbsoluto
        });

        if (envio.ok) {
          session.flash_recuperacao = {
            tipo: 'sucesso',
            texto: `Enviamos um código de 6 dígitos para <strong>${esc(u.emailUsuario)}</strong>. Confira sua caixa de entrada (e spam) e digite o código abaixo (válido por 30 minutos).`
          };
          return { redirect: `/modulos/auth/redefinir_senha.php?identificador=${encodeURIComponent(u.emailUsuario)}` };
        } else {
          msgErro = `Não foi possível enviar o e-mail de recuperação para ${u.emailUsuario}: ${envio.error || 'erro de comunicação SMTP'}`;
        }
      }
    }
  }

  const html = `
<div class="auth-wrapper">
    <div class="auth-card">
        <div class="auth-header">
            <a href="/docs/mascote.php" title="Conheça o Mascote Oficial MVM" style="display: inline-block; text-decoration: none;">
                <img src="/img/mascote_mvm.svg?v=5" alt="Mascote MVM Estoque" style="width: 84px; height: 84px; margin: 0 auto 12px; display: block; border-radius: 50%; box-shadow: 0 8px 24px rgba(0, 112, 74, 0.35); transition: transform 0.3s ease; object-fit: cover;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'">
            </a>
            <h1>Esqueci Minha Senha</h1>
            <p>Informe seu e-mail cadastrado ou nome de usuário para receber o código de redefinição por e-mail</p>
        </div>

        ${msgErro ? `<div class="alert-box error" style="margin-bottom:20px;"><span>⚠️</span><p>${esc(msgErro)}</p></div>` : ''}

        <form action="/modulos/auth/esqueci_senha.php" method="POST">
            <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
            <div class="form-group">
                <label for="identificador">E-mail Cadastrado ou Usuário *</label>
                <input type="text" id="identificador" name="identificador" required autofocus placeholder="Ex: seu.email@empresa.com ou admin" value="${esc(identificadorDigitado)}">
            </div>
            <button type="submit" class="btn-primary" style="width:100%; justify-content:center; padding:12px; font-size:14px; margin-top:6px;">
                <span>📧</span> Enviar Código de Recuperação
            </button>
        </form>

        <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: var(--text-muted);">
            <a href="/modulos/auth/login.php" style="font-weight: 700;">← Voltar para o Login</a>
            <a href="/modulos/auth/redefinir_senha.php" style="font-weight: 600;">Já tenho um código</a>
        </div>
    </div>
</div>`;

  return { html: renderLayout('MVM - Recuperar Senha', 'esqueci_senha.php', session, html) };
}

async function handleRedefinirSenha(req, body, query, db, session) {
  let identificadorVal = String(query.identificador || '').trim();
  let codigoVal = String(query.codigo || '').replace(/\D/g, '').slice(0, 6);
  let erro = '';

  const flashRec = session.flash_recuperacao;
  delete session.flash_recuperacao;

  if (req.method === 'POST') {
    const identificador = String(body.identificador || '').trim();
    const codigo = String(body.codigo || '').replace(/\D/g, '').trim();
    const novaSenha = String(body.nova_senha || '');
    const confirmar = String(body.confirmar_senha || '');

    identificadorVal = identificador;
    codigoVal = codigo;

    if (!identificador || !codigo || !novaSenha) {
      erro = 'Preencha todos os campos obrigatórios.';
    } else if (codigo.length !== 6) {
      erro = 'O código de verificação deve conter exatamente 6 dígitos numéricos.';
    } else if (novaSenha.length < 8) {
      erro = 'A nova senha deve ter no mínimo 8 caracteres.';
    } else if (novaSenha !== confirmar) {
      erro = 'As senhas digitadas não coincidem.';
    } else {
      const user = db.usuarios.find(
        x => String(x.nomeUsuario || '').toLowerCase() === identificador.toLowerCase()
          || (x.emailUsuario && String(x.emailUsuario).toLowerCase() === identificador.toLowerCase())
      );

      const codigoHash = crypto.createHash('sha256').update(codigo).digest('hex');
      const expiraMs = Number(user && user.expiraRecuperacao ? user.expiraRecuperacao : 0);

      if (!user || !user.tokenRecuperacao) {
        erro = 'Nenhuma solicitação de redefinição ativa foi encontrada para este usuário. Solicite um novo código.';
      } else if (!safeEqualHex(user.tokenRecuperacao, codigoHash)) {
        erro = 'Código de verificação incorreto. Confira o código de 6 dígitos enviado para o seu e-mail.';
      } else if (!expiraMs || Date.now() > expiraMs) {
        erro = 'Este código de recuperação expirou (validade de 30 minutos). Solicite um novo código.';
      } else {
        user.senhaUsuario = hashPassword(novaSenha);
        user.tokenRecuperacao = null;
        user.expiraRecuperacao = null;
        await saveDb(db);

        delete session.login_tentativas;
        delete session.login_bloqueado_ate;
        delete session.recToken;
        delete session.recUserId;
        session.flash_login = {
          tipo: 'sucesso',
          texto: `Senha redefinida com sucesso para "${user.nomeUsuario}"! Faça login com sua nova senha.`
        };
        return { redirect: '/modulos/auth/login.php' };
      }
    }
  }

  const html = `
<div class="auth-wrapper">
    <div class="auth-card">
        <div class="auth-header">
            <a href="/docs/mascote.php" title="Conheça o Mascote Oficial MVM" style="display: inline-block; text-decoration: none;">
                <img src="/img/mascote_mvm.svg?v=5" alt="Mascote MVM Estoque" style="width: 84px; height: 84px; margin: 0 auto 12px; display: block; border-radius: 50%; box-shadow: 0 8px 24px rgba(0, 112, 74, 0.35); transition: transform 0.3s ease; object-fit: cover;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'">
            </a>
            <h1>Criar Nova Senha</h1>
            <p>Digite o código de 6 dígitos recebido no seu e-mail e defina sua nova senha de acesso</p>
        </div>

        ${flashRec ? `
            <div class="alert-box ${flashRec.tipo === 'sucesso' ? 'success' : 'error'}" style="margin-bottom:20px;">
                <span>${flashRec.tipo === 'sucesso' ? '✅' : '⚠️'}</span>
                <p>${flashRec.texto}</p>
            </div>
        ` : ''}

        ${erro ? `<div class="alert-box error" style="margin-bottom:20px;"><span>⚠️</span><p>${esc(erro)}</p></div>` : ''}

        <form action="/modulos/auth/redefinir_senha.php" method="POST" onsubmit="return validarConfirmacaoSenha(event)">
            <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
            <div class="form-group">
                <label for="identificador">E-mail ou Nome de Usuário *</label>
                <input type="text" id="identificador" name="identificador" required value="${esc(identificadorVal)}" placeholder="Digite seu e-mail ou usuário...">
            </div>

            <div class="form-group">
                <label for="codigo">Código de Segurança (6 dígitos) *</label>
                <input type="text" id="codigo" name="codigo" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" required value="${esc(codigoVal)}" placeholder="000000" style="font-family: 'JetBrains Mono', monospace; font-size: 18px; font-weight: 800; letter-spacing: 5px; text-align: center;" ${codigoVal ? '' : 'autofocus'}>
            </div>

            <div class="form-group">
                <label for="nova_senha">Nova Senha de Acesso *</label>
                <input type="password" id="nova_senha" name="nova_senha" minlength="8" required placeholder="Mínimo 8 caracteres" ${codigoVal ? 'autofocus' : ''}>
            </div>

            <div class="form-group">
                <label for="confirmar_senha">Confirmar Nova Senha *</label>
                <input type="password" id="confirmar_senha" name="confirmar_senha" minlength="8" required placeholder="Digite a nova senha novamente">
            </div>

            <button type="submit" class="btn-primary" style="width:100%; justify-content:center; padding:12px; font-size:14px; margin-top:6px;">
                <span>🔑</span> Salvar Nova Senha
            </button>
        </form>

        <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: var(--text-muted);">
            <a href="/modulos/auth/esqueci_senha.php" style="font-weight: 600;">Reenviar código</a>
            <a href="/modulos/auth/login.php" style="font-weight: 700;">Voltar ao Login</a>
        </div>
    </div>
</div>
<script>
    function validarConfirmacaoSenha(e) {
        const s1 = document.getElementById('nova_senha').value;
        const s2 = document.getElementById('confirmar_senha').value;
        if (s1.length < 8) {
            alert('A nova senha deve ter pelo menos 8 caracteres.');
            e.preventDefault();
            return false;
        }
        if (s1 !== s2) {
            alert('As senhas digitadas não coincidem.');
            e.preventDefault();
            return false;
        }
        return true;
    }
</script>`;

  return { html: renderLayout('MVM - Redefinir Senha', 'redefinir_senha.php', session, html) };
}

async function handlePlanos(req, body, db, session) {
  const idUsuario = session.usuarioLogado ? (Number(session.idUsuario) || 1) : 0;
  const userObj = db.usuarios.find(u => u.idUsuario === (idUsuario || 1)) || db.usuarios[0];

  if (req.method === 'POST' && body.acao === 'assinar_plano') {
    const novoPlano = ['ESSENCIAL', 'PADRAO', 'PREMIUM'].includes(String(body.plano_escolhido || '').toUpperCase())
      ? String(body.plano_escolhido).toUpperCase()
      : 'ESSENCIAL';
    const novoCiclo = String(body.ciclo_escolhido || 'MENSAL').toUpperCase() === 'ANUAL' ? 'ANUAL' : 'MENSAL';
    const metodoPagamento = String(body.metodo_pagamento || 'PIX');
    const dias = novoCiclo === 'ANUAL' ? 365 : 30;
    const novaVal = addDaysStr(dias);

    userObj.planoAssinatura = novoPlano;
    userObj.cicloPlano = novoCiclo;
    userObj.validadePlano = novaVal;
    await saveDb(db);

    session.planoUsuario = novoPlano;
    session.cicloPlano = novoCiclo;
    session.validadePlano = novaVal;
    const nomesPlanos = {
      ESSENCIAL: 'Essencial (Básico)',
      PADRAO: 'Padrão (Comercial)',
      PREMIUM: 'Premium (Enterprise 4K BI & WMS)'
    };
    session.flash_plano = {
      tipo: 'sucesso',
      texto: `🎉 Assinatura confirmada via ${esc(metodoPagamento)}! Seu plano agora é <strong>${nomesPlanos[novoPlano]}</strong> (${novoCiclo}).`
    };
    return { redirect: '/modulos/planos/planos.php' };
  }

  const planoAtual = String(session.planoUsuario || userObj.planoAssinatura || 'PREMIUM').toUpperCase();
  const cicloAtual = String(session.cicloPlano || userObj.cicloPlano || 'MENSAL').toUpperCase();
  const validadePlano = session.validadePlano || userObj.validadePlano || addDaysStr(30);
  const flash = session.flash_plano;
  delete session.flash_plano;

  const html = `
<style>
    .pricing-hero { text-align: center; max-width: 720px; margin: 10px auto 28px; }
    .pricing-badge-top { display: inline-flex; align-items: center; gap: 6px; padding: 5px 14px; border-radius: 30px; font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; background: rgba(229, 9, 20, 0.12); color: #e50914; border: 1px solid rgba(229, 9, 20, 0.3); margin-bottom: 12px; }
    [data-theme="dark"] .pricing-badge-top { background: rgba(229, 9, 20, 0.2); color: #ff4d57; }
    .pricing-hero h1 { font-size: 30px; font-weight: 800; letter-spacing: -0.03em; color: var(--text); margin-bottom: 8px; }
    .pricing-hero p { font-size: 14.5px; color: var(--text-muted); line-height: 1.5; }
    .billing-toggle-bar { display: inline-flex; align-items: center; background: var(--card); border: 1px solid var(--border); padding: 5px; border-radius: 40px; margin-top: 18px; box-shadow: var(--shadow-sm); gap: 4px; }
    .billing-btn { border: none; background: transparent; color: var(--text-muted); font-size: 13px; font-weight: 700; padding: 8px 18px; border-radius: 30px; cursor: pointer; transition: all 0.2s ease; display: inline-flex; align-items: center; gap: 6px; }
    .billing-btn.active { background: var(--primary); color: #ffffff; box-shadow: 0 3px 10px rgba(99, 91, 255, 0.35); }
    .discount-pill { background: #10b981; color: #ffffff; font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 12px; text-transform: uppercase; }
    .pricing-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; align-items: stretch; margin-bottom: 36px; }
    .plan-card { background: var(--card); border: 1.5px solid var(--border); border-radius: 18px; padding: 0; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; box-shadow: var(--shadow-md); transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease; }
    .plan-card:hover { transform: translateY(-5px); box-shadow: var(--shadow-lg); }
    .plan-card.popular { border-color: #635bff; box-shadow: 0 12px 32px rgba(99, 91, 255, 0.16); }
    .plan-card.premium-tier { border-color: #e50914; box-shadow: 0 12px 34px rgba(229, 9, 20, 0.16); }
    .plan-card.is-current { outline: 3px solid #10b981; outline-offset: -3px; }
    .plan-banner { padding: 22px 24px 18px; color: #ffffff; position: relative; }
    .banner-essencial { background: linear-gradient(135deg, #1e293b 0%, #334155 100%); }
    .banner-padrao { background: linear-gradient(135deg, #4338ca 0%, #635bff 50%, #3b82f6 100%); }
    .banner-premium { background: linear-gradient(135deg, #7f1d1d 0%, #e50914 55%, #f59e0b 100%); }
    .plan-ribbon { position: absolute; top: 12px; right: 14px; background: rgba(255, 255, 255, 0.22); backdrop-filter: blur(6px); color: #ffffff; font-size: 10.5px; font-weight: 800; text-transform: uppercase; padding: 3px 10px; border-radius: 20px; letter-spacing: 0.5px; border: 1px solid rgba(255, 255, 255, 0.35); }
    .plan-banner h3 { font-size: 20px; font-weight: 800; margin-bottom: 3px; display: flex; align-items: center; gap: 8px; }
    .plan-banner span.plan-res { font-size: 12px; opacity: 0.9; font-weight: 600; }
    .plan-body { padding: 24px; flex: 1; display: flex; flex-direction: column; }
    .plan-price-box { margin-bottom: 20px; padding-bottom: 18px; border-bottom: 1px solid var(--border); }
    .plan-price-row { display: flex; align-items: baseline; gap: 4px; }
    .plan-currency { font-size: 16px; font-weight: 700; color: var(--text-muted); }
    .plan-amount { font-size: 36px; font-weight: 900; color: var(--text); letter-spacing: -0.03em; font-family: 'Plus Jakarta Sans', sans-serif; }
    .plan-period { font-size: 13px; color: var(--text-muted); font-weight: 600; }
    .plan-annual-note { font-size: 11.5px; color: #10b981; font-weight: 700; margin-top: 4px; min-height: 18px; }
    .plan-features { list-style: none; padding: 0; margin: 0 0 24px 0; display: flex; flex-direction: column; gap: 11px; flex: 1; }
    .plan-features li { font-size: 13px; color: var(--text); display: flex; align-items: flex-start; gap: 10px; line-height: 1.4; }
    .plan-features li .feat-check { color: #10b981; font-weight: 900; flex-shrink: 0; }
    .plan-features li.disabled { color: var(--text-light); text-decoration: line-through; opacity: 0.65; }
    .plan-features li.disabled .feat-check { color: var(--text-light); }
    .btn-plan-select { width: 100%; padding: 13px 18px; border-radius: 10px; font-size: 14px; font-weight: 800; border: none; cursor: pointer; transition: all 0.2s ease; text-align: center; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
    .btn-plan-essencial { background: var(--bg-subtle); color: var(--text); border: 1px solid var(--border); }
    .btn-plan-essencial:hover { background: var(--border); }
    .btn-plan-padrao { background: linear-gradient(135deg, #635bff 0%, #4338ca 100%); color: #ffffff; box-shadow: 0 4px 14px rgba(99, 91, 255, 0.35); }
    .btn-plan-padrao:hover { filter: brightness(1.08); color: #ffffff; }
    .btn-plan-premium { background: linear-gradient(135deg, #e50914 0%, #b91c1c 100%); color: #ffffff; box-shadow: 0 4px 14px rgba(229, 9, 20, 0.35); }
    .btn-plan-premium:hover { filter: brightness(1.08); color: #ffffff; }
    .btn-plan-current { background: rgba(16, 185, 129, 0.14); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); cursor: default; }
    .compare-table th, .compare-table td { padding: 13px 16px; border-bottom: 1px solid var(--border); font-size: 13px; }
    .compare-table th { background: var(--bg-subtle); font-weight: 800; text-transform: uppercase; font-size: 11.5px; color: var(--text-muted); }
    .compare-center { text-align: center; font-weight: 700; }
</style>

<div class="page-container">
    ${flash ? `
        <div class="alert-box ${flash.tipo === 'sucesso' ? 'success' : 'error'}">
            <span>${flash.tipo === 'sucesso' ? '🎉' : '⚠️'}</span>
            <p>${flash.texto}</p>
        </div>
    ` : ''}

    ${idUsuario > 0 ? `
        <div style="background: var(--card); border: 1px solid var(--border); border-left: 5px solid #10b981; border-radius: var(--radius); padding: 16px 22px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; box-shadow: var(--shadow-sm);">
            <div style="display: flex; align-items: center; gap: 14px;">
                <div style="width: 44px; height: 44px; border-radius: 10px; background: rgba(16, 185, 129, 0.12); color: #10b981; display: flex; align-items: center; justify-content: center; font-size: 22px;">
                    ${planoAtual === 'PREMIUM' ? '👑' : (planoAtual === 'PADRAO' ? '⭐' : '📦')}
                </div>
                <div>
                    <div style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: var(--text-muted);">Sua Assinatura Ativa</div>
                    <div style="font-size: 16px; font-weight: 800; color: var(--text);">
                        Plano MVM ${esc(planoAtual)} <span class="status-pill success" style="margin-left: 6px;">Ativo • Ciclo ${esc(cicloAtual)}</span>
                    </div>
                </div>
            </div>
            <div style="font-size: 12.5px; color: var(--text-muted);">
                Próxima renovação: <strong>${esc(formatDateBR(validadePlano))}</strong>
                &bull; Cancele ou altere quando quiser, sem multa.
            </div>
        </div>
    ` : ''}

    <div class="pricing-hero">
        <span class="pricing-badge-top">💎 MVM SaaS • Assinatura Flexível</span>
        <h1>Escolha o plano ideal para a sua operação</h1>
        <p>Assim como no streaming, você pode fazer upgrade, downgrade ou cancelar a qualquer momento. Sem fidelidade e com ativação imediata.</p>

        <div class="billing-toggle-bar">
            <button type="button" class="billing-btn active" id="btn-ciclo-mensal" onclick="alternarCiclo('MENSAL')">
                Cobrança Mensal
            </button>
            <button type="button" class="billing-btn" id="btn-ciclo-anual" onclick="alternarCiclo('ANUAL')">
                Cobrança Anual <span class="discount-pill">Economize 20%</span>
            </button>
        </div>
    </div>

    <div class="pricing-grid">
        <!-- 1. PLANO ESSENCIAL -->
        <div class="plan-card ${idUsuario > 0 && planoAtual === 'ESSENCIAL' ? 'is-current' : ''}">
            <div>
                <div class="plan-banner banner-essencial">
                    <span class="plan-ribbon">Pequenas Empresas • 720p</span>
                    <h3>📦 Essencial</h3>
                    <span class="plan-res">Para pequenas empresas e comércios iniciando o controle</span>
                </div>
                <div class="plan-body">
                    <div class="plan-price-box">
                        <div class="plan-price-row">
                            <span class="plan-currency">R$</span>
                            <span class="plan-amount" data-mensal="1.499,00" data-anual="1.199,00">1.499,00</span>
                            <span class="plan-period">/mês</span>
                        </div>
                        <div class="plan-annual-note" data-note-mensal="Faturado mensalmente sem fidelidade" data-note-anual="R$ 14.388,00/ano (Economia de R$ 3.600,00)">
                            Faturado mensalmente sem fidelidade
                        </div>
                    </div>
                    <ul class="plan-features">
                        <li><span class="feat-check">✓</span> <span>Até <strong>100 produtos</strong> cadastrados no catálogo</span></li>
                        <li><span class="feat-check">✓</span> <span>Registro de <strong>Entradas, Saídas e Estornos</strong></span></li>
                        <li><span class="feat-check">✓</span> <span>Emissão de <strong>Recibo Térmico (80mm/A4)</strong></span></li>
                        <li><span class="feat-check">✓</span> <span>Carteira de Clientes e Fornecedores</span></li>
                        <li><span class="feat-check">✓</span> <span><strong>1 Operador</strong> conectado</span></li>
                        <li class="disabled"><span class="feat-check">✕</span> <span>Controle de Lotes, Validade (FEFO) e Kardex</span></li>
                        <li class="disabled"><span class="feat-check">✕</span> <span>Dashboard Power BI, Curva ABC e WMS</span></li>
                    </ul>
                </div>
            </div>
            <div style="padding: 0 24px 24px;">
                ${idUsuario > 0 && planoAtual === 'ESSENCIAL' ? `
                    <button type="button" class="btn-plan-select btn-plan-current" disabled>✓ Seu Plano Atual</button>
                ` : idUsuario > 0 ? `
                    <button type="button" class="btn-plan-select btn-plan-essencial" onclick="abrirCheckoutPlano('ESSENCIAL', 'Essencial', '1.499,00', '1.199,00')">Mudar para Essencial</button>
                ` : `
                    <a href="/modulos/auth/criar_conta.php?plano=ESSENCIAL" class="btn-plan-select btn-plan-essencial">Começar com Essencial</a>
                `}
            </div>
        </div>

        <!-- 2. PLANO PADRÃO -->
        <div class="plan-card popular ${idUsuario > 0 && planoAtual === 'PADRAO' ? 'is-current' : ''}">
            <div>
                <div class="plan-banner banner-padrao">
                    <span class="plan-ribbon">🔥 Médias Empresas • Full HD</span>
                    <h3>⭐ Padrão Comercial</h3>
                    <span class="plan-res">Para médias empresas, lojas e distribuidoras em expansão</span>
                </div>
                <div class="plan-body">
                    <div class="plan-price-box">
                        <div class="plan-price-row">
                            <span class="plan-currency">R$</span>
                            <span class="plan-amount" data-mensal="3.499,00" data-anual="2.799,00">3.499,00</span>
                            <span class="plan-period">/mês</span>
                        </div>
                        <div class="plan-annual-note" data-note-mensal="Faturado mensalmente sem fidelidade" data-note-anual="R$ 33.588,00/ano (Economia de R$ 8.400,00)">
                            Faturado mensalmente sem fidelidade
                        </div>
                    </div>
                    <ul class="plan-features">
                        <li><span class="feat-check">✓</span> <span>Até <strong>1.000 produtos</strong> com fotos</span></li>
                        <li><span class="feat-check">✓</span> <span>Controle de <strong>Lotes e Validade (FEFO)</strong></span></li>
                        <li><span class="feat-check">✓</span> <span><strong>Ficha Kardex Contábil</strong> (CMP) + Etiquetas EAN</span></li>
                        <li><span class="feat-check">✓</span> <span>Exportação oficial em <strong>Excel (.xlsx) e PDF</strong></span></li>
                        <li><span class="feat-check">✓</span> <span>Alertas automáticos de estoque por <strong>E-mail</strong></span></li>
                        <li><span class="feat-check">✓</span> <span>Até <strong>3 Operadores</strong> simultâneos</span></li>
                        <li class="disabled"><span class="feat-check">✕</span> <span>Roteirização WMS + API RESTful Ilimitada</span></li>
                    </ul>
                </div>
            </div>
            <div style="padding: 0 24px 24px;">
                ${idUsuario > 0 && planoAtual === 'PADRAO' ? `
                    <button type="button" class="btn-plan-select btn-plan-current" disabled>✓ Seu Plano Atual</button>
                ` : idUsuario > 0 ? `
                    <button type="button" class="btn-plan-select btn-plan-padrao" onclick="abrirCheckoutPlano('PADRAO', 'Padrão Comercial', '3.499,00', '2.799,00')"><span>⚡</span> Assinar Plano Padrão</button>
                ` : `
                    <a href="/modulos/auth/criar_conta.php?plano=PADRAO" class="btn-plan-select btn-plan-padrao"><span>⚡</span> Começar com Padrão</a>
                `}
            </div>
        </div>

        <!-- 3. PLANO PREMIUM -->
        <div class="plan-card premium-tier ${idUsuario > 0 && planoAtual === 'PREMIUM' ? 'is-current' : ''}">
            <div>
                <div class="plan-banner banner-premium">
                    <span class="plan-ribbon">👑 Grandes Empresas • BI + WMS</span>
                    <h3>👑 Premium Enterprise</h3>
                    <span class="plan-res">Para grandes empresas: BI Executivo, WMS de Galpão e API</span>
                </div>
                <div class="plan-body">
                    <div class="plan-price-box">
                        <div class="plan-price-row">
                            <span class="plan-amount" data-mensal="Preços a consultar" data-anual="Preços a consultar" style="font-size: 26px; line-height: 1.2;">Preços a consultar</span>
                        </div>
                        <div class="plan-annual-note" data-note-mensal="Valor sob medida conforme o porte da empresa" data-note-anual="Condições especiais no contrato anual sob medida">
                            Valor sob medida conforme o porte da empresa
                        </div>
                    </div>
                    <ul class="plan-features">
                        <li><span class="feat-check">✓</span> <span>Produtos, Clientes e Vendas <strong>ILIMITADOS</strong></span></li>
                        <li><span class="feat-check">✓</span> <span><strong>Dashboard Power BI</strong> + Curva ABC (Pareto 80/20)</span></li>
                        <li><span class="feat-check">✓</span> <span><strong>Endereçamento WMS</strong> + Picking List de Galpão</span></li>
                        <li><span class="feat-check">✓</span> <span>Cotação inteligente via <strong>WhatsApp Direto</strong></span></li>
                        <li><span class="feat-check">✓</span> <span>Consulta Global <strong>EAN-13</strong> + API RESTful v1</span></li>
                        <li><span class="feat-check">✓</span> <span>Balanço Mensal Financeiro + Auditoria Cega</span></li>
                        <li><span class="feat-check">✓</span> <span><strong>Operadores Ilimitados</strong> + Suporte VIP 24/7</span></li>
                    </ul>
                </div>
            </div>
            <div style="padding: 0 24px 24px;">
                ${idUsuario > 0 && planoAtual === 'PREMIUM' ? `
                    <button type="button" class="btn-plan-select btn-plan-current" disabled>👑 Seu Plano Atual (Máximo)</button>
                ` : idUsuario > 0 ? `
                    <a href="mailto:mvm.centralestoque@gmail.com?subject=Proposta%20Plano%20Premium%20Enterprise%20-%20MVM%20Estoque" class="btn-plan-select btn-plan-premium"><span>👑</span> Consultar Valores</a>
                ` : `
                    <a href="mailto:mvm.centralestoque@gmail.com?subject=Proposta%20Plano%20Premium%20Enterprise%20-%20MVM%20Estoque" class="btn-plan-select btn-plan-premium"><span>👑</span> Consultar Valores</a>
                `}
            </div>
        </div>
    </div>

    <div class="table-card" style="margin-bottom: 30px;">
        <div style="padding: 18px 22px; border-bottom: 1px solid var(--border);">
            <h3 style="font-size: 16px; font-weight: 800; color: var(--text);">Comparativo Completo de Recursos por Plano</h3>
            <p style="font-size: 12.5px; color: var(--text-muted);">Confira em detalhes o que cada assinatura libera para sua empresa</p>
        </div>
        <div class="table-responsive">
            <table class="data-table compare-table">
                <thead>
                    <tr>
                        <th style="width: 40%;">Recurso / Capacidade</th>
                        <th class="compare-center" style="width: 20%;">📦 Essencial</th>
                        <th class="compare-center" style="width: 20%; color: var(--primary);">⭐ Padrão</th>
                        <th class="compare-center" style="width: 20%; color: #e50914;">👑 Premium</th>
                    </tr>
                </thead>
                <tbody>
                    <tr><td><strong>Limite de Produtos (SKUs)</strong></td><td class="compare-center">Até 100 itens</td><td class="compare-center">Até 1.000 itens</td><td class="compare-center" style="color: #10b981;">Ilimitado</td></tr>
                    <tr><td><strong>Operadores Simultâneos</strong></td><td class="compare-center">1 usuário</td><td class="compare-center">Até 3 usuários</td><td class="compare-center" style="color: #10b981;">Ilimitados</td></tr>
                    <tr><td><strong>PDV com Carrinho Multi-Itens &amp; Recibo Térmico</strong></td><td class="compare-center">✅</td><td class="compare-center">✅</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>Ficha Kardex (CMP) &amp; Controle de Validade FEFO</strong></td><td class="compare-center">—</td><td class="compare-center">✅</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>Gerador de Etiquetas de Gôndola (Código de Barras)</strong></td><td class="compare-center">—</td><td class="compare-center">✅</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>Alertas Automáticos de Estoque Baixo por E-mail</strong></td><td class="compare-center">—</td><td class="compare-center">✅</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>Dashboard Executivo Power BI &amp; Curva ABC (Pareto)</strong></td><td class="compare-center">—</td><td class="compare-center">—</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>Endereçamento Logístico WMS &amp; Picking List</strong></td><td class="compare-center">—</td><td class="compare-center">—</td><td class="compare-center">✅</td></tr>
                    <tr><td><strong>API RESTful v1 + Cadastro Rápido EAN-13 Global</strong></td><td class="compare-center">—</td><td class="compare-center">—</td><td class="compare-center">✅</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</div>

<div id="modal-checkout-plano" class="modal-container modal-dialog-center">
    <div class="confirm-dialog-card" style="max-width: 480px; text-align: left;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--border);">
            <div>
                <h3 style="margin: 0; font-size: 18px;">Finalizar Assinatura MVM</h3>
                <p style="margin: 2px 0 0; font-size: 12px; color: var(--text-muted);">Ativação instantânea na sua conta</p>
            </div>
            <button type="button" class="btn-close-drawer" onclick="fecharCheckoutPlano()">✕</button>
        </div>

        <form action="/modulos/planos/planos.php" method="POST">
            <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">
            <input type="hidden" name="acao" value="assinar_plano">
            <input type="hidden" name="plano_escolhido" id="input-plano-escolhido" value="PREMIUM">
            <input type="hidden" name="ciclo_escolhido" id="input-ciclo-escolhido" value="MENSAL">

            <div style="background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <div style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: var(--text-muted);">Plano Selecionado</div>
                    <strong id="checkout-nome-plano" style="font-size: 16px; color: var(--text);">Premium Enterprise</strong>
                    <div id="checkout-ciclo-label" style="font-size: 11.5px; color: #10b981; font-weight: 700;">Ciclo Mensal</div>
                </div>
                <div style="text-align: right;">
                    <strong id="checkout-valor-plano" style="font-size: 22px; font-weight: 900; color: var(--primary);">R$ 3.499,00</strong>
                    <div style="font-size: 11px; color: var(--text-muted);">/mês</div>
                </div>
            </div>

            <div class="form-group">
                <label>Forma de Pagamento *</label>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                    <label style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1.5px solid var(--primary); border-radius: 8px; cursor: pointer; background: var(--primary-subtle);" id="lbl-metodo-pix">
                        <input type="radio" name="metodo_pagamento" value="PIX Instantâneo" checked onchange="alternarMetodoPagamento('PIX')" style="width: auto;">
                        <span style="font-weight: 700; font-size: 12.5px;">⚡ PIX (Imediato)</span>
                    </label>
                    <label style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1.5px solid var(--border); border-radius: 8px; cursor: pointer;" id="lbl-metodo-cartao">
                        <input type="radio" name="metodo_pagamento" value="Cartão de Crédito" onchange="alternarMetodoPagamento('CARTAO')" style="width: auto;">
                        <span style="font-weight: 700; font-size: 12.5px;">💳 Cartão Crédito</span>
                    </label>
                </div>
            </div>

            <div id="box-pagamento-pix" style="text-align: center; background: var(--bg-subtle); border: 1px dashed var(--border); border-radius: 8px; padding: 14px; margin-bottom: 18px;">
                <div style="font-size: 12px; font-weight: 700; color: var(--text); margin-bottom: 6px;">Chave PIX Copia e Cola (CNPJ MVM SaaS):</div>
                <code style="display: block; padding: 8px; background: var(--card); border: 1px solid var(--border); border-radius: 6px; font-size: 11px; color: var(--primary); word-break: break-all;">00020126580014BR.GOV.BCB.PIX0136mvm.centralestoque@gmail.com5204000053039865802BR5913MVM ESTOQUE6009SAO PAULO62070503***6304ABCD</code>
                <span style="display: block; font-size: 11px; color: var(--text-muted); margin-top: 6px;">Liberação automática após confirmação</span>
            </div>

            <div id="box-pagamento-cartao" style="display: none; margin-bottom: 18px;">
                <div class="form-group" style="margin-bottom: 10px;">
                    <label>Número do Cartão</label>
                    <input type="text" placeholder="0000 0000 0000 0000" maxlength="19" value="4532 •••• •••• 8891" style="font-family: 'JetBrains Mono', monospace;">
                </div>
                <div class="form-row-2">
                    <div class="form-group" style="margin-bottom: 0;">
                        <label>Validade</label>
                        <input type="text" placeholder="MM/AA" maxlength="5" value="12/29" style="font-family: 'JetBrains Mono', monospace;">
                    </div>
                    <div class="form-group" style="margin-bottom: 0;">
                        <label>CVV</label>
                        <input type="text" placeholder="123" maxlength="4" value="999" style="font-family: 'JetBrains Mono', monospace;">
                    </div>
                </div>
            </div>

            <div class="confirm-dialog-actions">
                <button type="button" class="btn-secondary" onclick="fecharCheckoutPlano()">Cancelar</button>
                <button type="submit" class="btn-primary" style="justify-content: center;">
                    <span>🚀</span> Confirmar e Ativar Plano
                </button>
            </div>
        </form>
    </div>
</div>

<script>
    let cicloSelecionado = 'MENSAL';
    function alternarCiclo(ciclo) {
        cicloSelecionado = ciclo;
        document.getElementById('btn-ciclo-mensal').classList.toggle('active', ciclo === 'MENSAL');
        document.getElementById('btn-ciclo-anual').classList.toggle('active', ciclo === 'ANUAL');
        document.querySelectorAll('.plan-amount').forEach(el => {
            el.textContent = ciclo === 'ANUAL' ? el.getAttribute('data-anual') : el.getAttribute('data-mensal');
        });
        document.querySelectorAll('.plan-annual-note').forEach(el => {
            el.textContent = ciclo === 'ANUAL' ? el.getAttribute('data-note-anual') : el.getAttribute('data-note-mensal');
        });
    }
    function abrirCheckoutPlano(codigo, nome, valorMensal, valorAnual) {
        document.getElementById('input-plano-escolhido').value = codigo;
        document.getElementById('input-ciclo-escolhido').value = cicloSelecionado;
        document.getElementById('checkout-nome-plano').textContent = 'Plano ' + nome;
        document.getElementById('checkout-ciclo-label').textContent = cicloSelecionado === 'ANUAL' ? 'Ciclo Anual (20% de desconto aplicado)' : 'Ciclo Mensal (Sem fidelidade)';
        document.getElementById('checkout-valor-plano').textContent = 'R$ ' + (cicloSelecionado === 'ANUAL' ? valorAnual : valorMensal);
        const modal = document.getElementById('modal-checkout-plano');
        if (modal) {
            modal.classList.add('active');
            document.body.style.overflow = 'hidden';
        }
    }
    function fecharCheckoutPlano() {
        const modal = document.getElementById('modal-checkout-plano');
        if (modal) {
            modal.classList.remove('active');
            document.body.style.overflow = '';
        }
    }
    function alternarMetodoPagamento(metodo) {
        const isPix = metodo === 'PIX';
        document.getElementById('box-pagamento-pix').style.display = isPix ? 'block' : 'none';
        document.getElementById('box-pagamento-cartao').style.display = isPix ? 'none' : 'block';
        document.getElementById('lbl-metodo-pix').style.borderColor = isPix ? 'var(--primary)' : 'var(--border)';
        document.getElementById('lbl-metodo-pix').style.background = isPix ? 'var(--primary-subtle)' : 'transparent';
        document.getElementById('lbl-metodo-cartao').style.borderColor = !isPix ? 'var(--primary)' : 'var(--border)';
        document.getElementById('lbl-metodo-cartao').style.background = !isPix ? 'var(--primary-subtle)' : 'transparent';
    }
</script>`;

  return { html: renderLayout('Planos & Assinaturas MVM - Escolha seu Nível', 'planos.php', session, html) };
}

async function handlePerfil(req, body, db, session) {
  if (!session.usuarioLogado) {
    return { redirect: '/modulos/auth/login.php' };
  }

  const uid = Number(session.idUsuario) || 1;
  const user = db.usuarios.find(x => Number(x.idUsuario) === uid)
    || db.usuarios.find(x => String(x.nomeUsuario || '').toLowerCase() === String(session.usuarioLogado || '').toLowerCase());

  let erro = '';
  let sucesso = '';

  if (req.method === 'POST' && user) {
    const novoNome = String(body.nomeUsuario || '').trim();
    const novoEmail = String(body.emailUsuario || '').trim();
    const senhaAtual = String(body.senhaAtual || '');
    const novaSenha = String(body.novaSenha || '');
    const confSenha = String(body.confirmarSenha || '');
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (novoNome.length < 3) {
      erro = 'O nome de usuário deve ter pelo menos 3 caracteres.';
    } else if (!emailRegex.test(novoEmail)) {
      erro = 'Informe um endereço de e-mail válido.';
    } else {
      const duplicado = db.usuarios.some(
        x => Number(x.idUsuario) !== Number(user.idUsuario) && (
          String(x.nomeUsuario || '').toLowerCase() === novoNome.toLowerCase() ||
          String(x.emailUsuario || '').toLowerCase() === novoEmail.toLowerCase()
        )
      );

      if (duplicado) {
        erro = 'Já existe outra conta cadastrada com este nome de usuário ou e-mail.';
      } else {
        const alterarSenha = novaSenha !== '' || confSenha !== '';
        if (alterarSenha) {
          if (!verifyPassword(senhaAtual, user.senhaUsuario)) {
            erro = 'A senha atual informada está incorreta.';
          } else if (novaSenha.length < 3) {
            erro = 'A nova senha deve ter pelo menos 3 caracteres.';
          } else if (novaSenha !== confSenha) {
            erro = 'A nova senha e a confirmação não coincidem.';
          }
        }

        if (!erro) {
          user.nomeUsuario = novoNome;
          user.emailUsuario = novoEmail;
          if (alterarSenha) {
            user.senhaUsuario = hashPassword(novaSenha);
            session.senhaHash = user.senhaUsuario;
          }
          await saveDb(db);
          session.usuarioLogado = novoNome;
          session.emailUsuario = novoEmail;
          sucesso = alterarSenha
            ? 'Dados da conta e senha atualizados com sucesso!'
            : 'Informações do usuário atualizadas com sucesso!';
        }
      }
    }
  }

  const nomeExib = user ? user.nomeUsuario : session.usuarioLogado;
  const emailExib = user ? (user.emailUsuario || '') : (session.emailUsuario || '');
  const planoExib = String((user && user.planoAssinatura) || session.planoUsuario || 'ESSENCIAL').toUpperCase();
  const cicloExib = String((user && user.cicloPlano) || session.cicloPlano || 'MENSAL');
  const validadeExib = (user && user.validadePlano) || session.validadePlano || '';
  const apiTokenExib = (user && user.apiToken) || '';

  const html = `
<div class="container">
    <div class="page-header">
        <div>
            <h1>👤 Meu Perfil &amp; Dados da Conta</h1>
            <p>Atualize seu nome de usuário, e-mail principal de notificações e senha de acesso</p>
        </div>
        <div class="page-header-actions">
            <a href="/index.php" class="btn-secondary">← Voltar ao Dashboard</a>
            <a href="/modulos/planos/planos.php" class="btn-secondary">💎 Gerenciar Plano</a>
        </div>
    </div>

    ${erro ? `<div class="alert-box error" style="margin-bottom: 20px;"><span>⚠️</span><p>${esc(erro)}</p></div>` : ''}
    ${sucesso ? `<div class="alert-box success" style="margin-bottom: 20px;"><span>✅</span><p>${esc(sucesso)}</p></div>` : ''}

    <div style="display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 20px; align-items: start;">
        <div class="table-card" style="padding: 24px;">
            <form action="/modulos/auth/perfil.php" method="POST">
                <input type="hidden" name="csrf_token" value="${esc(session.csrf_token)}">

                <h3 style="margin: 0 0 16px; font-size: 16px;">📝 Informações Principais</h3>
                <div class="form-group" style="margin-bottom: 16px;">
                    <label for="nomeUsuario">Nome de Usuário *</label>
                    <input type="text" id="nomeUsuario" name="nomeUsuario" required minlength="3" maxlength="50" value="${esc(nomeExib)}" placeholder="Ex: admin">
                </div>

                <div class="form-group" style="margin-bottom: 22px;">
                    <label for="emailUsuario">E-mail Principal *</label>
                    <input type="email" id="emailUsuario" name="emailUsuario" required maxlength="255" value="${esc(emailExib)}" placeholder="seuemail@empresa.com">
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
                    <a href="/index.php" class="btn-secondary">Cancelar</a>
                    <button type="submit" class="btn-primary">💾 Salvar Alterações</button>
                </div>
            </form>
        </div>

        <div class="table-card" style="padding: 22px;">
            <h3 style="margin: 0 0 14px; font-size: 15px;">📊 Resumo da Conta</h3>
            <div style="display:flex; flex-direction:column; gap:12px; font-size:13px;">
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Plano Ativo</span>
                    <strong style="color:var(--primary); font-size:15px;">${esc(planoExib)}</strong>
                    <span style="color:var(--text-muted); font-size:12px;"> (${esc(cicloExib)})</span>
                </div>
                ${validadeExib ? `
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Validade do Plano</span>
                    <strong>${esc(validadeExib)}</strong>
                </div>` : ''}
                ${apiTokenExib ? `
                <div>
                    <span style="color:var(--text-muted); display:block; font-size:11px; text-transform:uppercase; font-weight:700;">Token API REST</span>
                    <code style="display:block; padding:8px; margin-top:4px; background:var(--bg-subtle); border:1px solid var(--border); border-radius:6px; font-size:11.5px; word-break:break-all;">${esc(apiTokenExib)}</code>
                </div>` : ''}
            </div>
        </div>
    </div>
</div>`;

  return { html: renderLayout('Meu Perfil - MVM Gestão de Estoque', 'perfil.php', session, html) };
}

async function handlePreferencias(req, body, db, session) {
  let tema = session.temaPreferido === 'dark' ? 'dark' : 'light';
  let animacoes = session.animacoesAtivas !== false;

  if (req.method === 'GET') {
    if (session.idUsuario) {
      const u = (db.usuarios || []).find(x => Number(x.idUsuario) === Number(session.idUsuario));
      if (u) {
        if (u.temaPreferido === 'dark' || u.temaPreferido === 'light') tema = u.temaPreferido;
        if (u.animacoesAtivas !== undefined && u.animacoesAtivas !== null) {
          animacoes = Boolean(u.animacoesAtivas) && u.animacoesAtivas !== 'false' && u.animacoesAtivas !== 0;
        }
      }
    }
    session.temaPreferido = tema;
    session.animacoesAtivas = animacoes;
    return { json: { ok: true, tema, animacoes } };
  }

  if (req.method !== 'POST') {
    return { statusCode: 405, json: { ok: false, erro: 'Método não permitido.' } };
  }

  if (body && body.tema !== undefined) {
    const t = String(body.tema).trim().toLowerCase();
    if (t === 'dark' || t === 'light') {
      tema = t;
    }
  }

  if (body && body.animacoes !== undefined) {
    if (typeof body.animacoes === 'boolean') {
      animacoes = body.animacoes;
    } else {
      const s = String(body.animacoes).trim().toLowerCase();
      animacoes = !['false', '0', 'off', 'no', 'disabled'].includes(s);
    }
  }

  session.temaPreferido = tema;
  session.animacoesAtivas = animacoes;

  let persistidoBanco = false;
  if (session.idUsuario) {
    const u = (db.usuarios || []).find(x => Number(x.idUsuario) === Number(session.idUsuario));
    if (u) {
      u.temaPreferido = tema;
      u.animacoesAtivas = animacoes;
      try {
        await saveDb(db);
        persistidoBanco = !db._supabase || db._supabaseHasUserPrefs !== false;
      } catch (e) {
        persistidoBanco = false;
      }
    }
  }

  return {
    json: {
      ok: true,
      tema,
      animacoes,
      persistido_banco: persistidoBanco
    }
  };
}

module.exports = {
  handleLogin,
  handleCriarConta,
  handleEsqueciSenha,
  handleRedefinirSenha,
  handlePlanos,
  handlePerfil,
  handlePreferencias
};
