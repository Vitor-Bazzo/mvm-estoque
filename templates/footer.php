    </main>
    <footer class="main-footer">
        <div>
            <strong>MVM Gestão de Estoque</strong> &bull; Sistema de Controle de Armazém &amp; Inteligência Comercial
        </div>
        <div>
            Desenvolvido por: Vitor A., Murilo B. e Murilo D. &bull; <?= date('Y'); ?>
        </div>
    </footer>
    <?php if (isset($_SESSION['usuarioLogado'])): ?>
    <div id="modal-notificar-gestor" class="modal-overlay" onclick="if(event.target===this) fecharModalNotificarGestor();">
        <div class="modal-content" style="max-width: 460px;">
            <div class="modal-header">
                <h3><span>📧</span> Notificar Gestor por E-mail</h3>
                <button type="button" class="btn-close-modal" onclick="fecharModalNotificarGestor()">&times;</button>
            </div>
            <form action="<?= url('scripts/disparar_alerta.php') ?>" method="POST">
                <?= campoCSRF() ?>
                <input type="hidden" name="origem" id="input-origem-alerta-email" value="<?= url('index.php') ?>">
                <div class="modal-body" style="padding: 20px;">
                    <p style="margin: 0 0 14px; font-size: 13px; color: var(--text-muted); line-height: 1.5;">
                        Informe o endereço de e-mail do destinatário que receberá o relatório consolidado de estoque crítico e validades próximas (FEFO).
                    </p>
                    <div class="form-group">
                        <label for="input-email-destino-alerta">E-mail do Destinatário *</label>
                        <input type="email" id="input-email-destino-alerta" name="emailDestino" required value="<?= htmlspecialchars($_SESSION['emailUsuario'] ?? '') ?>" placeholder="gestor@empresa.com" style="width: 100%;">
                    </div>
                </div>
                <div class="modal-footer" style="display:flex; justify-content:flex-end; gap:10px; padding: 14px 20px; border-top: 1px solid var(--border);">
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
                modal.classList.add('active');
                document.body.style.overflow = 'hidden';
                if (inputEmail) setTimeout(() => { inputEmail.focus(); inputEmail.select(); }, 60);
            }
        }
        function fecharModalNotificarGestor() {
            const modal = document.getElementById('modal-notificar-gestor');
            if (modal) {
                modal.classList.remove('active');
                document.body.style.overflow = '';
            }
        }
    </script>
    <?php endif; ?>
</body>
</html>