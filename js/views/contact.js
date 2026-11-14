'use strict';
// "Contact us" page: the site's contact details (js/site.js) and a message form (api.sendMessage).
(function (TB) {
  const { esc, t, ui } = TB;
  const U = TB.util;
  TB.views = TB.views || {};

  TB.views.contact = async (ctx) => {
    const S = TB.site || {};
    const user = ctx.user;
    const info = [
      S.phone && ['phone', t('contact.phone'), `<a href="tel:${esc(S.phone)}">${esc(U.formatPhone(S.phone))}</a>`],
      S.email && ['mail', t('contact.email'), `<a href="mailto:${esc(S.email)}">${esc(S.email)}</a>`],
      S.address && ['pin', t('contact.address'), esc(S.address)],
      S.hours && ['clock', t('contact.hours'), esc(S.hours)],
    ].filter(Boolean);

    ctx.main.innerHTML = `
      <div class="container section contact-page">
        <div class="contact-intro">
          <h1>${esc(t('contact.title'))}</h1>
          <p class="lead">${esc(t('contact.lead'))}</p>
          <ul class="contact-info">
            ${info.map(([icon, label, value]) => `<li>${ui.icon(icon)}<div><span class="muted small">${esc(label)}</span><strong>${value}</strong></div></li>`).join('')}
          </ul>
          ${S.replyTime ? `<p class="muted small">${esc(S.replyTime)}</p>` : ''}
        </div>
        <div class="card contact-card" id="contactBox"></div>
      </div>`;

    const box = document.getElementById('contactBox');

    function showForm(values = {}) {
      box.innerHTML = `
        <h2>${esc(t('contact.formTitle'))}</h2>
        <form id="contactForm" novalidate>
          <div class="field"><label class="label" for="cName">${esc(t('contact.name'))}</label>
            <input class="input" id="cName" name="name" autocomplete="name" maxlength="80" required value="${esc(values.name || (user ? user.name : ''))}"></div>
          <div class="field-row">
            <div class="field"><label class="label" for="cEmail">${esc(t('contact.email'))}</label>
              <input class="input" id="cEmail" name="email" type="email" autocomplete="email" maxlength="120" required value="${esc(values.email || (user ? user.email : ''))}"></div>
            <div class="field"><label class="label" for="cPhone">${esc(t('contact.phone'))}</label>
              <input class="input" id="cPhone" name="phone" type="tel" autocomplete="tel" placeholder="+374 XX XXX XXX" value="${esc(values.phone || (user && user.phone ? U.formatPhone(user.phone) : ''))}">
              <small class="hint">${esc(t('common.optional'))}</small></div>
          </div>
          <div class="field"><label class="label" for="cMsg">${esc(t('contact.message'))}</label>
            <textarea class="input" id="cMsg" name="message" rows="6" maxlength="2000" required placeholder="${esc(t('contact.messagePh'))}">${esc(values.message || '')}</textarea>
            <small class="hint">${esc(t('contact.messageHint'))}</small></div>
          <button type="submit" class="btn btn-primary btn-block btn-lg">${esc(t('contact.send'))}</button>
        </form>`;
      const form = document.getElementById('contactForm');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        ui.clearErrors(form);
        const data = U.formData(form);
        try {
          await ui.busy(form.querySelector('[type=submit]'), () => TB.api.sendMessage(data), t('contact.sending'));
          showSent();
        } catch (err) { ui.showError(err, form); }
      });
    }

    function showSent() {
      box.innerHTML = `
        <div class="contact-sent">
          <div class="confirm-icon">${ui.icons.check}</div>
          <h2>${esc(t('contact.sentTitle'))}</h2>
          <p class="muted">${esc(t('contact.sentText'))}</p>
          <button type="button" class="btn btn-ghost" id="sendAnother">${esc(t('contact.another'))}</button>
        </div>`;
      document.getElementById('sendAnother').addEventListener('click', () => showForm());
    }

    showForm();
  };
})(window.TB);
