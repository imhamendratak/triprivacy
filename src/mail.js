'use strict';
// Sends mail through Resend's HTTPS API. Until RESEND_API_KEY and MAIL_FROM are set, `ready` is false
// and the app offers the recovery code instead of pretending an email is on its way.
const FROM = () => process.env.MAIL_FROM, KEY = () => process.env.RESEND_API_KEY;
module.exports = function mailer(send) {
  return {
    get ready() { return !!send || !!(FROM() && KEY()); },
    async send(to, subject, text) {
      if (send) return send({ to, subject, text });
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: FROM(), to: [to], subject, text }) });
      if (!r.ok) throw new Error(`mail refused: ${r.status} ${(await r.text()).slice(0, 200)}`);
    },
  };
};
