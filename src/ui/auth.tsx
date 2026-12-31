import { useEffect, useState } from 'preact/hooks';
import { t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import { supa, sync } from '../lib/sync.ts';
import { Logo } from './bits.tsx';

const why = (e: { status?: number; code?: string; name?: string }, other: string) => (e.name === 'AuthRetryableFetchError' || e.status === 0 ? t('netErr') : e.status === 429 ? t('tooMany') : other);

export function Auth() {
  const [reset, setReset] = useState(false), step = sync.step;
  return (
    <div class="auth">
      <button type="button" class="link lang" onClick={() => void store.setSettings({ lang: store.settings.lang === 'de' ? 'en' : 'de' })}>{t('other')}</button>
      <main><Logo s={48} />{step === 'enroll' ? <Enroll /> : step === 'code' ? <Code /> : step === 'password' ? <NewPassword /> : reset ? <Reset back={() => setReset(false)} /> : <Login onForgot={() => setReset(true)} />}</main>
    </div>
  );
}
function Form({ h, sub, go, submit, children, back, below }: { h: string; sub: string; go: string; submit: () => Promise<string | void>; children?: preact.ComponentChildren; back?: () => void; below?: preact.ComponentChildren }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); setErr(''); setErr((await submit().catch(() => t('netErr'))) ?? ''); setBusy(false); }}>
      <h1>{h}</h1><p>{sub}</p>{children}{err && <p class="err" role="alert">{err}</p>}
      <button type="submit" class="prim wide" disabled={busy}>{go}</button>{below}{back && <button type="button" class="link" onClick={back}>{t('prev')}</button>}
    </form>
  );
}
function Password({ label, value, onInput, isNew }: { label: string; value: string; onInput: (v: string) => void; isNew?: boolean }) {
  const [show, setShow] = useState(false);
  return <label class="fl">{label}<span class="pw"><input class="inp" type={(show ? 'text' : 'password') as 'text'} required minLength={isNew ? 10 : undefined} autocomplete={isNew ? 'new-password' : 'current-password'} value={value} onInput={(e) => onInput(e.currentTarget.value)} /><button type="button" class="link" onClick={() => setShow(!show)}>{t(show ? 'hide' : 'show')}</button></span></label>;
}
const Email = ({ value, onInput }: { value: string; onInput: (v: string) => void }) => <label class="fl">{t('email')}<input class="inp" type="email" required autocomplete="username" value={value} onInput={(e) => onInput(e.currentTarget.value)} /></label>;
const CodeInput = ({ value, onInput }: { value: string; onInput: (v: string) => void }) => <label class="fl">{t('code')}<input class="inp code" inputMode="numeric" autocomplete="one-time-code" pattern="\d{6}" maxLength={6} required placeholder="000000" value={value} onInput={(e) => onInput((e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '').slice(0, 6)))} /></label>;

function Login({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState(store.email), [pw, setPw] = useState('');
  return <Form h={t('signIn')} sub={t('signSub')} go={t('go')} submit={async () => { const { error } = await supa.auth.signInWithPassword({ email: email.trim(), password: pw }); if (error) return why(error, t('badLogin')); await sync.check(); }} below={<button type="button" class="link" onClick={onForgot}>{t('forgot')}</button>}><Email value={email} onInput={setEmail} /><Password label={t('pw')} value={pw} onInput={setPw} /></Form>;
}
async function verify(factorId: string, code: string): Promise<string | void> {
  const { error } = await supa.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return why(error, t('badCode'));
  await sync.check();
}
const leave = () => void supa.auth.signOut({ scope: 'local' }).then(() => sync.check());
function Code() {
  const [code, setCode] = useState('');
  return <Form h={t('codeH')} sub={t('codeSub')} go={t('open')} back={leave} submit={async () => { const { data, error } = await supa.auth.mfa.listFactors(); if (error) return why(error, t('badCode')); const x = data.totp[0]; if (!x) return t('badCode'); return verify(x.id, code); }}><CodeInput value={code} onInput={setCode} /></Form>;
}
let pending: Promise<{ id: string; qr: string; secret: string; uri: string } | null> | null = null;
async function enroll() {
  // Leftovers of an interrupted setup would block a new one.
  const { data } = await supa.auth.mfa.listFactors();
  for (const x of data?.all ?? []) if (x.factor_type === 'totp' && x.status !== 'verified') await supa.auth.mfa.unenroll({ factorId: x.id });
  const r = await supa.auth.mfa.enroll({ factorType: 'totp', issuer: 'Basic Calendar', friendlyName: 'Authenticator' });
  return r.error ? null : { id: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret, uri: r.data.totp.uri };
}
function Enroll() {
  const [x, setX] = useState<{ id: string; qr: string; secret: string; uri: string } | null>(null), [code, setCode] = useState(''), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; pending ??= enroll().catch(() => null); void pending.then((r) => { pending = null; if (on) { setX(r); setBad(!r); } }); return () => { on = false; }; }, []);
  return (
    <Form h={t('setupH')} sub={t('setupSub')} go={t('open')} back={leave} submit={async () => { if (!x) return t('netErr'); const r = await verify(x.id, code); return r; }}>
      {bad && <p class="err" role="alert">{t('netErr')}</p>}
      {x && <><img class="qr" src={x.qr} alt="QR-Code" width={190} height={190} /><p class="sub">{t('manual')}<br /><code>{x.secret.replace(/(.{4})/g, '$1 ')}</code></p><a class="link" href={x.uri}>{t('openApp')}</a></>}
      <CodeInput value={code} onInput={setCode} />
    </Form>
  );
}
function Reset({ back }: { back: () => void }) {
  const [email, setEmail] = useState(store.email), [sent, setSent] = useState(false);
  return <Form h={t('resetH')} sub={t('resetSub')} go={t('send')} back={back} submit={async () => { const { error } = await supa.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname }); if (error) return why(error, t('netErr')); setSent(true); }}><Email value={email} onInput={setEmail} />{sent && <p class="ok" role="status">{t('sent')}</p>}</Form>;
}
function NewPassword() {
  const [pw, setPw] = useState('');
  return <Form h={t('newPwH')} sub={t('newPwSub')} go={t('save')} submit={async () => { const { error } = await supa.auth.updateUser({ password: pw }); if (error && error.code !== 'same_password') return why(error, t('pwWeak')); sync.needPassword = false; await sync.check(); }}><Password label={t('pw')} value={pw} onInput={setPw} isNew /></Form>;
}
