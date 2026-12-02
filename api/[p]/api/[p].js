// Penghubung untuk alamat satu bagian, mis. /api/pesanan, /api/produk, /api/meta, /api/rekap
// Simpan file ini di repo dengan path: api/[p].js
const { handler } = require('../netlify/functions/api.js');

module.exports = async (req, res) => {
  const body = req.body == null || req.body === '' ? null
    : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const r = await handler({
    httpMethod: req.method,
    path: req.url.split('?')[0],
    queryStringParameters: req.query || {},
    headers: req.headers,
    body,
  });
  Object.entries(r.headers || {}).forEach(([k, v]) => res.setHeader(k, v));
  res.status(r.statusCode).send(r.body);
};
