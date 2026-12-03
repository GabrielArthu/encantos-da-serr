class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Envolve handlers async para que exceções cheguem ao middleware de erro. */
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Erros do PostgreSQL que representam violação de regra (e não falha do servidor).
const PG_CLIENT_ERRORS = { '23505': 409, '23503': 422, '23514': 422, '23502': 422, P0001: 422, '22P02': 400, '22007': 400, '22008': 400 };

function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const status = err.status || PG_CLIENT_ERRORS[err.code] || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Erro interno no servidor.' : err.message, details: err.details });
}

function toInt(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n)) throw new HttpError(400, `Valor inteiro inválido: ${value}`);
  return n;
}

module.exports = { HttpError, ah, errorHandler, toInt };
