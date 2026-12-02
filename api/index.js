const { handler } = require('../netlify/functions/api.js');

module.exports = async (req, res) => {
  const { __p = '', ...query } = req.query || {};
  const body = req.body == null || req.body === '' ? null
    : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const r = await handler({
    httpMethod: req.method,
    path: '/api/' + __p,
    queryStringParameters: query,
    headers: req.headers,
    body,
  });
  Object.entries(r.headers || {}).forEach(([k, v]) => res.setHeader(k, v));
  res.status(r.statusCode).send(r.body);
};
