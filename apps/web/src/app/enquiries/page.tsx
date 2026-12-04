'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useI18n } from '@/components/I18n';
import EmptyState from '@/components/EmptyState';
import Loading from '@/components/Loading';
import PageHead from '@/components/PageHead';
import { api } from '@/lib/client';

/** A signed-in person's own messages to managers (with the answers) and the reports they sent. */
export default function MyEnquiries() {
  const { t } = useI18n(); const word = (k: string) => (t as any)(k) as string;
  const [d, setD] = useState<{ enquiries: any[]; reports: any[] } | null>(null), [err, setErr] = useState(false);
  useEffect(() => { api('me/enquiries').then((r) => (r.status === 200 ? setD(r.data as any) : setErr(true))); }, []);
  if (err) return <p className="error" role="alert">{t('genericError')}</p>;
  if (!d) return <Loading />;
  const when = (s: string) => new Date(s).toLocaleDateString();
  return (
    <>
      <PageHead eyebrow={t('appName')} title={t('cn_mineTitle')} />
      {d.enquiries.length === 0 ? <EmptyState title={t('cn_mineTitle')} href="/homes" action={t('cn_findHomes')}>{t('cn_mineEmpty')}</EmptyState> : d.enquiries.map((e) => (
        <article className="card" key={e.id}>
          <div className="row"><strong>{e.propertyName}</strong><span className={`vstate ${e.status === 'replied' ? 'ok' : e.status === 'closed' ? '' : 'wait'}`}>{word('cn_status_' + e.status)}</span><span className="spacer" /><span className="msg">{t('cn_sentOn')} {when(e.createdAt)}</span></div>
          <p className="msg">{e.area ?? ''}{e.bedrooms !== null && e.bedrooms !== undefined ? ` · ${e.bedrooms === 0 ? t('bedsitter') : `${e.bedrooms} ${t('hm_bed')}`}` : ''} · {e.sharePhone ? t('cn_sharedYes') : t('cn_sharedNo')}</p>
          <p>{e.message}</p>
          {e.reply && <p className="panel"><strong>{t('cn_reply')}:</strong> {e.reply}</p>}
          {e.stillListed ? <Link href={`/homes/${e.listingId}`}>{t('cn_viewHome')}</Link> : <p className="msg">{t('cn_noLonger')}</p>}
        </article>
      ))}
      <h2>{t('cn_reportsTitle')}</h2>
      {d.reports.length === 0 ? <p className="msg">{t('cn_noReportsMine')}</p> : d.reports.map((r) => (
        <article className="card" key={r.id}>
          <div className="row"><strong>{r.propertyName}</strong><span className={`vstate ${r.status === 'open' ? 'wait' : r.status === 'upheld' ? 'ok' : ''}`}>{word('cn_rstatus_' + r.status)}</span><span className="spacer" /><span className="msg">{t('cn_sentOn')} {when(r.createdAt)}</span></div>
          <p>{word('cn_reason_' + r.reason)}{r.note ? `: ${r.note}` : ''}</p>
        </article>
      ))}
    </>
  );
}
