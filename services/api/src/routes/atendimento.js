const express = require('express');
const { ah, HttpError } = require('../http');
const { authenticate, requirePermission, isInternal } = require('../auth');
const loja = require('../services/loja');

const router = express.Router();
router.use(authenticate, requirePermission('pedidos:ver'), (req, res, next) => {
  if (!isInternal(req.user)) return next(new HttpError(403, 'A caixa de entrada é restrita à equipe interna.'));
  next();
});

/** Fila da equipe para os pedidos da loja: cotações pendentes (pelo prazo), mensagens não lidas, exceções e meus atendimentos. */
router.get('/caixa', ah(async (req, res) => res.json(await loja.caixaDeEntrada(req.user))));

module.exports = router;
