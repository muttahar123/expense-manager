import { useUser } from '../context/UserContext.jsx';

const allocations = [
  { key: 'Needs', color: 'bg-emerald-200' },
  { key: 'Wants', color: 'bg-green-400' },
  { key: 'Investments', color: 'bg-green-600' },
];

// Clear, direct comparison: each row shows the amount and share of income.
export default function CashflowBreakdown({ summary }) {
  const { format } = useUser();
  const totals = summary?.totals;
  const buckets = summary?.buckets || {};
  const expenseCategories = summary?.expenseCategories || [];
  const income = Number(totals?.income) || 0;
  const investmentReturns = Number(totals?.investmentReturns) || 0;
  const savingsBalance = Number(totals?.savingsBalance) || 0;
  const isLowSavings = savingsBalance < 5000;

  if (!summary) {
    return (
      <div className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-black/20 px-5 text-center">
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-xl text-brand-400">↗</span>
        <p className="text-sm font-semibold text-white">Your money snapshot will appear here</p>
        <p className="mt-1 max-w-xs text-xs leading-5 text-slate-400">Add income, then track expenses and investments to see what remains this month.</p>
      </div>
    );
  }

  const spent = (Number(totals.expense) || 0) + (Number(totals.investment) || 0);
  const savingsShare = income > 0 ? savingsBalance / income * 100 : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-gradient-to-br from-green-400/[0.12] via-white/[0.035] to-transparent p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-slate-400">Regular income · this month</p>
          <p className="mt-1 break-words text-3xl font-semibold tracking-tight text-white sm:text-4xl">{format(income)}</p>
        </div>
        <div className="sm:min-w-64">
          <div className="rounded-xl border border-white/[0.08] bg-black/20 p-3">
            <p className="text-[11px] text-slate-400">Spent + invested</p>
            <p className="mt-1 text-sm font-semibold text-white">{format(spent)}</p>
          </div>
        </div>
      </div>

      {investmentReturns > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-green-300/15 bg-green-300/[0.04] px-4 py-3 text-sm">
          <span className="min-w-0 break-words text-slate-300">Investment payouts added to savings</span>
          <span className="shrink-0 font-semibold tabular-nums text-green-100">{format(investmentReturns)}</span>
        </div>
      )}

      <div className="space-y-4" aria-label="Income allocation">
        {allocations.map(({ key, label = key, color }) => {
          const amount = Number(buckets[key]) || 0;
          const share = income > 0 ? amount / income * 100 : 0;
          const width = Math.min(share, 100);
          return (
            <div key={key}>
              <div className="mb-1.5 flex flex-col gap-0.5 text-sm min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between min-[420px]:gap-3">
                <span className="min-w-0 break-words font-medium text-slate-200">{label}</span>
                <span className="max-w-full text-left tabular-nums text-slate-300 min-[420px]:shrink-0 min-[420px]:text-right">
                  {format(amount)}<span className="ml-2 text-xs text-slate-500">{Math.round(share)}%</span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={`h-full rounded-full ${color} shadow-[0_0_14px_rgba(74,222,128,0.25)] transition-[width] duration-700`} style={{ width: `${width}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className={`rounded-2xl border p-4 sm:p-5 ${isLowSavings ? 'border-red-400/20 bg-red-400/[0.055]' : 'border-green-300/15 bg-green-300/[0.055]'}`}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${isLowSavings ? 'text-red-200/75' : 'text-green-100/65'}`}>Savings balance · running total</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${isLowSavings ? 'text-red-300' : 'text-green-50'}`}>{format(savingsBalance)}</p>
          </div>
          <span className={`text-xs tabular-nums ${isLowSavings ? 'text-red-200/75' : 'text-green-100/70'}`}>{Math.round(savingsShare)}% of this month’s income</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-black/30" role="progressbar" aria-label="Running savings balance as a share of this month's income" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.max(0, Math.min(Math.round(savingsShare), 100))}>
          <div className={`h-full rounded-full transition-[width] duration-700 ${isLowSavings ? 'bg-gradient-to-r from-red-600 to-red-300 shadow-[0_0_16px_rgba(248,113,113,0.3)]' : 'bg-gradient-to-r from-green-500 to-emerald-200 shadow-[0_0_16px_rgba(74,222,128,0.3)]'}`} style={{ width: `${Math.max(0, Math.min(savingsShare, 100))}%` }} />
        </div>
      </div>

      {expenseCategories.length > 0 && (
        <div className="border-t border-white/[0.06] pt-4">
          <h3 className="mb-2 text-sm font-semibold text-white">What you spent on</h3>
          <ul className="divide-y divide-white/[0.05]">
            {expenseCategories.map(({ category, amount }) => (
              <li key={category} className="flex flex-col gap-0.5 py-2 text-sm min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between min-[420px]:gap-3">
                <span className="min-w-0 break-words text-slate-300">{category}</span>
                <span className="text-left font-medium tabular-nums text-slate-100 min-[420px]:shrink-0 min-[420px]:text-right">{format(amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="border-t border-white/[0.06] pt-3 text-xs leading-5 text-slate-500">
        The savings bar matches the running savings balance shown above. Monthly category bars show this month’s income allocation; the running balance also includes previous months, investment payouts, and open loans.
      </p>
    </div>
  );
}
