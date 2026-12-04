'use client';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/components/I18n';
import Loading from '@/components/Loading';
import PageHead from '@/components/PageHead';
import { OversightTabs } from '@/components/OversightTabs';
import { api } from '@/lib/client';

/** Administrators decide reports about listings. A person decides every one: nothing is hidden or withdrawn automatically. */
export default function ListingReports() {
  const { t } = useI18n(); const word = (k: string) => (t as any)(k) as string;
  const [filter, setFilter] = useState('open'), [rows, setRows] = useState<any[] | null>(null), [denied, setDenied] = useState(false);
  const [note, setNote] = useState<Record<string, string>>({}), [withdraw, setWithdraw] = useState<Record<string, boolean>>({}), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const load = useCallback(async () => {
    const r = await api(`admin/listing-reports${filter === 'open' ? '?status=open' : ''}`);
    if (r.status === 403) { setDenied(true); return; }
    setRows((r.data as any[]) ?? []);
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  async function decide(id: string, decision: 'upheld' | 'dismissed') {
    setMsg(''); setErr('');
    const r = await api(`admin/listing-reports/${id}/decision`, { method: 'POST', body: { decision, withdrawListing: decision === 'upheld' && !!withdraw[id], note: note[id] ?? '' } });
    if (r.status === 201) { setMsg(t('cn_decided')); setNote({ ...note, [id]: '' }); load(); } else setErr(t('genericError'));
  }
  if (denied) return <p className="error">{t('noAccess')}</p>;
  return (
    <>
      <PageHead eyebrow={t('appName')} title={t('ovTitle')} />
      <OversightTabs />
      <p className="msg">{t('cn_qHint')}</p>
      <div className="toolbar">
        <label htmlFor="lrf">{t('status')}</label>
        <select id="lrf" value={filter} onChange={(e) => { setRows(null); setFilter(e.target.value); }}><option value="open">{t('cn_fOpen')}</option><option value="all">{t('cn_fAll')}</option></select>
      </div>
      {msg && <p className="msg" role="status">{msg}</p>}{err && <p className="error" role="alert">{err}</p>}
      {rows === null ? <Loading /> : rows.length === 0 ? <div className="empty">{t('cn_noQueue')}</div> : rows.map((r) => (
        <article className="card" key={r.id}>
          <div className="row"><strong>{r.propertyName}{r.unitLabel ? ` · ${r.unitLabel}` : ''}</strong><span className={`vstate ${r.status === 'open' ? 'wait' : r.status === 'upheld' ? 'bad' : 'ok'}`}>{r.status === 'open' ? t('cn_fOpen') : word('cn_rstatus_' + r.status)}</span><span className="spacer" /><span className="msg">{new Date(r.createdAt).toLocaleString()}</span></div>
          <p className="msg">{t('cn_org')}: {r.organisation} · {t('cn_listingNow')}: {r.listingStatus} · {r.openOnListing} {t('cn_openOnListing')}{r.fakeOpenOnListing > 0 ? ` (${r.fakeOpenOnListing} ${t('cn_fakeOpen')})` : ''}</p>
          <p><strong>{word('cn_reason_' + r.reason)}</strong>{r.note ? `: ${r.note}` : ''}</p>
          <p className="msg">{t('cn_reporterStats').replace('{n}', String(r.reporterTotal)).replace('{d}', String(r.reporterDismissed))}</p>
          {r.outcomeNote && <p><strong>{t('cn_outcome')}:</strong> {r.outcomeNote}{r.withdrewListing ? ` (${t('cn_withdrawn')})` : ''}</p>}
          {r.status === 'open' && (r.isYours ? <p className="msg">{t('cn_yoursReport')}</p> : (
            <>
              <label htmlFor={`n-${r.id}`}>{t('cn_noteDecision')}</label>
              <textarea id={`n-${r.id}`} rows={3} maxLength={500} value={note[r.id] ?? ''} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} />
              <label className="chk" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto', minWidth: 0 }} checked={!!withdraw[r.id]} onChange={(e) => setWithdraw({ ...withdraw, [r.id]: e.target.checked })} /><span>{t('cn_withdrawToo')}</span></label>
              <div className="row">
                <button onClick={() => decide(r.id, 'upheld')} disabled={(note[r.id] ?? '').trim().length < 5}>{t('cn_uphold')}</button>
                <button className="secondary" onClick={() => decide(r.id, 'dismissed')} disabled={(note[r.id] ?? '').trim().length < 5}>{t('cn_dismiss')}</button>
              </div>
            </>
          ))}
        </article>
      ))}
    </>
  );
}
