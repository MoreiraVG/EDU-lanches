const { Pool } = require('pg');
const { criarApp } = require('./app');

const CONFIG = {
  port: Number(process.env.PORT || 3000),
  version: process.env.APP_VERSION || '1.0.0',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'estulanches',
    password: process.env.DB_PASSWORD || 'estulanches',
    database: process.env.DB_NAME || 'estulanches',
  },
};

const pool = new Pool(CONFIG.db);
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function aguardarBanco(tentativas = 10, intervaloMs = 2000) {
  for (let i = 1; i <= tentativas; i++) {
    try {
      await pool.query('SELECT 1');
      console.log('[INFO] Conexão com o PostgreSQL estabelecida');
      return;
    } catch (erro) {
      console.warn(`[AVISO] Banco indisponível (${i}/${tentativas}): ${erro.message}`);
      if (i < tentativas) await esperar(intervaloMs);
    }
  }
  throw new Error('Tempo esgotado ao tentar conectar ao banco de dados');
}

async function iniciar() {
  await aguardarBanco();

  const app = criarApp(pool);
  const server = app.listen(CONFIG.port, () => {
    console.log(`[INFO] EstuLanches v${CONFIG.version} rodando em http://localhost:${CONFIG.port}`);
  });

  const encerrar = (sinal) => {
    console.log(`\n[INFO] Sinal ${sinal} recebido. Encerrando servidor...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => encerrar('SIGTERM'));
  process.on('SIGINT', () => encerrar('SIGINT'));
}

iniciar().catch((erro) => {
  console.error('[FATAL]', erro.message);
  process.exit(1);
});