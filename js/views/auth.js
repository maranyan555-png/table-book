'use strict';
(function (TB) {
  const { esc, t, ui } = TB;
  TB.views = TB.views || {};

  // Only allow in-app paths as the post-login target
  function nextPath(ctx) {
    const n = ctx.query.get('next') || '';
    return /^\/[\w\-/?=&.%]*$/.test(n) && !n.startsWith('//') ? n : '/';
  }

  function shell(title, sub, body, foot) {
    return `<div class="container auth-wrap">
      <div class="card auth-card">
        <h1>${esc(title)}</h1>
        <p class="muted">${esc(sub)}</p>
        ${body}
        <p class="auth-foot muted">${foot}</p>
      </div>
    </div>`;
  }

  // ---- "Remember me": let the browser offer the saved login ----
  // The form stays empty; the app never stores the password. When "Remember me" is checked we ask the
  // browser (Chrome/Edge) to save the login, and it then suggests it when you click the email field.
  async function rememberLogin(form) {
    if (!form.remember.checked || !('PasswordCredential' in window) || !navigator.credentials || !window.isSecureContext) return;
    try {
      await navigator.credentials.store(new window.PasswordCredential({
        id: form.email.value.trim().toLowerCase(), password: form.password.value,
      }));
    } catch { /* the user declined or the browser doesn't allow it */ }
  }

  TB.views.login = async (ctx) => {
    if (ctx.user) return ctx.go(nextPath(ctx));
    const nextQs = ctx.query.get('next') ? '?next=' + encodeURIComponent(ctx.query.get('next')) : '';
    ctx.main.innerHTML = shell(t('auth.loginTitle'), t('auth.loginSub'), `
      <form id="authForm" novalidate>
        <div class="field">
          <label class="label" for="email">${esc(t('auth.email'))}</label>
          <input class="input" id="email" name="email" type="text" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" required>
        </div>
        <div class="field">
          <label class="label" for="password">${esc(t('auth.password'))}</label>
          <input class="input" id="password" name="password" type="password" autocomplete="current-password" required>
        </div>
        <label class="remember">
          <input type="checkbox" name="remember" checked>
          <span>${esc(t('auth.remember'))}</span>
        </label>
        <small class="hint remember-hint">${esc(t('auth.rememberHint'))}</small>
        <button class="btn btn-primary btn-block btn-lg" type="submit">${esc(t('auth.loginBtn'))}</button>
      </form>`,
    `${esc(t('auth.noAccount'))} <a href="#/register${nextQs}">${esc(t('auth.registerLink'))}</a>`);

    const form = document.getElementById('authForm');
    ui.passwordToggles(form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      try {
        const u = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.login({ ...TB.util.formData(form), remember: form.remember.checked }));
        rememberLogin(form);
        ui.toast(t('auth.welcome', { name: u.name }), 'success');
        ctx.go(nextPath(ctx));
      } catch (err) { ui.showError(err, form); }
    });
  };

  TB.views.register = async (ctx) => {
    if (ctx.user) return ctx.go(nextPath(ctx));
    // Every visit (including a reload of the code step) starts from the form; an unfinished registration is dropped
    TB.api.cancelRegistration();
    const nextQs = ctx.query.get('next') ? '?next=' + encodeURIComponent(ctx.query.get('next')) : '';
    ctx.main.innerHTML = shell(t('auth.registerTitle'), t('auth.registerSub'), `
      <form id="authForm" novalidate>
        <div class="field-row">
          <div class="field">
            <label class="label" for="firstName">${esc(t('auth.firstName'))} <span class="req" aria-hidden="true">*</span></label>
            <input class="input" id="firstName" name="firstName" autocomplete="given-name" maxlength="40" required>
          </div>
          <div class="field">
            <label class="label" for="lastName">${esc(t('auth.lastName'))} <span class="req" aria-hidden="true">*</span></label>
            <input class="input" id="lastName" name="lastName" autocomplete="family-name" maxlength="40" required>
          </div>
        </div>
        <div class="field">
          <label class="label" for="email">${esc(t('auth.email'))} <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="email" name="email" type="email" autocomplete="email" required>
        </div>
        <div class="field">
          <label class="label" for="phone">${esc(t('auth.phone'))} <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+374 XX XXX XXX" required>
        </div>
        <div class="field">
          <label class="label" for="password">${esc(t('auth.password'))} <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
          <small class="hint">${esc(t('auth.passwordHint'))}</small>
        </div>
        <div class="field">
          <label class="label" for="password2">${esc(t('auth.password2'))} <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="password2" name="password2" type="password" autocomplete="new-password" required>
          <small class="hint pw-match" id="pwMatch" hidden></small>
        </div>
        <p class="muted small">${esc(t('auth.requiredNote'))}</p>
        <button class="btn btn-primary btn-block btn-lg" type="submit">${esc(t('auth.registerBtn'))}</button>
      </form>`,
    `${esc(t('auth.haveAccount'))} <a href="#/login${nextQs}">${esc(t('auth.loginLink'))}</a>`);

    const form = document.getElementById('authForm');
    ui.passwordToggles(form);
    // While typing the repeated password, say whether the two match
    const match = document.getElementById('pwMatch');
    const checkMatch = () => {
      // Typing again replaces an error left by the last submit, so the message isn't shown twice
      const field = form.password2.closest('.field');
      field.classList.remove('has-error');
      field.querySelectorAll('.field-error').forEach((e) => e.remove());
      const a = form.password.value, b = form.password2.value;
      match.hidden = !b;
      match.textContent = t(a === b ? 'auth.passwordsMatch' : 'validation.password_mismatch');
      match.classList.toggle('ok', a === b);
    };
    form.password.addEventListener('input', checkMatch);
    form.password2.addEventListener('input', checkMatch);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      try {
        const sent = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.register(TB.util.formData(form)));
        codeStep(ctx, sent);
      } catch (err) { ui.showError(err, form); }
    });
  };

  // Step 2 of registration: enter the 6-digit code sent to the email
  function codeStep(ctx, sent) {
    const testBox = (code) => code ? `<div class="notice code-test"><strong>${esc(t('auth.code.testTitle'))}</strong> ${esc(t('auth.code.testText'))} <span class="code">${esc(code)}</span></div>` : '';
    ctx.main.innerHTML = shell(t('auth.code.title'), t('auth.code.sub', { email: sent.email }), `
      <div id="testBox">${testBox(sent.testCode)}</div>
      <form id="codeForm" novalidate>
        <div class="field">
          <label class="label" for="code">${esc(t('auth.code.label'))}</label>
          <input class="input code-input" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" required>
        </div>
        <button class="btn btn-primary btn-block btn-lg" type="submit">${esc(t('auth.code.confirm'))}</button>
      </form>`,
    `<button class="link-btn" id="resend" type="button">${esc(t('auth.code.resend'))}</button> · <a href="#/register" id="restart">${esc(t('auth.code.change'))}</a>`);

    const form = document.getElementById('codeForm');
    form.code.focus();
    form.code.addEventListener('input', () => { form.code.value = form.code.value.replace(/\D/g, '').slice(0, 6); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      try {
        const u = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.confirmRegistration(form.code.value));
        ui.toast(t('auth.registered', { name: u.name }), 'success', 5000);
        ctx.go(nextPath(ctx));
      } catch (err) { ui.showError(err, form); form.code.select(); }
    });
    document.getElementById('resend').addEventListener('click', async () => {
      try {
        const again = await TB.api.resendCode();
        document.getElementById('testBox').innerHTML = testBox(again.testCode);
        ui.toast(t('auth.code.resent'), 'success');
        form.code.value = '';
        form.code.focus();
      } catch (err) { ui.showError(err); }
    });
    // "Change details" drops the pending registration and shows the form again
    document.getElementById('restart').addEventListener('click', (e) => {
      e.preventDefault();
      TB.api.cancelRegistration();
      TB.app.render();
    });
  }
})(window.TB);
