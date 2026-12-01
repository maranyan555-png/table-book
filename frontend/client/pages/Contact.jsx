// "Contact us" page: the site's contact details (client/site.js) and a message form (api.sendMessage).
import { useState } from 'react';
import { t, U } from '../shared';
import { api } from '../api';
import { site as S } from '../site';
import { useSession } from '../session';
import { BusyButton, Field, Icon, icons, useBusy, useFormErrors } from '../ui';
import { useTitle } from '../hooks';

export default function Contact() {
  useTitle(t('contact.title'));
  const { user } = useSession();
  const [sent, setSent] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const info = [
    S.phone && ['phone', t('contact.phone'), <a href={'tel:' + S.phone}>{U.formatPhone(S.phone)}</a>],
    S.email && ['mail', t('contact.email'), <a href={'mailto:' + S.email}>{S.email}</a>],
    S.address && ['pin', t('contact.address'), S.address],
    S.hours && ['clock', t('contact.hours'), S.hours],
  ].filter(Boolean);

  return (
    <div className="container section contact-page">
      <div className="contact-intro">
        <h1>{t('contact.title')}</h1>
        <p className="lead">{t('contact.lead')}</p>
        <ul className="contact-info">
          {info.map(([icon, label, value]) => (
            <li key={icon}><Icon name={icon} /><div><span className="muted small">{label}</span><strong>{value}</strong></div></li>
          ))}
        </ul>
        {S.replyTime ? <p className="muted small">{S.replyTime}</p> : null}
      </div>
      <div className="card contact-card">
        {sent ? (
          <div className="contact-sent">
            <div className="confirm-icon" dangerouslySetInnerHTML={{ __html: icons.check }} />
            <h2>{t('contact.sentTitle')}</h2>
            <p className="muted">{t('contact.sentText')}</p>
            <button type="button" className="btn btn-ghost" onClick={() => { setSent(false); setFormKey((k) => k + 1); }}>{t('contact.another')}</button>
          </div>
        ) : <ContactForm key={formKey} user={user} onSent={() => setSent(true)} />}
      </div>
    </div>
  );
}

function ContactForm({ user, onSent }) {
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    try {
      await run(() => api.sendMessage(U.formData(form)));
      onSent();
    } catch (err) { show(err, form); }
  };
  return (
    <>
      <h2>{t('contact.formTitle')}</h2>
      <form noValidate onSubmit={onSubmit}>
        <Field name="name" errors={errors} label={t('contact.name')} htmlFor="cName">
          <input className="input" id="cName" name="name" autoComplete="name" maxLength={80} required defaultValue={user ? user.name : ''} />
        </Field>
        <div className="field-row">
          <Field name="email" errors={errors} label={t('contact.email')} htmlFor="cEmail">
            <input className="input" id="cEmail" name="email" type="email" autoComplete="email" maxLength={120} required defaultValue={user ? user.email : ''} />
          </Field>
          <Field name="phone" errors={errors} label={t('contact.phone')} htmlFor="cPhone" hint={t('common.optional')}>
            <input className="input" id="cPhone" name="phone" type="tel" autoComplete="tel" placeholder="+374 XX XXX XXX" defaultValue={user && user.phone ? U.formatPhone(user.phone) : ''} />
          </Field>
        </div>
        <Field name="message" errors={errors} label={t('contact.message')} htmlFor="cMsg" hint={t('contact.messageHint')}>
          <textarea className="input" id="cMsg" name="message" rows={6} maxLength={2000} required placeholder={t('contact.messagePh')} />
        </Field>
        <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy} busyLabel={t('contact.sending')}>{t('contact.send')}</BusyButton>
      </form>
    </>
  );
}
