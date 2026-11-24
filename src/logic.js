// Regras de negócio puras (sem banco) — fáceis de testar.

const STATUS_VALIDOS = Object.freeze([
  'PENDENTE',
  'EM_PREPARO',
  'PRONTO',
  'ENTREGUE',
  'CANCELADO',
]);

// Fluxo permitido de status
const TRANSICOES = Object.freeze({
  PENDENTE: ['EM_PREPARO', 'CANCELADO'],
  EM_PREPARO: ['PRONTO', 'CANCELADO'],
  PRONTO: ['ENTREGUE'],
  ENTREGUE: [],
  CANCELADO: [],
});

const textoValido = (valor) => typeof valor === 'string' && valor.trim().length > 0;
const inteiroPositivo = (valor) => Number.isInteger(valor) && valor > 0;

function calcularTotal(itens) {
  const totalCentavos = itens.reduce(
    (soma, item) => soma + Math.round(item.preco * 100) * item.quantidade,
    0
  );
  return totalCentavos / 100;
}

function validarItemCardapio(item) {
  const erros = [];

  if (!textoValido(item?.nome)) {
    erros.push('nome é obrigatório');
  }
  if (!Number.isFinite(item?.preco) || item.preco <= 0) {
    erros.push('preco deve ser um número maior que zero');
  }

  return erros;
}

function validarPedido(pedido) {
  const erros = [];

  if (!textoValido(pedido?.cliente)) {
    erros.push('cliente é obrigatório');
  }

  if (!Array.isArray(pedido?.itens) || pedido.itens.length === 0) {
    erros.push('itens deve ter ao menos 1 item');
    return erros;
  }

  pedido.itens.forEach((item, idx) => {
    if (!inteiroPositivo(item?.item_id)) {
      erros.push(`itens[${idx}].item_id inválido`);
    }
    if (!inteiroPositivo(item?.quantidade)) {
      erros.push(`itens[${idx}].quantidade deve ser inteiro maior que zero`);
    }
  });

  return erros;
}

function transicaoPermitida(de, para) {
  return Boolean(TRANSICOES[de]?.includes(para));
}

module.exports = {
  STATUS_VALIDOS,
  calcularTotal,
  validarItemCardapio,
  validarPedido,
  transicaoPermitida,
};