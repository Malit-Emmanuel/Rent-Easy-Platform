'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/components/I18n';
import Loading from '@/components/Loading';
import PageHead from '@/components/PageHead';
import { api } from '@/lib/client';

/** The organisation's inbox: what people asked about its homes, and the reports about its listings. The person who reported is never shown. */
export default function Inbox() {
  const { t } = useI18n(); const word = (k: string) => (t as any)(k) as string;
  const { orgId } = useParams<{ orgId: string }>();
  const [tab, setTab] = useState<'enq' | 'rep'>('enq');
  const [enq, setEnq] = useState<{ newCount: number; items: any[] } | null>(null), [reports, setReports] = useState<any[] | null>(null), [denied, setDenied] = useState(false);
  const [reply, setReply] = useState<Record<string, string>>({}), [err, setErr] = useState('');
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api(`orgs/${orgId}/enquiries`), api(`orgs/${orgId}/listing-reports`)]);
    if (a.status === 403) { setDenied(true); return; }
    setEnq(a.data as any); setReports((b.data as any[]) ?? []);
  }, [orgId]);
  useEffect(() => { load(); }, [load]);
  async function act(id: string, what: 'seen' | 'reply' | 'close') {
    setErr('');
    const r = await api(`orgs/${orgId}/enquiries/${id}/${what}`, { method: 'POST', body: what === 'reply' ? { reply: reply[id] ?? '' } : undefined });
    if (r.status === 201) { if (what === 'reply') setReply({ ...reply, [id]: '' }); load(); } else setErr(r.status === 409 ? t('genericError') : t('genericError'));
  }
  if (denied) return <p className="error">{t('noAccess')}</p>;
  if (!enq || !reports) return <Loading />;
  const when = (s: string) => new Date(s).toLocaleString();
  return (
    <>
      <PageHead eyebrow={t('appName')} title={t('cn_inboxTitle')} />
      <nav className="tabs" aria-label={t('cn_inboxTitle')}>
        <button className={tab === 'enq' ? 'on' : ''} aria-current={tab === 'enq' ? 'page' : undefined} onClick={() => setTab('enq')}>{t('cn_tabEnq')}{enq.newCount > 0 ? ` (${enq.newCount} ${t('cn_newCount')})` : ''}</button>
        <button className={tab === 'rep' ? 'on' : ''} aria-current={tab === 'rep' ? 'page' : undefined} onClick={() => setTab('rep')}>{t('cn_tabReports')}</button>
      </nav>
      {err && <p className="error" role="alert">{err}</p>}
      {tab === 'enq' ? (enq.items.length === 0 ? <div className="empty">{t('cn_noEnq')}</div> : enq.items.map((e) => (
        <article className="card" key={e.id}>
          <div className="row"><strong>{e.propertyName}{e.unitLabel ? ` · ${e.unitLabel}` : ''}</strong><span className={`vstate ${e.status === 'new' ? 'wait' : e.status === 'replied' ? 'ok' : ''}`}>{e.status === 'new' ? t('cn_fNew') : word('cn_status_' + e.status)}</span><span className="spacer" /><span className="msg">{when(e.createdAt)}</span></div>
          <p className="msg">{t('cn_from')}: {e.tenant.name ?? t('cn_anon')}{e.tenant.phone ? ` · ${t('cn_phone')}: ${e.tenant.phone}` : ` · ${t('cn_noPhone')}`}</p>
          <p>{e.message}</p>
          {e.reply && <p className="panel"><strong>{t('cn_reply')}:</strong> {e.reply}</p>}
          {(e.status === 'new' || e.status === 'seen') && (
            <>
              <label htmlFor={`r-${e.id}`}>{t('cn_replyLabel')}</label>
              <textarea id={`r-${e.id}`} rows={3} maxLength={500} value={reply[e.id] ?? ''} onChange={(ev) => setReply({ ...reply, [e.id]: ev.target.value })} />
              <p className="msg">{t('cn_replyHint')}</p>
              <div className="row">
                <button onClick={() => act(e.id, 'reply')} disabled={!(reply[e.id] ?? '').trim()}>{t('cn_sendReply')}</button>
                {e.status === 'new' && <button className="secondary" onClick={() => act(e.id, 'seen')}>{t('cn_markSeen')}</button>}
                <button className="secondary" onClick={() => act(e.id, 'close')}>{t('cn_close')}</button>
              </div>
            </>
          )}
          {e.status === 'replied' && <div className="row"><button className="secondary" onClick={() => act(e.id, 'close')}>{t('cn_close')}</button></div>}
        </article>
      ))) : (
        <>
          <p className="msg">{t('cn_reportsHint')}</p>
          {reports.length === 0 ? <div className="empty">{t('cn_noReports')}</div> : reports.map((r) => (
            <article className="card" key={r.id}>
              <div className="row"><strong>{r.propertyName}{r.unitLabel ? ` · ${r.unitLabel}` : ''}</strong><span className={`vstate ${r.status === 'open' ? 'wait' : r.status === 'upheld' ? 'bad' : 'ok'}`}>{word('cn_rstatus_' + r.status)}</span><span className="spacer" /><span className="msg">{when(r.createdAt)}</span></div>
              <p>{word('cn_reason_' + r.reason)}{r.note ? `: ${r.note}` : ''}</p>
              {r.outcomeNote && <p><strong>{t('cn_outcome')}:</strong> {r.outcomeNote}{r.withdrewListing ? ` (${t('cn_withdrawn')})` : ''}</p>}
            </article>
          ))}
        </>
      )}
    </>
  );
}
