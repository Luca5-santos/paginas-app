(() => {
  const recovery = window.readerRecovery;
  const form = document.getElementById('resetForm');
  const status = document.getElementById('resetStatus');
  const login = document.getElementById('resetReturn');
  const token = recovery.consumeLink(window.location, window.history);
  const client = token ? recovery.createClient({reset: true}) : null;
  if (!client) {
    status.textContent = token ? recovery.messages.unavailable : recovery.messages.invalid;
    return;
  }

  // The link is verified on submit, so opening the page does not redeem it.
  const reset = recovery.redeemer(client.auth, token);
  const password = form.elements.password;
  const confirmation = form.elements.confirmation;
  const submit = form.querySelector('[type="submit"]');
  form.hidden = false;
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = 'Redefinindo…';
    try {
      const result = await reset(password.value, confirmation.value);
      if (!result) return;
      status.textContent = result.message;
      if (result.done) {
        form.reset();
        form.hidden = true;
        login.focus();
      }
    } finally { submit.disabled = false; }
  };
})();

