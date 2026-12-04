'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useI18n } from './I18n';
import { api } from '@/lib/client';

const REASONS = ['wrong_price', 'wrong_details', 'already_let', 'fake_or_scam', 'other'] as const;

/** On a home's page: contact the manager, and report the listing. Both need a signed-in person; nothing is sent to anyone's phone. */
export default function ContactPanel({ listingId }: { listingId: string }) {
  const { t } = useI18n(); const word = (k: string) => (t as any)(k) as string;
  const [signed, setSigned] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [message, setMessage] = useState(''), [share, setShare] = useState(false), [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [err, setErr] = useState('');
  const [open, setOpen] = useState(false), [reason, setReason] = useState<string>('wrong_price'), [note, setNote] = useState(''), [rBusy, setRBusy] = useState(false), [rSent, setRSent] = useState(false), [rErr, setRErr] = useState('');
  useEffect(() => { api('me/enquiries', { quiet: true }).then((r) => setSigned(r.status === 200 ? 'yes' : 'no')).catch(() => setSigned('no')); }, []);

  const fail = (status: number, dup: string) => status === 409 ? dup : status === 403 ? t('cn_own') : status === 404 ? t('cn_gone') : status === 429 ? t('cn_tooMany') : t('genericError');
  async function send(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await api('me/enquiries', { method: 'POST', body: { listingId, message, sharePhone: share }, quiet: true });
    setBusy(false);
    if (r.status === 201) { setSent(true); setMessage(''); } else setErr(fail(r.status, t('cn_alreadyOpen')));
  }
  async function sendReport(e: FormEvent) {
    e.preventDefault(); setRBusy(true); setRErr('');
    const r = await api('me/listing-reports', { method: 'POST', body: { listingId, reason, note: note.trim() || undefined }, quiet: true });
    setRBusy(false);
    if (r.status === 201) { setRSent(true); setNote(''); } else setRErr(fail(r.status, t('cn_reportDuplicate')));
  }

  return (
    <>
      <section className="panel" aria-labelledby="cn-h">
        <h2 id="cn-h" style={{ marginTop: 0 }}>{t('cn_title')}</h2>
        {signed === 'unknown' ? null : signed === 'no' ? (
          <>
            <p className="msg">{t('cn_signInHint')}</p>
            <Link className="btn" href={`/login?next=/homes/${listingId}`}>{t('cn_signInTo')}</Link>
          </>
        ) : sent ? (
          <p className="msg" role="status">{t('cn_sent')} <Link href="/enquiries">{t('cn_viewMine')}</Link></p>
        ) : (
          <form onSubmit={send}>
            <p className="msg">{t('cn_notice')}</p>
            <label htmlFor="cn-msg">{t('cn_messageLabel')}</label>
            <textarea id="cn-msg" rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} aria-describedby="cn-msg-h" required />
            <p id="cn-msg-h" className="msg">{t('cn_messageHint')}</p>
            <label className="chk" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <input type="checkbox" style={{ width: 'auto', minWidth: 0, marginTop: 4 }} checked={share} onChange={(e) => setShare(e.target.checked)} />
              <span>{t('cn_shareLabel')}<br /><span className="msg">{t('cn_shareHint')}</span></span>
            </label>
            {err && <p className="error" role="alert">{err}</p>}
            <button disabled={busy || !message.trim()}>{t('cn_send')}</button>
          </form>
        )}
      </section>

      {signed === 'yes' && (
        <section className="panel" aria-labelledby="cn-r">
          <h2 id="cn-r" style={{ marginTop: 0 }}>{t('cn_report')}</h2>
          {rSent ? <p className="msg" role="status">{t('cn_reportSent')}</p> : !open ? (
            <button type="button" className="secondary" onClick={() => setOpen(true)}>{t('cn_report')}</button>
          ) : (
            <form onSubmit={sendReport}>
              <p className="msg">{t('cn_reportIntro')}</p>
              <label htmlFor="cn-reason">{t('cn_reasonLabel')}</label>
              <select id="cn-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r} value={r}>{word('cn_reason_' + r)}</option>)}</select>
              <label htmlFor="cn-note">{t('cn_noteLabel')}</label>
              <textarea id="cn-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} required={reason === 'other'} />
              {rErr && <p className="error" role="alert">{rErr}</p>}
              <button disabled={rBusy || (reason === 'other' && !note.trim())}>{t('cn_sendReport')}</button>
            </form>
          )}
        </section>
      )}
    </>
  );
}
