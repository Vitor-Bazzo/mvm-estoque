-- =====================================================================
-- TABELA DEDICADA PARA CLASSIFICAÇÃO CURVA ABC (REGRA DE PARETO 80/15/5)
-- Banco: bdmvm (compatível com MySQL / MariaDB)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS bdmvm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bdmvm;

CREATE TABLE IF NOT EXISTS curva_abc (
    idCurva INT AUTO_INCREMENT PRIMARY KEY,
    idUsuario INT NOT NULL DEFAULT 1,
    idProduto INT NOT NULL,
    classeABC ENUM('A', 'B', 'C') NOT NULL DEFAULT 'C',
    posicaoRanking INT NOT NULL DEFAULT 1,
    quantidadeVendida INT NOT NULL DEFAULT 0,
    valorConsumo DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    percentualParticipacao DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
    percentualAcumulado DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
    criterioBase VARCHAR(30) NOT NULL DEFAULT 'FATURAMENTO',
    dataCalculo DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_curva_usuario_produto (idUsuario, idProduto),
    INDEX idx_curva_usuario_classe (idUsuario, classeABC, posicaoRanking),
    CONSTRAINT fk_curva_usuario FOREIGN KEY (idUsuario) REFERENCES usuario(idUsuario) ON DELETE CASCADE,
    CONSTRAINT fk_curva_produto FOREIGN KEY (idProduto) REFERENCES produto(idProduto) ON DELETE CASCADE
);
