import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { useUser } from '../context/UserContext.jsx';
import { updateInvestment } from '../lib/api.js';

// Status colors (good / critical) — reserved, paired with +/- sign & labels.
const GAIN = '#4ade80';
const LOSS = '#d3ddd6';
const signColor = (n) => (n >= 0 ? GAIN : LOSS);

function StatTile({ label, value, sub, tone }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3 sm:p-4">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className={`mt-1 break-words text-base font-semibold tabular-nums sm:text-xl ${tone || 'text-slate-100'}`}>{value}</p>
      {sub && <p className="mt-0.5 break-words text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

// Inline editor for a holding's current value → live PnL recompute.
function HoldingRow({ inv, format, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(inv.currentValue);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await updateInvestment(inv.id, { currentValue: Number(val) });
      setEditing(false);
      onUpdated?.();
    } finally {
      setBusy(false);
    }
  };

  const up = inv.pnl >= 0;
  return (
    <li className="flex flex-col items-stretch justify-between gap-2 py-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{inv.assetName}</p>
        <p className="text-xs text-slate-500">
          {inv.assetType} · invested {format(inv.investedAmount)}
        </p>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 min-[420px]:justify-start min-[420px]:gap-3">
        {editing ? (
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              className="w-24 rounded-lg bg-ink-900 border border-white/10 px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-accent-invest/50"
            />
            <button
              onClick={save}
              disabled={busy}
              className="rounded-lg bg-brand-500 px-2 py-1 text-xs font-bold text-ink-900 disabled:opacity-60"
            >
              {busy ? '…' : 'Save'}
            </button>
          </div>
        ) : (
          <div className="text-right">
            <p className="text-sm font-semibold">{format(inv.currentValue)}</p>
            <p className="text-xs font-medium" style={{ color: signColor(inv.pnl) }}>
              {up ? '▲' : '▼'} {up ? '+' : ''}
              {inv.roi}% ({up ? '+' : ''}
              {format(inv.pnl)})
            </p>
          </div>
        )}
        <button
          onClick={() => (editing ? setEditing(false) : setEditing(true))}
          className="text-xs text-slate-400 hover:text-white"
          title="Update current value"
        >
          {editing ? '✕' : '✎'}
        </button>
      </div>
    </li>
  );
}

export default function InvestmentDashboard({ data, onRefresh }) {
  const { format } = useUser();
  const summary = data?.summary;
  const investments = data?.investments || [];
  const history = data?.history || [];
  const historySummary = data?.historySummary;

  if (!investments.length && !history.length) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-slate-500">
        No investments yet — log one from the Quick Add panel (Investment tab).
      </div>
    );
  }

  const chartData = (summary?.classes || []).map((c) => ({
    name: c.assetType,
    pnl: c.pnl,
    roi: c.roi,
  }));

  const gainTone = (summary?.pnl || 0) >= 0 ? 'text-brand-400' : 'text-accent-expense';
  const historyGainTone = (historySummary?.pnl || 0) >= 0 ? 'text-brand-400' : 'text-accent-expense';

  return (
    <div className="space-y-5">
      {investments.length > 0 && <>
      {/* Portfolio rollup */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Invested" value={format(summary.invested)} />
        <StatTile label="Current + returns" value={format(summary.current)} />
        <StatTile
          label="Total PnL"
          value={`${summary.pnl >= 0 ? '+' : ''}${format(summary.pnl)}`}
          tone={gainTone}
        />
        <StatTile
          label="ROI"
          value={`${summary.roi >= 0 ? '+' : ''}${summary.roi}%`}
          tone={gainTone}
          sub={summary.pnl >= 0 ? 'in profit' : 'in loss'}
        />
      </div>

      {/* PnL by asset class */}
      <div>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h4 className="text-sm font-semibold text-white">Gain or loss by investment type</h4>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">Green means the value went up. White means it went down. Longer bars show a larger change.</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: GAIN }} />Profit
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LOSS }} />Loss
            </span>
          </div>
        </div>
        <div className="w-full" style={{ height: `${Math.max(190, chartData.length * 42)}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false}
                tickFormatter={(v) => format(v, { compact: true })} />
              <YAxis type="category" dataKey="name" tick={{ fill: '#cbd5d1', fontSize: 11 }} axisLine={false} tickLine={false} width={82} />
              <ReferenceLine x={0} stroke="rgba(255,255,255,0.35)" />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                contentStyle={{ background: '#0b0f17', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 }}
                formatter={(value, _n, p) => [`${format(value)} (${p.payload.roi}%)`, 'PnL']}
              />
              <Bar dataKey="pnl" radius={[0, 6, 6, 0]} maxBarSize={24}>
                {chartData.map((d) => (
                  <Cell key={d.name} fill={signColor(d.pnl)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Holdings list */}
      <div>
        <h4 className="mb-1 text-sm font-bold text-slate-300">Holdings</h4>
        <motion.ul layout className="divide-y divide-white/5">
          {investments.map((inv) => (
            <HoldingRow key={inv.id} inv={inv} format={format} onUpdated={onRefresh} />
          ))}
        </motion.ul>
      </div>
      </>}

      {history.length > 0 && (
        <section className="border-t border-white/[0.07] pt-5">
          <div className="mb-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-green-300/80">Closed holdings</p>
            <h4 className="mt-1 text-sm font-semibold text-white">Past investment performance</h4>
            <p className="mt-1 text-xs leading-5 text-slate-400">See where you invested, how much came back, and the profit or loss for each completed investment.</p>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Past investments" value={history.length} sub="Closed holdings" />
            <StatTile label="Total invested" value={format(historySummary?.invested || 0)} />
            <StatTile
              label="Overall profit / loss"
              value={`${(historySummary?.pnl || 0) >= 0 ? '+' : ''}${format(historySummary?.pnl || 0)}`}
              tone={historyGainTone}
              sub={`${(historySummary?.roi || 0) >= 0 ? '+' : ''}${historySummary?.roi || 0}% overall return`}
            />
          </div>

          <ul className="space-y-2 sm:hidden">
            {history.map((inv) => {
              const recovered = inv.currentValue + inv.realizedValue;
              const profitable = inv.pnl >= 0;
              return (
                <li key={inv.id} className="min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-white">{inv.assetName}</p>
                      <p className="mt-0.5 break-words text-[11px] text-slate-500">{inv.assetType} · opened {new Date(inv.openedAt || inv.createdAt).toLocaleDateString()}</p>
                    </div>
                    <span className={`shrink-0 text-right text-xs font-semibold tabular-nums ${profitable ? 'text-green-200' : 'text-rose-200'}`}>{profitable ? '+' : ''}{format(inv.pnl)}<br />({profitable ? '+' : ''}{inv.roi}%)</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2 text-xs">
                    <div><span className="block text-slate-500">Invested</span><span className="break-words text-slate-200">{format(inv.investedAmount)}</span></div>
                    <div><span className="block text-slate-500">Returned / final</span><span className="break-words text-slate-200">{format(recovered)}</span></div>
                    <div className="col-span-2"><span className="block text-slate-500">Closed</span><span className="text-slate-300">{inv.closedAt ? new Date(inv.closedAt).toLocaleDateString() : '—'}</span></div>
                  </div>
                  {inv.notes && <p className="mt-2 break-words text-[11px] text-slate-500">{inv.notes}</p>}
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto rounded-2xl border border-white/[0.07] sm:block">
            <table className="w-full min-w-[650px] text-left text-xs">
              <thead className="bg-white/[0.035] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Investment</th>
                  <th className="px-4 py-3 text-right font-medium">Invested</th>
                  <th className="px-4 py-3 text-right font-medium">Returned / final value</th>
                  <th className="px-4 py-3 text-right font-medium">Profit / loss</th>
                  <th className="px-4 py-3 text-right font-medium">Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {history.map((inv) => {
                  const recovered = inv.currentValue + inv.realizedValue;
                  const profitable = inv.pnl >= 0;
                  return (
                    <tr key={inv.id} className="text-slate-200">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{inv.assetName}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{inv.assetType} · opened {new Date(inv.openedAt || inv.createdAt).toLocaleDateString()}</p>
                        {inv.notes && <p className="mt-0.5 max-w-56 truncate text-[11px] text-slate-500" title={inv.notes}>{inv.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{format(inv.investedAmount)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{format(recovered)}</td>
                      <td className={`px-4 py-3 text-right font-semibold tabular-nums ${profitable ? 'text-green-200' : 'text-rose-200'}`}>
                        {profitable ? '+' : ''}{format(inv.pnl)} <span className="font-normal opacity-70">({profitable ? '+' : ''}{inv.roi}%)</span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-400">{inv.closedAt ? new Date(inv.closedAt).toLocaleDateString() : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
