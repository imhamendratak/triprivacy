'use strict';
// Every byte the scanner's browser sends goes through this proxy. It resolves the name itself,
// refuses private addresses, and connects to the address it checked, so a hostile site
// cannot redirect or DNS-rebind the scanner into our network or a cloud metadata service.
const http = require('node:http');
const net = require('node:net');
const dns = require('node:dns').promises;

const BL = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) BL.addSubnet(a, p, 'ipv4');
// IPv6: allow only global unicast (2000::/3), minus the tunnelling ranges that can wrap an IPv4 address.
const G6 = new net.BlockList(); G6.addSubnet('2000::', 3, 'ipv6');
for (const [a, p] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) BL.addSubnet(a, p, 'ipv6');

function isPublic(ip) {
  const f = net.isIP(ip);
  if (f === 4) return !BL.check(ip, 'ipv4');
  if (f === 6) return G6.check(ip, 'ipv6') && !BL.check(ip, 'ipv6');
  return false;
}
const bare = (h) => h.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();

function createEgress({ allowHosts = [], upstream = null } = {}) {
  const allowed = new Set(allowHosts);
  async function dial(host, port) {
    host = bare(host); port = Number(port);
    if (allowed.has(`${host}:${port}`)) return connect(host === 'localhost' ? '127.0.0.1' : host, port);
    if (port !== 80 && port !== 443) throw new Error('port not allowed');
    if (net.isIP(host)) { if (!isPublic(host)) throw new Error('private address'); } else if (!host.includes('.') || /\.(local|localhost|internal|lan|home|corp|intranet|arpa)$/.test(host)) throw new Error('private name');
    if (upstream) return viaUpstream(host, port); // a corporate proxy resolves names, and its own policy applies
    const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((r) => r.address);
    if (!ips.length || !ips.every(isPublic)) throw new Error('private address');
    return connect(ips[0], port);
  }
  function connect(ip, port) {
    return new Promise((ok, no) => {
      const s = net.connect({ host: ip, port });
      s.setTimeout(15000, () => s.destroy(new Error('timeout')));
      s.once('connect', () => { s.setTimeout(0); ok(s); }).once('error', no);
    });
  }
  function viaUpstream(host, port) {
    return new Promise((ok, no) => {
      const u = new URL(upstream);
      const headers = u.username ? { 'Proxy-Authorization': 'Basic ' + Buffer.from(decodeURIComponent(u.username) + ':' + decodeURIComponent(u.password)).toString('base64') } : {};
      http.request({ host: u.hostname, port: u.port || 80, method: 'CONNECT', path: `${host}:${port}`, headers, timeout: 15000 })
        .on('connect', (res, sock) => (res.statusCode === 200 ? ok(sock) : (sock.destroy(), no(new Error('upstream refused ' + res.statusCode)))))
        .on('timeout', function () { this.destroy(new Error('timeout')); }).on('error', no).end();
    });
  }
  const server = http.createServer(async (req, res) => { // plain http:// requests
    let u;
    try { u = new URL(req.url); if (u.protocol !== 'http:') throw 0; } catch { res.writeHead(400).end(); return; }
    try {
      const sock = await dial(u.hostname, u.port || 80);
      const headers = { ...req.headers }; delete headers['proxy-connection']; headers.connection = 'close';
      const out = http.request({ createConnection: () => sock, method: req.method, path: u.pathname + u.search, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      out.on('error', () => res.destroy()); req.pipe(out);
    } catch { res.writeHead(403).end('blocked'); }
  });
  server.on('connect', async (req, client, head) => {
    client.on('error', () => {});
    try {
      const m = /^(.+):(\d+)$/.exec(req.url);
      const sock = await dial(m[1], m[2]);
      sock.on('error', () => client.destroy()); client.on('close', () => sock.destroy()); sock.on('close', () => client.destroy());
      client.write('HTTP/1.1 200 OK\r\n\r\n'); if (head.length) sock.write(head);
      sock.pipe(client).pipe(sock);
    } catch { client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); }
  });
  return { listen: () => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port))), close: () => { server.closeAllConnections(); server.close(); }, dial };
}
module.exports = { createEgress, isPublic };
