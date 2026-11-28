// Sign in, and registration in two steps (details → 6-digit code sent to the email).
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { t, U } from '../shared';
import { api } from '../api';
import { useSession } from '../session';
import { BusyButton, Field, PasswordInput, toast, useBusy, useFormErrors } from '../ui';
import { useTitle } from '../hooks';

// Only allow in-app paths as the post-login target
function useNext() {
  const [query] = useSearchParams();
  const n = query.get('next') || '';
  const next = /^\/[\w\-/?=&.%]*$/.test(n) && !n.startsWith('//') ? n : '/';
  const qs = query.get('next') ? '?next=' + encodeURIComponent(query.get('next')) : '';
  return { next, qs };
}

function Shell({ title, sub, foot, children }) {
  useTitle(title);
  return (
    <div className="container auth-wrap">
      <div className="card auth-card">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
        {children}
        <p className="auth-foot muted">{foot}</p>
      </div>
    </div>
  );
}

// "Remember me": ask the browser (Chrome/Edge) to save the login, so it offers it next time.
// The app itself never stores the password.
async function rememberLogin(form) {
  if (!form.remember.checked || !('PasswordCredential' in window) || !navigator.credentials || !window.isSecureContext) return;
  try {
    await navigator.credentials.store(new window.PasswordCredential({ id: form.email.value.trim().toLowerCase(), password: form.password.value }));
  } catch { /* the user declined or the browser doesn't allow it */ }
}

export function Login() {
  const { user, refresh } = useSession();
  const navigate = useNavigate();
  const { next, qs } = useNext();
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  if (user) return <Navigate replace to={next} />;

  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    try {
      const u = await run(() => api.login({ ...U.formData(form), remember: form.remember.checked }));
      rememberLogin(form);
      toast(t('auth.welcome', { name: u.name }), 'success');
      await refresh();
      navigate(next);
    } catch (err) { show(err, form); }
  };

  return (
    <Shell title={t('auth.loginTitle')} sub={t('auth.loginSub')}
      foot={<>{t('auth.noAccount')} <Link to={'/register' + qs}>{t('auth.registerLink')}</Link></>}>
      <form noValidate onSubmit={onSubmit}>
        <Field name="email" errors={errors} label={t('auth.email')} htmlFor="email">
          <input className="input" id="email" name="email" type="text" inputMode="email" autoComplete="username" autoCapitalize="off" spellCheck="false" required />
        </Field>
        <Field name="password" errors={errors} label={t('auth.password')} htmlFor="password">
          <PasswordInput className="input" id="password" name="password" autoComplete="current-password" required />
        </Field>
        <label className="remember">
          <input type="checkbox" name="remember" defaultChecked />
          <span>{t('auth.remember')}</span>
        </label>
        <small className="hint remember-hint">{t('auth.rememberHint')}</small>
        <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy}>{t('auth.loginBtn')}</BusyButton>
      </form>
    </Shell>
  );
}

export function Register() {
  const { user } = useSession();
  const { next } = useNext();
  const [sent, setSent] = useState(null); // { email, testCode } after step 1
  // Every visit starts from the form; an unfinished registration is dropped
  useEffect(() => { api.cancelRegistration().catch(() => {}); }, []);
  if (user) return <Navigate replace to={next} />;
  if (sent) return <CodeStep sent={sent} onRestart={() => { api.cancelRegistration().catch(() => {}); setSent(null); }} />;
  return <RegisterForm onSent={setSent} />;
}

function RegisterForm({ onSent }) {
  const { qs } = useNext();
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const [pw, setPw] = useState({ a: '', b: '' });

  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    try { onSent(await run(() => api.register(U.formData(form)))); } catch (err) { show(err, form); }
  };
  // While typing the repeated password, say whether the two match (and drop an error left by the last submit)
  const onPw = (k) => (e) => { setPw((p) => ({ ...p, [k]: e.target.value })); clear('password2'); };

  return (
    <Shell title={t('auth.registerTitle')} sub={t('auth.registerSub')}
      foot={<>{t('auth.haveAccount')} <Link to={'/login' + qs}>{t('auth.loginLink')}</Link></>}>
      <form noValidate onSubmit={onSubmit}>
        <div className="field-row">
          <Field name="firstName" errors={errors} label={t('auth.firstName')} htmlFor="firstName" required>
            <input className="input" id="firstName" name="firstName" autoComplete="given-name" maxLength={40} required />
          </Field>
          <Field name="lastName" errors={errors} label={t('auth.lastName')} htmlFor="lastName" required>
            <input className="input" id="lastName" name="lastName" autoComplete="family-name" maxLength={40} required />
          </Field>
        </div>
        <Field name="email" errors={errors} label={t('auth.email')} htmlFor="email" required>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field name="phone" errors={errors} label={t('auth.phone')} htmlFor="phone" required>
          <input className="input" id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+374 XX XXX XXX" required />
        </Field>
        <Field name="password" errors={errors} label={t('auth.password')} htmlFor="password" required hint={t('auth.passwordHint')}>
          <PasswordInput className="input" id="password" name="password" autoComplete="new-password" minLength={8} required onChange={onPw('a')} />
        </Field>
        <Field name="password2" errors={errors} label={t('auth.password2')} htmlFor="password2" required>
          <PasswordInput className="input" id="password2" name="password2" autoComplete="new-password" required onChange={onPw('b')} />
          {pw.b && !errors.password2 ? (
            <small className={'hint pw-match' + (pw.a === pw.b ? ' ok' : '')}>{t(pw.a === pw.b ? 'auth.passwordsMatch' : 'validation.password_mismatch')}</small>
          ) : null}
        </Field>
        <p className="muted small">{t('auth.requiredNote')}</p>
        <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy}>{t('auth.registerBtn')}</BusyButton>
      </form>
    </Shell>
  );
}

// Step 2: enter the 6-digit code sent to the email
function CodeStep({ sent, onRestart }) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const { next } = useNext();
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const [code, setCode] = useState('');
  const [testCode, setTestCode] = useState(sent.testCode);
  const input = useRef(null);
  useEffect(() => { if (input.current) input.current.focus(); }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    try {
      const u = await run(() => api.confirmRegistration(code));
      toast(t('auth.registered', { name: u.name }), 'success', 5000);
      await refresh();
      navigate(next);
    } catch (err) { show(err, form); if (input.current) input.current.select(); }
  };
  const resend = async () => {
    try {
      const again = await api.resendCode();
      setTestCode(again.testCode);
      toast(t('auth.code.resent'), 'success');
      setCode('');
      if (input.current) input.current.focus();
    } catch (err) { show(err); }
  };

  return (
    <Shell title={t('auth.code.title')} sub={t('auth.code.sub', { email: sent.email })}
      foot={<>
        <button className="link-btn" type="button" onClick={resend}>{t('auth.code.resend')}</button>
        {' · '}
        <a href="/register" onClick={(e) => { e.preventDefault(); onRestart(); }}>{t('auth.code.change')}</a>
      </>}>
      {testCode ? (
        <div className="notice code-test"><strong>{t('auth.code.testTitle')}</strong> {t('auth.code.testText')} <span className="code">{testCode}</span></div>
      ) : null}
      <form noValidate onSubmit={onSubmit}>
        <Field name="code" errors={errors} label={t('auth.code.label')} htmlFor="code">
          <input className="input code-input" id="code" name="code" ref={input} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" required
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </Field>
        <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy}>{t('auth.code.confirm')}</BusyButton>
      </form>
    </Shell>
  );
}
