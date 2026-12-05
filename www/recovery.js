(() => {
  const messages = {
    requested: 'Se houver uma conta com esse e-mail, você receberá um link para redefinir a senha.',
    invalid: 'Este link expirou, já foi usado ou é inválido. Solicite outro no login.',
    short: 'Use pelo menos 12 caracteres.',
    mismatch: 'As senhas precisam ser iguais.',
    unavailable: 'Recuperação indisponível no momento. Tente novamente mais tarde.',
    retry: 'Não foi possível concluir a redefinição. Tente novamente.',
    saved: 'Senha alterada. Volte ao login e entre com a nova senha.',
    signOutPending: 'Senha alterada. Entre com a nova senha. Ainda não foi possível confirmar a revogação de todas as sessões.'
  };

  function config() {
    const settings = window.readerAuthConfig;
    try {
      const api = new URL(settings.url);
      const recovery = new URL(settings.recoveryUrl);
      if (api.protocol !== 'https:' || api.pathname !== '/' || api.username || api.password || api.hash || api.search ||
          recovery.protocol !== 'https:' || recovery.username || recovery.password || recovery.hash || recovery.search ||
          !/\/redefinir-senha(?:\.html)?$/.test(recovery.pathname) || !/^sb_publishable_[\w-]+$/.test(settings.publishableKey)) return null;
      return {url: api.origin, key: settings.publishableKey, recoveryUrl: recovery.href, recoveryEnabled: settings.recoveryEnabled !== false};
    } catch { return null; }
  }

  function createClient({reset = false} = {}) {
    const settings = config();
    if (!settings || !window.supabase?.createClient || (reset && !settings.recoveryEnabled)) return null;
    const options = reset ? {
      auth: {storageKey: 'ep-recovery-in-memory', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false}
    } : undefined;
    return window.supabase.createClient(settings.url, settings.key, options);
  }

  async function requestLink(auth, email) {
    const settings = config();
    if (!settings?.recoveryEnabled) return messages.unavailable;
    try {
      await auth.resetPasswordForEmail(email.trim(), {redirectTo: settings.recoveryUrl});
    } catch {
      // Keep delivery and account lookup errors indistinguishable in the UI.
    }
    return messages.requested;
  }

  function consumeLink(location, history) {
    const params = new URLSearchParams(location.hash.slice(1));
    const tokens = params.getAll('token_hash');
    if (location.search || location.hash) history.replaceState(null, '', location.pathname);
    if (location.protocol !== 'https:' || tokens.length !== 1 || !/^[\w-]{16,512}$/.test(tokens[0])) return '';
    return tokens[0];
  }

  function redeemer(auth, token) {
    let authorized = false;
    let complete = false;
    let busy = false;
    return async (password, confirmation) => {
      if (complete || !token && !authorized) return {message: messages.invalid, done: true};
      if (busy) return null;
      if (password.length < 12) return {message: messages.short, done: false};
      if (password !== confirmation) return {message: messages.mismatch, done: false};
      busy = true;
      try {
        if (!authorized) {
          const result = await auth.verifyOtp({token_hash: token, type: 'recovery'});
          if (result.error || !result.data?.session) {
            if (result.error?.status === 429 || result.error?.status >= 500 ||
                result.error?.name === 'AuthRetryableFetchError') return {message: messages.retry, done: false};
            token = '';
            return {message: messages.invalid, done: true};
          }
          token = '';
          authorized = true;
        }
        const {error} = await auth.updateUser({password});
        if (error) return {message: messages.retry, done: false};
        authorized = false;
        complete = true;
        try {
          const {error: signOutError} = await auth.signOut({scope: 'global'});
          return {message: signOutError ? messages.signOutPending : messages.saved, done: true};
        } catch {
          return {message: messages.signOutPending, done: true};
        }
      } catch {
        return {message: messages.retry, done: false};
      } finally { busy = false; }
    };
  }

  function mountRequest(client, loginForm) {
    const open = document.getElementById('readerRecoveryOpen');
    const cancel = document.getElementById('readerRecoveryCancel');
    const form = document.getElementById('readerRecoveryRequest');
    const email = document.getElementById('readerRecoveryEmail');
    const status = document.getElementById('readerRecoveryMessage');
    const submit = form?.querySelector('[type="submit"]');
    if (!open || !cancel || !form || !email || !status || !submit) return;
    const recoveryEnabled = config()?.recoveryEnabled === true;
    open.disabled = false;
    open.onclick = () => {
      if (loginForm.dataset.busy) return;
      email.value = loginForm.elements.email.value.trim();
      loginForm.elements.password.value = '';
      loginForm.hidden = true;
      open.hidden = true;
      open.setAttribute('aria-expanded', 'true');
      form.hidden = false;
      status.textContent = recoveryEnabled ? '' : 'O envio de e-mail ainda não foi ativado neste ambiente de teste.';
      email.disabled = submit.disabled = !recoveryEnabled;
      (recoveryEnabled ? email : cancel).focus();
    };
    cancel.onclick = () => {
      form.hidden = true;
      loginForm.hidden = false;
      open.hidden = false;
      open.setAttribute('aria-expanded', 'false');
      open.focus();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!recoveryEnabled || submit.disabled) return;
      submit.disabled = true;
      status.textContent = 'Processando…';
      try { status.textContent = await requestLink(client.auth, email.value); }
      finally { submit.disabled = false; }
    };
  }

  window.readerRecovery = {createClient, requestLink, consumeLink, redeemer, messages, mountRequest};
})();

