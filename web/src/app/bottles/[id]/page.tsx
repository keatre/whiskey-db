'use client';

import Image from 'next/image';
import RetailPricePanel, { type RetailPrices } from '../../../components/RetailPricePanel';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { apiPath } from "../../../lib/apiPath";
import { currency } from '../../../lib/format';
import MarkdownViewer from '../../../components/MarkdownViewer';
// import AdminOnly from '../../../components/AdminOnly'; // ⬅️ remove
import { useMe } from '../../../lib/useMe'; // ⬅️ add
import { formatDateTime } from '../../../lib/formatDate';

const API = process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000';

const PLACEHOLDER_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="16" fill="#222"/>
  <g fill="none" stroke="#888" stroke-width="8" stroke-linecap="round">
    <rect x="96" y="36" width="64" height="28" rx="6"/>
    <path d="M104 64h48v16c0 6-3 12-8 16l-8 6v96c0 8-6 14-14 14s-14-6-14-14v-96l-8-6c-5-4-8-10-8-16V64z"/>
    <line x1="112" y1="140" x2="144" y2="140"/>
    <line x1="112" y1="164" x2="144" y2="164"/>
  </g>
</svg>`);

type Bottle = {
  bottle_id: number;
  brand: string;
  expression?: string;
  distillery?: string;
  style?: string;
  region?: string;
  age?: number;
  abv?: number;
  proof?: number;
  size_ml?: number;
  release_year?: number;
  barcode_upc?: string;
  image_url?: string;
  mashbill_markdown?: string;
  notes_markdown?: string;
  is_rare: boolean;
};

type Purchase = {
  purchase_id: number;
  bottle_id: number;
  purchase_date?: string;
  price_paid?: number;
  quantity: number;
  status?: string;
};

type Valuation = {
  barcode_upc: string;
  price: number | null;
  currency?: string | null;
  source?: string | null;
  as_of?: string | null;
};

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '160px 1fr',
        gap: 12,
        padding: '6px 0',
        borderTop: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      <div style={{ opacity: 0.7 }}>{label}</div>
      <div>{value}</div>
    </div>
  );
}

export default function BottleDetailPage() {
  const params = useParams();
  const id = Number(params?.id);

  const [bottle, setBottle] = useState<Bottle | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [retail, setRetail] = useState<RetailPrices | null>(null);
  const [valuation, setValuation] = useState<Valuation | null>(null);
  const [loading, setLoading] = useState(true);
  const [imageErrored, setImageErrored] = useState(false);

  // ⬇️ read live auth/role from shared SWR cache
  const { me, isAdmin } = useMe();

  useEffect(() => {
    setImageErrored(false);
  }, [bottle?.image_url]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      try {
        const [resB, resP] = await Promise.all([
          fetch(`${API}/bottles/${id}`, { credentials: 'include' }),
          fetch(`${API}/purchases?bottle_id=${id}`, { credentials: 'include' }),
        ]);

        if (resB.ok) {
          const b = await resB.json();
          if (!mounted) return;
          setBottle(b);

          if (b?.barcode_upc) {
            try {
              const resV = await fetch(
                `${API}/valuation?upc=${encodeURIComponent(b.barcode_upc)}`,
                { credentials: 'include' }
              );
              if (mounted && resV.ok) setValuation(await resV.json());
            } catch { /* ignore */ }
          } else {
            setValuation(null);
          }
        } else {
          if (!mounted) return;
          setBottle(null);
          setValuation(null);
        }

        const p = resP.ok ? await resP.json() : [];
        if (!mounted) return;
        setPurchases(Array.isArray(p) ? p : []);
      } catch {
        if (!mounted) return;
        setBottle(null);
        setPurchases([]);
        setValuation(null);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    load();
    return () => { mounted = false; };
  }, [id]);

  const yourPrice = useMemo<number | null>(() => {
    if (!purchases.length) return null;
    const withDates = purchases
      .filter((p) => p.price_paid != null)
      .sort((a, b) => (a.purchase_date || '').localeCompare(b.purchase_date || ''));
    if (withDates.length && withDates[withDates.length - 1].price_paid != null) {
      return withDates[withDates.length - 1].price_paid!;
    }
    const priced = purchases.map((p) => p.price_paid).filter((x): x is number => x != null);
    if (!priced.length) return null;
    return Math.round((priced.reduce((s, n) => s + n, 0) / priced.length) * 100) / 100;
  }, [purchases]);

  const effectiveValuation = retail?.latest ? {
    price: retail.latest.price_cents / 100, currency: retail.latest.currency,
    source: 'LoveScotch', as_of: retail.latest.checked_at,
  } : valuation;
  const marketPrice = effectiveValuation?.price ?? null;
  const valuationAsOf = formatDateTime(effectiveValuation?.as_of);
  const delta = yourPrice != null && marketPrice != null && (effectiveValuation?.currency || 'USD') === 'USD' ? marketPrice - yourPrice : null;
  const deltaStr = delta == null ? undefined : `${delta >= 0 ? '+' : ''}${currency(delta)}`;

  if (loading) return <main><p>Loading…</p></main>;
  if (!bottle) return <main><p>Not found</p></main>;

  const abvStr = bottle.abv != null ? `${bottle.abv}%` : undefined;
  const proofStr = bottle.proof != null ? `${bottle.proof}` : undefined;
  const ageStr = bottle.age != null ? `${bottle.age} yrs` : undefined;
  const sizeStr = bottle.size_ml != null ? `${bottle.size_ml} ml` : undefined;

  return (
    <main>
      {/* Title + (admin-only) Edit */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0 }}>
          {bottle.brand}
          {bottle.is_rare ? (
            <sup
              style={{
                color: '#c9a227',
                fontWeight: 700,
                marginLeft: 6,
                letterSpacing: '0.02em',
              }}
            >
              R
            </sup>
          ) : null}
          {bottle.expression ? ` — ${bottle.expression}` : ''}
        </h1>
        <div style={{ marginLeft: 'auto' }}>
          {isAdmin && <Link href={`/bottles/${id}/edit`}>✏️ Edit Bottle</Link>}
        </div>
      </div>

      {/* Image */}
      {bottle.image_url && (
        <div style={{ margin: '12px 0' }}>
          <Image
            src={
              imageErrored
                ? PLACEHOLDER_SVG
                : apiPath(bottle.image_url)
            }
            alt={`${bottle.brand} ${bottle.expression ?? ''}`}
            width={420}
            height={420}
            style={{ maxWidth: 420, borderRadius: 8, height: 'auto' }}
            unoptimized
            onError={() => setImageErrored(true)}
          />
        </div>
      )}

      {/* Details */}
      <section
        className="card"
        style={{
          marginTop: 16,
          padding: '12px 16px',
          borderRadius: 8,
          background: 'rgba(255,255,255,0.03)',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Details</h2>
        <div style={{ marginTop: 6 }}>
          <Row label="Style" value={bottle.style} />
          <Row label="Region" value={bottle.region} />
          <Row label="Distillery" value={bottle.distillery} />
          <Row label="Age" value={ageStr} />
          <Row label="ABV" value={abvStr} />
          <Row label="Proof" value={proofStr} />
          <Row label="Size" value={sizeStr} />
          <Row label="Release Year" value={bottle.release_year} />
          <Row label="Barcode / UPC" value={bottle.barcode_upc} />
        </div>
      </section>

      {/* Pricing */}
      <section
        className="card"
        style={{
          marginTop: 16,
          padding: '12px 16px',
          borderRadius: 8,
          background: 'rgba(255,255,255,0.03)',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Pricing</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 12, marginTop: 6 }}>
          <div style={{ opacity: 0.7 }}>Your Price</div>
          <div>{yourPrice != null ? currency(yourPrice) : '—'}</div>

          <div style={{ opacity: 0.7 }}>Market Price</div>
          <div>
            {marketPrice != null ? (
              <>
                {currency(marketPrice, effectiveValuation?.currency || 'USD')}
                {effectiveValuation?.source && (
                  <>
                    {' '}
                    <span style={{ opacity: 0.7 }}>( {effectiveValuation.source}
                    {effectiveValuation.as_of ? <span style={{ opacity: 0.7 }}>, {valuationAsOf}</span> : null}
                    )</span>
                    {retail?.latest && <span> · {retail.latest.available ? 'In stock when checked' : 'Out of stock when checked'}
                      {retail.stale ? ' · Stale quote' : ''}{retail.link?.last_error ? ' · Last refresh failed' : ''}</span>}
                  </>
                )}
              </>
            ) : (
              '—'
            )}
            {['queued', 'matching'].includes(retail?.match?.status || '') && <span role="status"> · Checking UPC…</span>}
            {isAdmin && retail?.match && ['needs_review', 'no_match', 'missing_upc', 'error', 'unlinked'].includes(retail.match.status) && (
              <div role="status" style={{ marginTop: 6 }}>
                <strong>{retail.match.status === 'needs_review' ? 'Match needs confirmation: ' : 'UPC check result: '}</strong>
                {retail.match.message}{' '}
                <a href="#retail-price-details">Review lookup details</a>
              </div>
            )}
          </div>

          <div style={{ opacity: 0.7 }}>Delta</div>
          <div
            style={{
              color:
                delta == null
                  ? 'inherit'
                  : delta >= 0
                  ? 'var(--green, #4ade80)'
                  : 'var(--red, #f87171)',
            }}
          >
            {deltaStr ?? '—'}
          </div>
        </div>
      </section>

      {/* Mash Bill or Barrel */}
      {bottle.mashbill_markdown && (
        <section
          className="card"
          style={{
            marginTop: 16,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <h2 style={{ marginTop: 0 }}>Mash Bill / Barrel Info</h2>
          <MarkdownViewer>{bottle.mashbill_markdown}</MarkdownViewer>
        </section>
      )}

      {/* Notes */}
      {bottle.notes_markdown && (
        <section
          className="card"
          style={{
            marginTop: 16,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <h2 style={{ marginTop: 0 }}>Notes</h2>
          <MarkdownViewer>{bottle.notes_markdown}</MarkdownViewer>
        </section>
      )}

      {/* Purchases */}
      <section
        className="card"
        style={{
          marginTop: 16,
          padding: '12px 16px',
          borderRadius: 8,
          background: 'rgba(255,255,255,0.03)',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Purchases</h2>
        <ul style={{ marginTop: 8, listStyle: 'none', paddingLeft: 0 }}>
          {purchases.map((p) => (
            <li
              key={p.purchase_id}
              style={{
                marginBottom: 12,
                padding: '8px 0',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div>
                <strong>{p.purchase_date ?? '—'}</strong> · {currency(p.price_paid)} · {p.status ?? '—'}
              </div>
              {me.authenticated && (
                <div style={{ marginTop: 4 }}>
                  <Link href={`/purchases/${p.purchase_id}`}>View</Link>
                </div>
              )}
            </li>
          ))}
          {purchases.length === 0 && <li>No purchases yet.</li>}
        </ul>

        {/* Admin-only: Add Purchase */}
        {isAdmin && <Link href={`/bottles/${id}/purchases/new`}>+ Add Purchase</Link>}
      </section>
      <RetailPricePanel key={id} bottleId={id} purchases={purchases} barcode={bottle.barcode_upc} onChange={setRetail} />
    </main>
  );
}
