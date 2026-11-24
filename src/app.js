const path = require('path');
const express = require('express');
const {
  STATUS_VALIDOS,
  calcularTotal,
  validarItemCardapio,
  validarPedido,
  transicaoPermitida,
} = require('./logic');

const tratarAsync = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const erroJson = (res, status, erros) =>
  res.status(status).json({ erros: Array.isArray(erros) ? erros : [erros] });

async function comTransacao(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await callback(client);
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}

// `pool` é injetado (pg.Pool), o que facilita testar.
function criarApp(pool) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/health', tratarAsync(async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', versao: process.env.APP_VERSION || '1.0.0' });
  }));

  // ---- Cardápio ----
  app.get('/cardapio', tratarAsync(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT id, nome, preco::float AS preco, disponivel FROM cardapio ORDER BY id'
    );
    res.json(rows);
  }));

  app.post('/cardapio', tratarAsync(async (req, res) => {
    const erros = validarItemCardapio(req.body);
    if (erros.length) return erroJson(res, 400, erros);

    const { rows } = await pool.query(
      'INSERT INTO cardapio (nome, preco) VALUES ($1, $2) RETURNING id, nome, preco::float AS preco, disponivel',
      [req.body.nome.trim(), req.body.preco]
    );
    res.status(201).json(rows[0]);
  }));

  // ---- Pedidos ----
  app.post('/pedidos', tratarAsync(async (req, res) => {
    const erros = validarPedido(req.body);
    if (erros.length) return erroJson(res, 400, erros);

    const ids = req.body.itens.map((item) => item.item_id);
    const { rows: itensDb } = await pool.query(
      'SELECT id, preco::float AS preco, disponivel FROM cardapio WHERE id = ANY($1)',
      [ids]
    );

    const cardapioPorId = new Map(itensDb.map((item) => [item.id, item]));
    for (const item of req.body.itens) {
      const encontrado = cardapioPorId.get(item.item_id);
      if (!encontrado) return erroJson(res, 400, `item ${item.item_id} não existe no cardápio`);
      if (!encontrado.disponivel) return erroJson(res, 400, `item ${item.item_id} indisponível`);
    }

    const linhas = req.body.itens.map((item) => ({
      item_id: item.item_id,
      quantidade: item.quantidade,
      preco: cardapioPorId.get(item.item_id).preco,
    }));
    const total = calcularTotal(linhas);

    const pedidoCriado = await comTransacao(pool, async (client) => {
      const { rows } = await client.query(
        'INSERT INTO pedidos (cliente, total) VALUES ($1, $2) RETURNING id, cliente, total::float AS total, status, criado_em',
        [req.body.cliente.trim(), total]
      );

      for (const linha of linhas) {
        await client.query(
          'INSERT INTO pedido_itens (pedido_id, item_id, quantidade, preco_unitario) VALUES ($1, $2, $3, $4)',
          [rows[0].id, linha.item_id, linha.quantidade, linha.preco]
        );
      }

      return rows[0];
    });

    res.status(201).json({ ...pedidoCriado, itens: linhas });
  }));

  app.get('/pedidos', tratarAsync(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT id, cliente, total::float AS total, status, criado_em FROM pedidos ORDER BY id DESC'
    );
    res.json(rows);
  }));

  app.patch('/pedidos/:id/status', tratarAsync(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};

    if (!Number.isInteger(id) || id <= 0) {
      return erroJson(res, 400, 'id inválido');
    }
    if (!STATUS_VALIDOS.includes(status)) {
      return erroJson(res, 400, `status deve ser um de: ${STATUS_VALIDOS.join(', ')}`);
    }

    const { rows } = await pool.query('SELECT status FROM pedidos WHERE id = $1', [id]);
    if (!rows.length) {
      return erroJson(res, 404, 'pedido não encontrado');
    }
    if (!transicaoPermitida(rows[0].status, status)) {
      return erroJson(res, 409, `transição ${rows[0].status} -> ${status} não permitida`);
    }

    const { rows: atualizado } = await pool.query(
      'UPDATE pedidos SET status = $1 WHERE id = $2 RETURNING id, cliente, total::float AS total, status',
      [status, id]
    );
    res.json(atualizado[0]);
  }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[ERRO]', err.message);
    erroJson(res, 500, 'erro interno');
  });

  return app;
}

module.exports = { criarApp };