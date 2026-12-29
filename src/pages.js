'use strict';
// The parts every public page shares, and who runs the service. One place to change them.
const COMPANY = { name: 'Trinetrix Intelligence', site: 'https://www.trinetrixintelligence.com', email: 'info@trinetrixintelligence.com', phone: '+91 88494 40989', address: 'RZ-220/221, G/F, B/S FN SG-1, KH-70, GN-7, D-1, Mahavir Enclave, Palam Village, New Delhi' };
const LOGO = '<img src="/favicon.svg" alt="">TriPrivacy';
const header = `<a class="btn skip" href="#main">Skip to content</a>
<header class="site-head"><div class="wrap"><a class="brand" href="/">${LOGO}</a><nav aria-label="Main"><a href="/#how">How it works</a><a href="/#law">What the law asks</a><a href="/pricing">Pricing</a><a href="/security">Security</a></nav><a class="btn quiet" href="/app">Log in</a></div></header>`;
const footer = `<footer class="foot"><div class="wrap"><div class="fcols">
<div><a class="brand" href="/">${LOGO}</a><p>DPDP consent for Indian websites.</p></div>
<div><b>Product</b><a href="/#how">How it works</a><a href="/pricing">Pricing</a><a href="/security">Security</a><a href="/app">Log in</a></div>
<div><b>Company</b><a href="${COMPANY.site}" rel="noopener">${COMPANY.name}</a><a href="/privacy">Privacy notice</a><a href="${COMPANY.site}/responsible-disclosure" rel="noopener">Report a security issue</a></div>
<div><b>Contact</b><a href="mailto:${COMPANY.email}">${COMPANY.email}</a><a href="tel:${COMPANY.phone.replace(/ /g, '')}">${COMPANY.phone}</a><span>${COMPANY.address}</span></div></div>
<p class="fine">TriPrivacy is run by ${COMPANY.name}, New Delhi. Each business uses it for its own website. It is not a Consent Manager registered with the Data Protection Board of India, and it does not combine a person's consent across businesses. It is software, not legal advice.</p></div></footer>`;
const fill = (html) => html.replace('{{header}}', () => header).replace('{{footer}}', () => footer).replace(/\{\{(name|site|email|phone|address)\}\}/g, (_, k) => COMPANY[k]);
module.exports = { COMPANY, fill };
