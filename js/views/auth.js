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
        <button class="btn btn-primary btn-block btn-lg" type="submit">${esc(t('auth.loginBtn'))}</button>
      </form>`,
    `${esc(t('auth.noAccount'))} <a href="#/register${nextQs}">${esc(t('auth.registerLink'))}</a>`);

    const form = document.getElementById('authForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      try {
        const u = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.login(TB.util.formData(form)));
        ui.toast(t('auth.welcome', { name: u.name }), 'success');
        ctx.go(nextPath(ctx));
      } catch (err) { ui.showError(err, form); }
    });
  };

  TB.views.register = async (ctx) => {
    if (ctx.user) return ctx.go(nextPath(ctx));
    const nextQs = ctx.query.get('next') ? '?next=' + encodeURIComponent(ctx.query.get('next')) : '';
    ctx.main.innerHTML = shell(t('auth.registerTitle'), t('auth.registerSub'), `
      <form id="authForm" novalidate>
        <div class="field">
          <label class="label" for="name">${esc(t('auth.name'))}</label>
          <input class="input" id="name" name="name" autocomplete="name" required>
        </div>
        <div class="field">
          <label class="label" for="email">${esc(t('auth.email'))}</label>
          <input class="input" id="email" name="email" type="email" autocomplete="email" required>
        </div>
        <div class="field">
          <label class="label" for="phone">${esc(t('auth.phone'))}</label>
          <input class="input" id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+374 XX XXX XXX" required>
        </div>
        <div class="field">
          <label class="label" for="password">${esc(t('auth.password'))}</label>
          <input class="input" id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
          <small class="hint">${esc(t('auth.passwordHint'))}</small>
        </div>
        <button class="btn btn-primary btn-block btn-lg" type="submit">${esc(t('auth.registerBtn'))}</button>
      </form>`,
    `${esc(t('auth.haveAccount'))} <a href="#/login${nextQs}">${esc(t('auth.loginLink'))}</a>`);

    const form = document.getElementById('authForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      try {
        const sent = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.register(TB.util.formData(form)));
        codeStep(ctx, sent);
      } catch (err) { ui.showError(err, form); }
    });
    // Came back (e.g. reloaded) in the middle of confirming: go straight to the code step
    const pending = TB.api.pendingRegistration();
    if (pending) codeStep(ctx, pending);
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
