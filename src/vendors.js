'use strict';
// [id, name, purpose, url patterns, data items, first-party cookies to clear on withdrawal]
// Pattern = host suffix, optionally followed by a path prefix. Longest match wins.
// purpose 'infra' = CDNs and fonts: reported by the scanner, never blocked, not offered as a choice.
const P = 'device,location,pages,ids'.split(',');
const V = [
  // --- payments, logistics, login: needed for the order the customer asked for
  ['razorpay', 'Razorpay', 'necessary', ['razorpay.com'], ['name', 'phone', 'email', 'payment', 'device']],
  ['cashfree', 'Cashfree Payments', 'necessary', ['cashfree.com'], ['name', 'phone', 'email', 'payment', 'device']],
  ['payu', 'PayU', 'necessary', ['payu.in', 'payubiz.in'], ['name', 'phone', 'email', 'payment', 'device']],
  ['phonepe', 'PhonePe', 'necessary', ['phonepe.com'], ['phone', 'payment', 'device']],
  ['paytm', 'Paytm', 'necessary', ['paytm.in', 'paytm.com', 'paytmpayments.com'], ['phone', 'payment', 'device']],
  ['ccavenue', 'CCAvenue', 'necessary', ['ccavenue.com'], ['name', 'phone', 'email', 'payment', 'device']],
  ['juspay', 'Juspay', 'necessary', ['juspay.in', 'juspay.io'], ['phone', 'payment', 'device']],
  ['stripe', 'Stripe', 'necessary', ['stripe.com', 'stripe.network'], ['name', 'email', 'payment', 'device']],
  ['paypal', 'PayPal', 'necessary', ['paypal.com', 'paypalobjects.com'], ['name', 'email', 'payment', 'device']],
  ['simpl', 'Simpl', 'necessary', ['getsimpl.com'], ['phone', 'payment', 'device']],
  ['snapmint', 'Snapmint', 'necessary', ['snapmint.com'], ['phone', 'payment', 'device']],
  ['gokwik', 'GoKwik', 'necessary', ['gokwik.co'], ['name', 'phone', 'address', 'payment', 'device']],
  ['shopflo', 'Shopflo', 'necessary', ['shopflo.com'], ['name', 'phone', 'address', 'payment', 'device']],
  ['shiprocket', 'Shiprocket', 'necessary', ['shiprocket.in', 'shiprocket.co'], ['name', 'phone', 'address']],
  ['msg91', 'MSG91 (OTP)', 'necessary', ['msg91.com'], ['phone']],
  ['recaptcha', 'Google reCAPTCHA', 'necessary', ['google.com/recaptcha', 'gstatic.com/recaptcha', 'recaptcha.net'], ['device', 'location']],
  ['turnstile', 'Cloudflare Turnstile', 'necessary', ['challenges.cloudflare.com'], ['device', 'location']],
  ['gsignin', 'Google Sign-In', 'necessary', ['accounts.google.com'], ['name', 'email', 'device']],
  ['gtm', 'Google Tag Manager', 'necessary', ['googletagmanager.com/gtm.js', 'googletagmanager.com/ns.html'], ['device', 'location']],
  // --- infrastructure
  ['gfonts', 'Google Fonts', 'infra', ['fonts.googleapis.com', 'fonts.gstatic.com', 'ajax.googleapis.com', 'gstatic.com'], ['location']],
  ['cdnjs', 'Cloudflare', 'infra', ['cdnjs.cloudflare.com', 'cloudflareinsights.com'], ['location']],
  ['jsdelivr', 'jsDelivr', 'infra', ['jsdelivr.net'], ['location']],
  ['unpkg', 'unpkg', 'infra', ['unpkg.com'], ['location']],
  ['aws', 'Amazon CloudFront / S3', 'infra', ['cloudfront.net', 'amazonaws.com'], ['location']],
  ['shopify', 'Shopify', 'infra', ['shopify.com', 'shopifycdn.com', 'shopifycloud.com', 'myshopify.com', 'shop.app', 'shopifysvc.com'], ['location']],
  ['wpcom', 'WordPress.com', 'infra', ['wp.com', 'w.org', 'gravatar.com'], ['location']],
  ['jquery', 'jQuery CDN', 'infra', ['code.jquery.com'], ['location']],
  ['fontawesome', 'Font Awesome', 'infra', ['fontawesome.com', 'bootstrapcdn.com'], ['location']],
  ['typekit', 'Adobe Fonts', 'infra', ['typekit.net'], ['location']],
  ['cloudinary', 'Cloudinary', 'infra', ['cloudinary.com', 'imgix.net', 'akamaized.net', 'fastly.net'], ['location']],
  // --- measurement
  ['ga', 'Google Analytics', 'analytics', ['google-analytics.com', 'analytics.google.com', 'googletagmanager.com', 'googletagmanager.com/gtag'], P, ['_ga', '_ga_*', '_gid', '_gat*']],
  ['clarity', 'Microsoft Clarity', 'analytics', ['clarity.ms'], P, ['_clck', '_clsk']],
  ['hotjar', 'Hotjar', 'analytics', ['hotjar.com', 'hotjar.io'], P, ['_hj*']],
  ['mixpanel', 'Mixpanel', 'analytics', ['mixpanel.com', 'mxpnl.com'], P, ['mp_*']],
  ['amplitude', 'Amplitude', 'analytics', ['amplitude.com'], P, ['AMP_*', 'amplitude_*']],
  ['segment', 'Segment', 'analytics', ['segment.com', 'segment.io'], P, ['ajs_*']],
  ['heap', 'Heap', 'analytics', ['heap.io', 'heapanalytics.com'], P, ['_hp2_*']],
  ['fullstory', 'FullStory', 'analytics', ['fullstory.com'], P, ['fs_*']],
  ['vwo', 'VWO', 'analytics', ['visualwebsiteoptimizer.com', 'vwo.com'], P, ['_vwo*', '_vis_opt*']],
  ['smartlook', 'Smartlook', 'analytics', ['smartlook.com', 'smartlook.cloud'], P, ['SL_*']],
  ['posthog', 'PostHog', 'analytics', ['posthog.com'], P, ['ph_*']],
  ['pagesense', 'Zoho PageSense', 'analytics', ['pagesense.io'], P, ['zps*', 'zab*']],
  ['newrelic', 'New Relic', 'analytics', ['newrelic.com', 'nr-data.net'], P],
  ['sentry', 'Sentry', 'analytics', ['sentry.io', 'sentry-cdn.com'], ['device', 'location', 'pages']],
  ['comscore', 'Comscore', 'analytics', ['scorecardresearch.com'], P],
  // --- ads
  ['meta', 'Meta Pixel (Facebook, Instagram)', 'advertising', ['connect.facebook.net', 'facebook.com/tr'], [...P, 'purchases'], ['_fbp', '_fbc']],
  ['gads', 'Google Ads', 'advertising', ['googleadservices.com', 'googlesyndication.com', 'doubleclick.net', 'googletagservices.com', 'adtrafficquality.google', 'google.com/ads', 'google.com/pagead', 'google.co.in/ads', 'google.co.in/pagead', 'google.com/ccm'], [...P, 'purchases'], ['_gcl_*', '__gads', '__gpi']],
  ['x', 'X (Twitter) Ads', 'advertising', ['static.ads-twitter.com', 'ads-twitter.com', 'analytics.twitter.com', 't.co/i/adsct', 't.co/1/i/adsct'], P, ['_twclid', '_twpid']],
  ['linkedin', 'LinkedIn Ads', 'advertising', ['snap.licdn.com', 'ads.linkedin.com'], P, ['li_fat_id']],
  ['pinterest', 'Pinterest Tag', 'advertising', ['ct.pinterest.com', 's.pinimg.com/ct'], [...P, 'purchases'], ['_pin_unauth', '_pinterest*']],
  ['snap', 'Snapchat Pixel', 'advertising', ['sc-static.net', 'tr.snapchat.com'], [...P, 'purchases'], ['_scid*']],
  ['reddit', 'Reddit Pixel', 'advertising', ['redditstatic.com/ads', 'alb.reddit.com'], P, ['_rdt_uuid']],
  ['quora', 'Quora Pixel', 'advertising', ['a.quora.com', 'q.quora.com'], P],
  ['bing', 'Microsoft Ads', 'advertising', ['bat.bing.com', 'bat.bing.net'], [...P, 'purchases'], ['_uet*']],
  ['criteo', 'Criteo', 'advertising', ['criteo.com', 'criteo.net'], [...P, 'purchases'], ['cto_*']],
  ['taboola', 'Taboola', 'advertising', ['taboola.com'], P],
  ['outbrain', 'Outbrain', 'advertising', ['outbrain.com'], P],
  ['adroll', 'AdRoll', 'advertising', ['adroll.com'], [...P, 'purchases'], ['__adroll*']],
  ['inmobi', 'InMobi', 'advertising', ['inmobi.com'], P],
  ['vizury', 'Vizury', 'advertising', ['vizury.com'], [...P, 'purchases']],
  ['amazonads', 'Amazon Ads', 'advertising', ['amazon-adsystem.com'], P],
  ['admitad', 'Admitad', 'advertising', ['admitad.com'], P],
  ['branch', 'Branch', 'advertising', ['branch.io', 'app.link'], P, ['_branch*']],
  ['appsflyer', 'AppsFlyer', 'advertising', ['appsflyer.com', 'appsflyersdk.com'], P, ['afUserId', 'AF_*']],
  // --- CRM, WhatsApp, push
  ['moengage', 'MoEngage', 'messaging', ['moengage.com'], [...P, 'purchases', 'phone', 'email'], ['moe_*']],
  ['clevertap', 'CleverTap', 'messaging', ['clevertap.com', 'clevertap-prod.com', 'wzrkt.com'], [...P, 'purchases', 'phone', 'email'], ['WZRK_*']],
  ['webengage', 'WebEngage', 'messaging', ['webengage.com', 'webengage.co'], [...P, 'purchases', 'phone', 'email'], ['_we_*']],
  ['netcore', 'Netcore', 'messaging', ['netcoresmartech.com', 'netcore.co.in'], [...P, 'purchases', 'phone', 'email']],
  ['onesignal', 'OneSignal', 'messaging', ['onesignal.com'], P],
  ['pushengage', 'PushEngage', 'messaging', ['pushengage.com'], P],
  ['izooto', 'iZooto', 'messaging', ['izooto.com'], P],
  ['insider', 'Insider', 'messaging', ['useinsider.com'], [...P, 'purchases', 'phone', 'email'], ['ins-*']],
  ['klaviyo', 'Klaviyo', 'messaging', ['klaviyo.com'], [...P, 'purchases', 'email'], ['__kla_id']],
  ['mailchimp', 'Mailchimp', 'messaging', ['chimpstatic.com', 'list-manage.com'], [...P, 'email']],
  ['brevo', 'Brevo', 'messaging', ['sibautomation.com', 'sendinblue.com', 'brevo.com'], [...P, 'email']],
  ['wigzo', 'Wigzo', 'messaging', ['wigzo.com'], [...P, 'purchases', 'phone', 'email']],
  ['bitespeed', 'BiteSpeed', 'messaging', ['bitespeed.co'], [...P, 'purchases', 'phone']],
  ['interakt', 'Interakt', 'messaging', ['interakt.ai'], [...P, 'phone']],
  ['wati', 'WATI', 'messaging', ['wati.io'], [...P, 'phone']],
  ['aisensy', 'AiSensy', 'messaging', ['aisensy.com'], [...P, 'phone']],
  ['gupshup', 'Gupshup', 'messaging', ['gupshup.io'], [...P, 'phone']],
  // --- chat, reviews, embeds
  ['zendesk', 'Zendesk', 'functional', ['zendesk.com', 'zdassets.com', 'zopim.com'], ['device', 'location', 'ids', 'chat', 'email']],
  ['freshchat', 'Freshworks', 'functional', ['freshchat.com', 'freshworks.com', 'freshdesk.com'], ['device', 'location', 'ids', 'chat', 'email']],
  ['intercom', 'Intercom', 'functional', ['intercom.io', 'intercomcdn.com'], ['device', 'location', 'ids', 'chat', 'email'], ['intercom-*']],
  ['tawk', 'tawk.to', 'functional', ['tawk.to'], ['device', 'location', 'ids', 'chat'], ['twk_*', 'TawkConnectionTime']],
  ['crisp', 'Crisp', 'functional', ['crisp.chat'], ['device', 'location', 'ids', 'chat'], ['crisp-client*']],
  ['salesiq', 'Zoho SalesIQ', 'functional', ['salesiq.zoho.in', 'salesiq.zoho.com', 'salesiq.zohopublic.in', 'salesiq.zohopublic.com'], ['device', 'location', 'ids', 'chat']],
  ['haptik', 'Haptik', 'functional', ['haptik.ai', 'haptikapi.com'], ['device', 'location', 'ids', 'chat']],
  ['yellow', 'Yellow.ai', 'functional', ['yellow.ai', 'yellowmessenger.com'], ['device', 'location', 'ids', 'chat']],
  ['limechat', 'LimeChat', 'functional', ['limechat.ai'], ['device', 'location', 'ids', 'chat', 'phone']],
  ['youtube', 'YouTube', 'functional', ['youtube.com', 'youtube-nocookie.com', 'ytimg.com'], P],
  ['vimeo', 'Vimeo', 'functional', ['vimeo.com', 'vimeocdn.com'], P],
  ['gmaps', 'Google Maps', 'functional', ['maps.googleapis.com', 'maps.google.com', 'google.com/maps', 'maps.gstatic.com'], ['device', 'location']],
  ['judgeme', 'Judge.me', 'functional', ['judge.me', 'judgeme.imgix.net'], ['device', 'location']],
  ['yotpo', 'Yotpo', 'functional', ['yotpo.com'], ['device', 'location', 'ids']],
  ['loox', 'Loox', 'functional', ['loox.io'], ['device', 'location']],
  ['trustpilot', 'Trustpilot', 'functional', ['trustpilot.com'], ['device', 'location']],
  ['igembed', 'Instagram embed', 'functional', ['instagram.com'], P],
];
const VENDORS = V.map(([id, name, purpose, patterns, data, cookies = []]) => ({ id, name, purpose, patterns, data, cookies }));
const BY_ID = Object.fromEntries(VENDORS.map((v) => [v.id, v]));
const PURPOSES = ['necessary', 'functional', 'analytics', 'advertising', 'messaging'];
const DATA_ITEMS = 'device location pages purchases ids phone email name address payment chat'.split(' ');

// Runs in Node and, via toString(), inside the browser widget. Keep it self-contained ES2015.
// rules: [[pattern, value], ...]  -> value of the longest matching pattern, or null
function matchRule(host, path, rules) {
  var best = null, len = -1;
  for (var i = 0; i < rules.length; i++) {
    var p = rules[i][0], s = p.indexOf('/'), h = s < 0 ? p : p.slice(0, s), q = s < 0 ? '' : p.slice(s);
    if (p.length <= len) continue;
    if (host !== h && host.slice(-h.length - 1) !== '.' + h) continue;
    if (q && path.indexOf(q) !== 0) continue;
    best = rules[i][1]; len = p.length;
  }
  return best;
}
const RULES = VENDORS.flatMap((v) => v.patterns.map((p) => [p, v.id]));
function identify(url) {
  const u = new URL(url);
  const id = matchRule(u.hostname, u.pathname, RULES);
  return id ? BY_ID[id] : null;
}
module.exports = { VENDORS, BY_ID, PURPOSES, DATA_ITEMS, matchRule, identify };
