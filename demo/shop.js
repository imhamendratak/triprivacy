'use strict';
// A small pretend shop with the tags a typical Indian store carries. Used by tests and `npm run demo`.
const http = require('node:http');
const page = (title, main, tag) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${tag}
<title>${title} · Neem & Nari</title>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-DEMO"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-DEMO');</script>
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','1');fbq('track','PageView');</script>
<script src="https://cdn.moengage.com/webpush/moe_webSdk.min.latest.js"></script>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<style>body{margin:0;font:16px/1.5 system-ui,"Noto Sans",sans-serif;color:#2a2320;background:#fff}header,main,footer{max-width:1040px;margin:auto;padding:20px}header{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:center}header b{font-size:22px;margin-right:auto}a{color:#7a2e3a}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:20px}.c div{aspect-ratio:4/5;border-radius:6px}.c p{margin:8px 0 0}form{max-width:420px;margin:32px 0;padding:20px;border:1px solid #ddd;border-radius:8px}input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;padding:10px;margin:6px 0 12px;font:inherit}button{font:inherit;padding:10px 18px;background:#7a2e3a;color:#fff;border:0;border-radius:6px}footer{border-top:1px solid #ddd;margin-top:40px}</style></head>
<body><header><b>Neem & Nari</b><a href="/">Home</a><a href="/products/kurta">Kurtas</a><a href="/checkout">Cart</a><a href="/login">Login</a></header><main>${main}</main>
<footer><a href="/blog/privacy-tips">Privacy tips for shoppers</a> · <a href="/privacy">Privacy policy</a> · <a href="#" data-triprivacy-open>Privacy choices</a>${tag ? '' : '<p>By continuing to browse this site you agree to our use of cookies.</p>'}</footer>
<img src="https://www.facebook.com/tr?id=1&ev=PageView&noscript=1" width="1" height="1" alt=""></body></html>`;
const items = [['Block-print kurta', '1,299', '#c9826b'], ['Chikankari kurti', '1,899', '#d9cbb8'], ['Ajrakh dupatta', '899', '#41597a'], ['Handloom saree', '3,499', '#7d8f5c']];
const home = `<h1>Handmade in Jaipur</h1><div class="g">${items.map(([n, p, c]) => `<div class="c"><div style="background:${c}"></div><p>${n}<br>₹${p}</p></div>`).join('')}</div>`;
const optin = (triprivacy) => `<form ${triprivacy ? 'data-triprivacy-form' : ''} action="/thanks" method="get"><h2>Get 10% off</h2><label>Mobile number<input name="phone" type="tel"></label>${triprivacy ? '' : '<label><input type="checkbox" name="whatsapp_offers" checked> Send me WhatsApp offers</label><br><br>'}<button>Sign up</button></form>`;
function createShop({ tag = '' } = {}) {
  const pages = {
    '/': ['Home', home + optin(!!tag)], '/products/kurta': ['Block-print kurta', `<h1>Block-print kurta</h1><iframe title="Kurta video" width="400" height="225" ${tag ? 'data-triprivacy="functional" data-src' : 'src'}="https://www.youtube.com/embed/demo"></iframe>`],
    '/checkout': ['Checkout', '<h1>Checkout</h1><form><label>Full name<input name="full_name"></label><label>Email<input type="email" name="email"></label><label>PIN code<input name="pincode"></label><label>PAN number<input name="pan_no"></label>' + (tag ? '' : '<label><input type="checkbox" name="agree"> I agree to the terms and to receive offers</label>') + '</form>'],
    '/login': ['Login', '<h1>Login</h1><form><label>Mobile<input type="tel" name="mobile"></label></form>'], '/privacy': ['Privacy policy', '<h1>Privacy policy</h1><p>We care about your privacy.</p>'], '/thanks': ['Thanks', '<h1>Thank you</h1>'],
  };
  return http.createServer((q, r) => { const p = pages[new URL(q.url, 'http://x').pathname]; r.writeHead(p ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(p ? page(p[0], p[1], tag) : 'Not found'); });
}
module.exports = { createShop };
