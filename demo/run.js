'use strict';
// npm run demo: TriPrivacy on :4000, a shop without it on :4101, and the same shop with it on :4102.
const { createApp } = require('../src/server');
const { createShop } = require('./shop');
createApp({ port: 4000, allowHosts: ['localhost:4000', 'localhost:4101', 'localhost:4102'] }).then((app) => app.server.listen(4000, '127.0.0.1', () => {
  createShop().listen(4101, '127.0.0.1');
  // Uses the newest site you have added for localhost, so adding the :4101 shop in the dashboard "installs" it on :4102.
  const shop = require('node:http').createServer(async (q, r) => {
    const s = await app.db.get("SELECT key FROM sites WHERE domain='localhost' ORDER BY created DESC LIMIT 1");
    const tag = s ? `<meta http-equiv="Content-Security-Policy" content="object-src * data: blob:">\n<script src="http://localhost:4000/w/${s.key}.js"></script>` : '';
    createShop({ tag }).emit('request', q, r);
  });
  shop.listen(4102, '127.0.0.1', () => console.log('TriPrivacy            http://localhost:4000\nShop without it  http://localhost:4101  (scan this one)\nShop with it     http://localhost:4102  (after you add the site in the dashboard)'));
}));
