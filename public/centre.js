document.getElementById('lang').addEventListener('change', (e) => { location.search = '?lang=' + e.target.value; });
const f = document.getElementById('request'), msg = document.getElementById('msg');
const nom = document.getElementById('nominee');
f.addEventListener('change', () => { nom.hidden = f.type.value !== 'nominate'; nom.querySelectorAll('input').forEach((i) => { i.required = !nom.hidden; }); });
f.addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = f.querySelector('.btn'); b.disabled = true; msg.textContent = '';
  try {
    const r = await fetch(`/v1/${f.dataset.key}/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), lang: f.dataset.lang }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error);
    msg.className = 'msg good';
    msg.textContent = f.dataset.sent.replace('{ref}', j.ref).replace('{date}', new Date(j.due).toLocaleDateString(f.dataset.lang + '-IN', { day: 'numeric', month: 'long', year: 'numeric' }));
    f.reset(); nom.hidden = true;
  } catch (x) { msg.className = 'msg bad'; msg.textContent = x.message; }
  b.disabled = false;
});
