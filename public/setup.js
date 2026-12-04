'use strict';
(function () {
  const form = document.getElementById('setupForm');
  const msg = document.getElementById('setupMsg');
  const btn = document.getElementById('setupBtn');
  function show(text, kind) {
    msg.textContent = text; msg.className = 'alert alert-' + kind; msg.hidden = false;
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const passwords = {};
    form.querySelectorAll('[data-acc]').forEach((i) => { if (i.value) passwords[i.dataset.acc] = i.value; });
    btn.disabled = true; btn.textContent = 'Creating…';
    try {
      const res = await fetch('/.netlify/functions/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'bms' },
        body: JSON.stringify({ action: 'bootstrap', payload: { setupKey: document.getElementById('sKey').value, passwords } })
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Setup failed');
      show('Done! Accounts created: ' + data.data.updated.join(', ') + '. You can now sign in. Remember to delete SETUP_KEY in Netlify.', 'success');
      form.reset();
    } catch (err) {
      show(err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = 'Create accounts';
    }
  });
})();
