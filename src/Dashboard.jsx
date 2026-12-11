import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import OmniInput from './components/OmniInput.jsx';
import InsightsPanel from './components/InsightsPanel.jsx';
import CashflowBreakdown from './components/CashflowBreakdown.jsx';
import InvestmentDashboard from './components/InvestmentDashboard.jsx';
import LoansDashboard from './components/LoansDashboard.jsx';
import { getInsights, listTransactions, listInvestments, listLoans } from './lib/api.js';
import { useUser } from './context/UserContext.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { CURRENCY_SYMBOLS } from './constants/finance.js';

const typeDot = { Income: 'bg-green-400', Expense: 'bg-white/50', Investment: 'bg-emerald-200' };

function thisMonthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { from: from.toISOString(), to: to.toISOString() };
}

function CurrencySwitcher() {
  const { currency, save } = useUser();
  return (
    <label className="glass-control flex items-center gap-2 rounded-full px-3 py-2">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Currency</span>
      <select value={currency} onChange={(e) => save({ baseCurrency: e.target.value })} className="max-w-[4.5rem] bg-transparent text-xs font-semibold text-white outline-none" title="Base currency">
        {Object.keys(CURRENCY_SYMBOLS).map((code) => <option key={code} value={code} className="bg-ink-900">{code}</option>)}
      </select>
    </label>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const email = user?.email;
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
  const initials = (user?.user_metadata?.full_name || user?.user_metadata?.name || email || 'U').trim().charAt(0).toUpperCase();
  return (
    <div className="glass-control flex items-center gap-2 rounded-full p-1.5 pr-2">
      {avatar && !avatarFailed ? <img src={avatar} alt="Profile" onError={() => setAvatarFailed(true)} className="h-8 w-8 rounded-full border border-white/15 object-cover" /> : (
        <div aria-label="Profile" className="flex h-8 w-8 items-center justify-center rounded-full border border-green-300/20 bg-green-300/10 text-xs font-bold text-green-200">{initials}</div>
      )}
      <button onClick={signOut} className="px-2 text-xs font-medium text-slate-300 transition hover:text-white" title={email ? `Signed in as ${email}` : 'Sign out'}>Sign out</button>
    </div>
  );
}

function SectionTitle({ eyebrow, title, detail }) {
  return (
    <div className="mb-5">
      {eyebrow && <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-green-300/80">{eyebrow}</p>}
      <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">{title}</h2>
      {detail && <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>}
    </div>
  );
}

function fullDateTime(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(date);
}

function DetailField({ label, children }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <div className="mt-1.5 break-words text-sm leading-6 text-slate-100">{children}</div>
    </div>
  );
}

function ActivityDetail({ transaction, format, onClose }) {
  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!transaction) return null;
  const investment = transaction.investment;
  const isInvestmentPayout = Boolean(investment) && /^Investment (return|sale)$/i.test(transaction.category || '');
  const displayType = isInvestmentPayout ? 'Investment payout' : transaction.type;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="activity-detail-title" className="glass-panel max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5 sm:p-7">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-green-300/80">Activity details</p>
            <h2 id="activity-detail-title" className="mt-1 break-words text-xl font-semibold text-white sm:text-2xl">{transaction.category || displayType}</h2>
            <p className="mt-1 text-sm text-slate-400">{displayType} · {transaction.bucket || 'No budget bucket'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close activity details" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-lg text-slate-300 hover:bg-white/[0.06]">×</button>
        </header>

        <div className="mb-5 rounded-2xl border border-green-300/15 bg-green-300/[0.06] p-4">
          <p className="text-xs text-green-100/65">Recorded amount</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-white">{format(transaction.amount)}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <DetailField label="Transaction date & time">{fullDateTime(transaction.date)}</DetailField>
          <DetailField label="Added to tracker">{fullDateTime(transaction.createdAt)}</DetailField>
          <DetailField label="Activity type">{displayType}</DetailField>
          <DetailField label="Category / asset">{transaction.category || 'Not specified'}</DetailField>
          <DetailField label="Budget bucket">{transaction.bucket || 'Not assigned'}</DetailField>
          {transaction.investmentId && <DetailField label="Investment record ID">{transaction.investmentId}</DetailField>}
        </div>

        <div className="mt-3">
          <DetailField label="Note / reason">{transaction.notes || 'No note or reason was entered for this activity.'}</DetailField>
        </div>

        {investment && (
          <section className="mt-5 border-t border-white/[0.07] pt-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Linked investment</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <DetailField label="Holding">{investment.assetName} · {investment.assetType}</DetailField>
              <DetailField label="Status">{investment.status || 'Not available'}</DetailField>
              <DetailField label="Original amount invested">{format(investment.investedAmount)}</DetailField>
              <DetailField label="Current value">{format(investment.currentValue)}</DetailField>
              <DetailField label="Recorded returns">{format(investment.realizedValue)}</DetailField>
              <DetailField label="Investment opened">{fullDateTime(investment.openedAt)}</DetailField>
            </div>
            {investment.notes && <div className="mt-3"><DetailField label="Investment note">{investment.notes}</DetailField></div>}
          </section>
        )}

        <p className="mt-5 break-all text-[10px] text-slate-600">Activity ID: {transaction.id}</p>
      </section>
    </div>,
    document.body
  );
}

export default function Dashboard() {
  const { format, loading: userLoading, schemaMissing } = useUser();
  const [insights, setInsights] = useState(null);
  const [recent, setRecent] = useState([]);
  const [portfolio, setPortfolio] = useState(null);
  const [loans, setLoans] = useState([]);
  const [schemaError, setSchemaError] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextInsights, transactions, investments, loanRecords] = await Promise.all([
        getInsights(thisMonthRange()), listTransactions({ all: true }), listInvestments(), listLoans(),
      ]);
      setInsights(nextInsights);
      setRecent(transactions);
      setPortfolio(investments);
      setLoans(loanRecords);
      setSchemaError(false);
    } catch (error) {
      setInsights(null);
      setSchemaError(error?.code === 'PGRST205');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const totals = insights?.cashflow?.summary?.totals;
  const cashflowSummary = insights?.cashflow?.summary;
  const stats = [
    { label: 'Regular income', value: totals?.income || 0, note: 'Investment payouts are tracked separately', marker: 'bg-green-300' },
    { label: 'Everyday spending', value: totals?.expense || 0, note: 'Your recorded expenses', marker: 'bg-white/60' },
    { label: 'Active investment', value: portfolio?.summary?.invested || 0, note: 'Principal in open holdings', marker: 'bg-emerald-500' },
    { label: 'Savings balance · running total', value: totals?.savingsBalance || 0, note: 'Carry-over included · adjusted for open loans', marker: 'bg-green-300' },
  ];

  return (
    <div className="app-shell relative min-h-screen overflow-hidden px-4 pb-12 sm:px-6 lg:px-8">
      <div className="ambient-orb ambient-orb-one" />
      <div className="ambient-orb ambient-orb-two" />
      <div className="relative mx-auto max-w-7xl">
        <header className="flex flex-col gap-5 py-6 sm:py-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="brand-mark flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-green-100">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true"><path d="M4 16.5 9 11l3.3 3.3L20 6.5M14.5 6.5H20v5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-green-200/75">Personal finance</p>
              <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">Wealth <span className="text-slate-500">/</span> Expenses</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <CurrencySwitcher />
            <UserMenu />
          </div>
        </header>

        {(schemaMissing || schemaError) && (
          <div role="alert" className="glass-panel mb-5 border-green-300/20 p-4 text-sm text-green-50">
            <p className="font-semibold">Finish connecting your Supabase database</p>
            <p className="mt-1 text-green-50/70">Run the latest full <code>supabase/schema.sql</code> file in your Supabase SQL Editor, then refresh. This creates the loan tables too; no extra server is needed.</p>
          </div>
        )}

        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex flex-col gap-2 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-slate-400">A little more clarity, every day.</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Your money this month<span className="text-green-300">.</span></h2>
          </div>
          <p className="text-xs text-slate-500">A live overview of your recorded finances</p>
        </motion.section>

        <section className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {stats.map((stat, i) => (
            <motion.article key={stat.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="glass-panel stat-card min-w-0 p-2.5 sm:p-5">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <span className="min-w-0 break-words text-xs font-medium text-slate-400">{stat.label}</span>
                <span className={`h-2 w-2 rounded-full ${stat.marker} shadow-[0_0_12px_rgba(134,239,172,0.5)]`} />
              </div>
              <p className="mt-3 whitespace-nowrap text-[clamp(0.7rem,3.8vw,1.125rem)] font-semibold tracking-tight text-white sm:text-2xl">{loading && !totals ? '—' : format(stat.value)}</p>
              <p className="mt-1 break-words text-[11px] leading-4 text-slate-500">{stat.note}</p>
            </motion.article>
          ))}
        </section>

        <main className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
          <div className="order-2 min-w-0 space-y-5 lg:order-1 lg:space-y-6">
            <section className="glass-panel p-4 sm:p-6">
              <SectionTitle eyebrow="This month only" title="Income, spending & what remains" detail="This month’s saved amount is different from your running savings balance above, which includes previous months and open loans." />
              <CashflowBreakdown summary={cashflowSummary} />
            </section>

            <section className="glass-panel p-4 sm:p-6">
              <SectionTitle eyebrow="Portfolio" title="Investments & performance" detail="See what you invested, its current value, and the difference." />
              <InvestmentDashboard data={portfolio} onRefresh={refresh} />
            </section>

            <section className="glass-panel p-4 sm:p-6">
              <SectionTitle eyebrow="Personal ledger" title="Money lent & borrowed" detail="Track who owes you, what you owe, and every repayment. Open loan amounts are already included in the savings balance above." />
              <LoansDashboard loans={loans} onRefresh={refresh} />
            </section>

            <section className="glass-panel p-4 sm:p-6">
              <InsightsPanel data={insights} loading={loading || userLoading} />
            </section>

            <section className="glass-panel p-4 sm:p-6">
              <SectionTitle eyebrow="Latest entries" title={`All activity${recent.length ? ` · ${recent.length}` : ''}`} detail="Every recorded transaction is listed here. Select an entry to see its full details and notes." />
              {recent.length === 0 ? <p className="rounded-2xl border border-white/[0.06] bg-black/20 px-4 py-6 text-center text-sm text-slate-400">Nothing here yet. Add your first entry above.</p> : (
                <ul className="max-h-[42rem] divide-y divide-white/[0.07] overflow-y-auto pr-1">
                  {recent.map((transaction) => (
                    <li key={transaction.id}>
                      <button type="button" onClick={() => setSelectedActivity(transaction)} className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-white/[0.035] focus-visible:bg-white/[0.035]">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${typeDot[transaction.type] || 'bg-white/50'}`} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-white">{transaction.category || transaction.type}</p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">{transaction.type}{transaction.bucket ? ` · ${transaction.bucket}` : ''} · {fullDateTime(transaction.date)}</p>
                            {transaction.notes && <p className="mt-1 truncate text-xs text-slate-400">{transaction.notes}</p>}
                          </div>
                        </div>
                        <span className="flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-slate-200">{format(transaction.amount)}<span aria-hidden="true" className="text-slate-500">›</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-5">
            <OmniInput onSaved={refresh} investments={portfolio?.investments || []} />
          </aside>
        </main>
        <footer className="pt-8 text-center text-[10px] tracking-wide text-slate-600">DESIGNED BY MUTTAHAR · POWERED BY SUPABASE</footer>
      </div>
      <ActivityDetail transaction={selectedActivity} format={format} onClose={() => setSelectedActivity(null)} />
    </div>
  );
}
