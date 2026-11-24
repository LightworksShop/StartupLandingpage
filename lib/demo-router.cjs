const express = require('express');
const path = require('node:path');

function createDemoRouter(publicDirectory) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set({
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    });
    let pathname;
    try { pathname = decodeURIComponent(req.path); } catch { return res.sendStatus(404); }
    const parts = pathname.split('/').filter(Boolean);
    if (!['GET', 'HEAD'].includes(req.method) || !/^[a-f0-9]{32}$/.test(parts[0] || '') ||
        parts.some(part => !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part))) {
      return res.sendStatus(404);
    }
    next();
  });
  router.use(express.static(path.resolve(publicDirectory), {
    index: 'index.html', dotfiles: 'deny', cacheControl: false, fallthrough: true,
  }));
  router.use((_req, res) => res.sendStatus(404));
  return router;
}

module.exports = { createDemoRouter };
