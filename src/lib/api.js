import { supabase } from './supabase.js';

// The app talks to Supabase directly. Supabase Auth supplies the user's JWT and
// Postgres RLS policies in supabase/schema.sql scope every query to that user.
const CATEGORY_TO_BUCKET = {
  Rent: 'Needs', Mortgage: 'Needs', Utilities: 'Needs', Groceries: 'Needs',
  Transport: 'Needs', Insurance: 'Needs', Healthcare: 'Needs', Education: 'Needs', Debt: 'Needs',
  Dining: 'Wants', Entertainment: 'Wants', Shopping: 'Wants', Travel: 'Wants',
  Subscriptions: 'Wants', Hobbies: 'Wants', Gifts: 'Wants',
};
const DEFAULT_BUDGET_RULE = { needs: 50, wants: 30, savings: 20 };
const round = (n) => Number((Number(n) || 0).toFixed(2));
const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

async function getAllLedgerTransactions() {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const page = unwrap(await supabase
      .from('transactions')
      .select('type, amount, category, investment_id')
      .order('date', { ascending: true })
      .range(offset, offset + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

function transactionAffectsSavings(row) {
  const amount = Number(row.amount) || 0;
  const isInvestmentPayout = row.type === 'Income' && (row.investment_id || /^Investment (return|sale)$/i.test(row.category || ''));
  if (isInvestmentPayout || row.type === 'Income') return amount;
  if (row.type === 'Expense' || row.type === 'Investment') return -amount;
  return 0;
}

async function getCurrentAvailableBalance() {
  const [transactions, loans] = await Promise.all([
    getAllLedgerTransactions(),
    supabase.from('loans').select('direction, outstanding_amount').then(unwrap),
  ]);
  const ledgerBalance = transactions.reduce((balance, row) => balance + transactionAffectsSavings(row), 0);
  const loanBalance = loans.reduce((balance, loan) => {
    const amount = Number(loan.outstanding_amount) || 0;
    return balance + (loan.direction === 'Borrowed' ? amount : -amount);
  }, 0);
  return round(ledgerBalance + loanBalance);
}

function insufficientFundsError(requested, available) {
  const error = new Error('This investment is more than your available savings.');
  error.code = 'INSUFFICIENT_FUNDS';
  error.requested = requested;
  error.available = available;
  return error;
}

function mapInvestment(row) {
  const investedAmount = Number(row.invested_amount) || 0;
  const currentValue = Number(row.current_value) || 0;
  const realizedValue = Number(row.realized_value) || 0;
  const pnl = round(currentValue + realizedValue - investedAmount);
  return {
    id: row.id, assetName: row.asset_name, assetType: row.asset_type,
    investedAmount, currentValue, realizedValue, status: row.status,
    quantity: row.quantity == null ? undefined : Number(row.quantity),
    notes: row.notes || undefined, openedAt: row.opened_at, closedAt: row.closed_at,
    createdAt: row.created_at, updatedAt: row.updated_at, pnl,
    roi: investedAmount ? round((pnl / investedAmount) * 100) : 0,
    trend: pnl > 0 ? 'up' : pnl < 0 ? 'down' : 'flat',
  };
}

function mapTransaction(row) {
  const investment = row.investment || row.investments;
  return {
    id: row.id, type: row.type, amount: Number(row.amount) || 0,
    category: row.category, bucket: row.bucket, date: row.date,
    notes: row.notes || undefined,
    investmentId: row.investment_id || investment?.id || null,
    investment: investment ? {
      id: investment.id,
      assetName: investment.asset_name,
      assetType: investment.asset_type,
      investedAmount: Number(investment.invested_amount) || 0,
      currentValue: Number(investment.current_value) || 0,
      realizedValue: Number(investment.realized_value) || 0,
      status: investment.status,
      openedAt: investment.opened_at,
      closedAt: investment.closed_at,
      notes: investment.notes || undefined,
    } : null,
    createdAt: row.created_at,
  };
}

function mapProfile(row) {
  return {
    id: row.id, name: row.name, email: row.email, baseCurrency: row.base_currency,
    monthlySalary: Number(row.monthly_salary) || 0, salaryDay: row.salary_day,
    budgetRule: row.budget_rule, financialGoals: row.financial_goals || [],
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function getProfileRow() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('Please sign in to access your profile.');
  let result = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (result.error) throw result.error;
  if (result.data) return result.data;
  result = await supabase.from('profiles').insert({
    id: user.id,
    email: user.email,
    name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'User',
  }).select('*').single();
  return unwrap(result);
}

export async function getMe() { return mapProfile(await getProfileRow()); }

export async function updateMe(input) {
  const current = await getProfileRow();
  const updates = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.baseCurrency !== undefined) updates.base_currency = input.baseCurrency;
  if (input.monthlySalary !== undefined) updates.monthly_salary = input.monthlySalary;
  if (input.salaryDay !== undefined) updates.salary_day = input.salaryDay;
  if (input.budgetRule !== undefined) updates.budget_rule = input.budgetRule;
  if (input.financialGoals !== undefined) updates.financial_goals = input.financialGoals;
  if (!Object.keys(updates).length) return mapProfile(current);
  return mapProfile(unwrap(await supabase.from('profiles').update(updates).eq('id', current.id).select('*').single()));
}

export async function createTransaction(input) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('Please sign in to add a transaction.');
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount greater than zero.');
  if (input.type === 'Investment') {
    const available = await getCurrentAvailableBalance();
    if (amount > available + 0.009) throw insufficientFundsError(amount, available);
  }

  let investmentId = input.investment || null;
  let createdInvestmentId = null;
  if (input.type === 'Investment' && !investmentId && input.assetType) {
    const row = unwrap(await supabase.from('investments').insert({
      user_id: user.id, asset_name: input.category || input.assetName || 'Untitled',
      asset_type: input.assetType, invested_amount: amount, current_value: amount,
    }).select('*').single());
    investmentId = row.id;
    createdInvestmentId = row.id;
  }
  const bucket = input.bucket || (input.type === 'Income' ? 'Income' : input.type === 'Investment' ? 'Investments' : CATEGORY_TO_BUCKET[input.category] || 'Wants');
  try {
    const row = unwrap(await supabase.from('transactions').insert({
      user_id: user.id, type: input.type, amount, category: input.category,
      bucket, date: input.date ? new Date(input.date).toISOString() : new Date().toISOString(),
      notes: input.notes || null, investment_id: investmentId,
    }).select('*').single());
    return mapTransaction(row);
  } catch (error) {
    if (createdInvestmentId) {
      await supabase.from('investments').delete().eq('id', createdInvestmentId).eq('user_id', user.id);
    }
    throw error;
  }
}

export async function createInvestmentReturn(input) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Please sign in to add a return.');
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a payout greater than zero.');
  if (!input.investmentId) throw new Error('Choose an active investment first.');

  const investment = unwrap(await supabase.from('investments').select('*').eq('id', input.investmentId).eq('user_id', user.id).maybeSingle());
  if (!investment) throw new Error('That investment could not be found. Refresh the page and choose an active holding.');
  if (investment.status !== 'Active') throw new Error('This investment is already closed. Refresh and choose an active holding.');

  const previousValues = {
    current_value: investment.current_value,
    realized_value: investment.realized_value,
    status: investment.status,
    closed_at: investment.closed_at,
  };
  const isSale = input.sale === true;
  const updates = {
    realized_value: (Number(investment.realized_value) || 0) + amount,
    ...(isSale ? { current_value: 0, status: 'Closed', closed_at: new Date().toISOString() } : {}),
  };

  let updateResult = await supabase.from('investments').update(updates).eq('id', investment.id).eq('user_id', user.id).select('id').single();
  let realizedValueSupported = true;
  if (updateResult.error && /realized_value.*(schema cache|column)|((schema cache|column).*realized_value)/i.test(updateResult.error.message || '')) {
    realizedValueSupported = false;
    const { realized_value: _ignored, ...compatibleUpdates } = updates;
    updateResult = await supabase.from('investments').update(compatibleUpdates).eq('id', investment.id).eq('user_id', user.id).select('id').single();
  }
  unwrap(updateResult);

  try {
    const row = unwrap(await supabase.from('transactions').insert({
      user_id: user.id, type: 'Income', amount,
      category: isSale ? 'Investment sale' : 'Investment return',
      bucket: 'Savings', date: input.date ? new Date(input.date).toISOString() : new Date().toISOString(),
      notes: input.notes || null, investment_id: investment.id,
    }).select('*').single());
    return mapTransaction(row);
  } catch (error) {
    const rollback = { ...previousValues };
    if (!realizedValueSupported) delete rollback.realized_value;
    const rollbackResult = await supabase.from('investments').update(rollback).eq('id', investment.id).eq('user_id', user.id);
    if (rollbackResult.error) error.message = `${error.message} The holding update could not be rolled back; refresh and check this investment before retrying.`;
    throw error;
  }
}

export async function listTransactions(params = {}) {
  const select = '*, investment:investments(id, asset_name, asset_type, invested_amount, current_value, realized_value, status, opened_at, closed_at, notes)';
  const makeQuery = () => {
    let query = supabase.from('transactions').select(select).order('date', { ascending: false }).order('created_at', { ascending: false });
    if (params.type) query = query.eq('type', params.type);
    if (params.from) query = query.gte('date', new Date(params.from).toISOString());
    if (params.to) query = query.lte('date', new Date(params.to).toISOString());
    return query;
  };

  if (params.all) {
    const pageSize = 500;
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
      const page = unwrap(await makeQuery().range(offset, offset + pageSize - 1));
      rows.push(...page);
      if (page.length < pageSize) return rows.map(mapTransaction);
    }
  }

  const limit = Math.min(Number(params.limit) || 100, 500);
  return unwrap(await makeQuery().limit(limit)).map(mapTransaction);
}

export async function deleteTransaction(id) {
  const rows = unwrap(await supabase.from('transactions').delete().eq('id', id).select('id'));
  if (!rows.length) throw new Error('Transaction not found.');
  return { ok: true };
}

export async function createInvestment(input) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Please sign in to add an investment.');
  const row = unwrap(await supabase.from('investments').insert({
    user_id: user.id, asset_name: input.assetName, asset_type: input.assetType,
    invested_amount: input.investedAmount, current_value: input.currentValue ?? input.investedAmount,
    quantity: input.quantity ?? null, notes: input.notes ?? null,
  }).select('*').single());
  return mapInvestment(row);
}

function portfolioSummary(investments) {
  const invested = investments.reduce((sum, item) => sum + item.investedAmount, 0);
  const current = investments.reduce((sum, item) => sum + item.currentValue + item.realizedValue, 0);
  const classes = Object.values(investments.reduce((groups, item) => {
    const type = item.assetType || 'Other';
    groups[type] ||= { assetType: type, invested: 0, current: 0 };
    groups[type].invested += item.investedAmount;
    groups[type].current += item.currentValue + item.realizedValue;
    return groups;
  }, {})).map((item) => {
    const pnl = item.current - item.invested;
    return { ...item, invested: round(item.invested), current: round(item.current), pnl: round(pnl), roi: item.invested ? round(pnl / item.invested * 100) : 0 };
  });
  const pnl = current - invested;
  return { invested: round(invested), current: round(current), pnl: round(pnl), roi: invested ? round(pnl / invested * 100) : 0, classes };
}

export async function listInvestments() {
  const [rows, transactions] = await Promise.all([
    supabase.from('investments').select('*').order('created_at', { ascending: false }).then(unwrap),
    getAllLedgerTransactions(),
  ]);
  const payoutsByInvestment = transactions.reduce((payouts, transaction) => {
    if (transaction.type === 'Income' && transaction.investment_id && /^Investment (return|sale)$/i.test(transaction.category || '')) {
      payouts[transaction.investment_id] = (payouts[transaction.investment_id] || 0) + (Number(transaction.amount) || 0);
    }
    return payouts;
  }, {});
  const allInvestments = rows.map((row) => mapInvestment({
    ...row,
    // Rebuild payout totals from the ledger too. This preserves accurate past
    // performance if an older database did not have realized_value yet.
    realized_value: Math.max(Number(row.realized_value) || 0, payoutsByInvestment[row.id] || 0),
  }));
  const investments = allInvestments.filter((item) => item.status === 'Active');
  const history = allInvestments.filter((item) => item.status === 'Closed');
  return {
    investments,
    history,
    summary: portfolioSummary(investments),
    historySummary: portfolioSummary(history),
  };
}

export async function updateInvestment(id, input) {
  const updates = {};
  if (input.assetName !== undefined) updates.asset_name = input.assetName;
  if (input.assetType !== undefined) updates.asset_type = input.assetType;
  if (input.investedAmount !== undefined) updates.invested_amount = input.investedAmount;
  if (input.currentValue !== undefined) updates.current_value = input.currentValue;
  if (input.status !== undefined) updates.status = input.status;
  if (input.quantity !== undefined) updates.quantity = input.quantity;
  if (input.notes !== undefined) updates.notes = input.notes;
  if (input.closedAt !== undefined) updates.closed_at = input.closedAt;
  if (input.status === 'Closed') updates.closed_at = new Date().toISOString();
  if (!Object.keys(updates).length) throw new Error('No valid fields to update.');
  return mapInvestment(unwrap(await supabase.from('investments').update(updates).eq('id', id).select('*').single()));
}

function mapLoan(row, payments = []) {
  const principalAmount = Number(row.principal_amount) || 0;
  const outstandingAmount = Number(row.outstanding_amount) || 0;
  return {
    id: row.id,
    direction: row.direction,
    personName: row.person_name,
    principalAmount,
    outstandingAmount,
    repaidAmount: round(principalAmount - outstandingAmount),
    dueDate: row.due_date || null,
    notes: row.notes || '',
    status: outstandingAmount <= 0 ? 'Settled' : 'Open',
    createdAt: row.created_at,
    payments: payments.map((payment) => ({
      id: payment.id,
      amount: Number(payment.amount) || 0,
      date: payment.payment_date,
      notes: payment.notes || '',
    })),
  };
}

export async function listLoans() {
  const rows = unwrap(await supabase.from('loans').select('*').order('created_at', { ascending: false }));
  if (!rows.length) return [];
  const payments = unwrap(await supabase.from('loan_payments').select('*').in('loan_id', rows.map((loan) => loan.id)).order('payment_date', { ascending: false }));
  const paymentsByLoan = payments.reduce((grouped, payment) => {
    (grouped[payment.loan_id] ||= []).push(payment);
    return grouped;
  }, {});
  return rows.map((loan) => mapLoan(loan, paymentsByLoan[loan.id] || []));
}

export async function createLoan(input) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Please sign in to add a loan.');
  const amount = Number(input.amount);
  const row = unwrap(await supabase.from('loans').insert({
    user_id: user.id,
    direction: input.direction,
    person_name: input.personName.trim(),
    principal_amount: amount,
    outstanding_amount: amount,
    due_date: input.dueDate || null,
    notes: input.notes?.trim() || null,
  }).select('*').single());
  return mapLoan(row);
}

export async function recordLoanPayment(loan, input) {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a repayment greater than zero.');
  if (amount > loan.outstandingAmount) throw new Error('Repayment cannot exceed the remaining balance.');
  unwrap(await supabase.rpc('record_loan_payment', {
    p_loan_id: loan.id,
    p_amount: amount,
    p_payment_date: input.date || new Date().toISOString().slice(0, 10),
    p_notes: input.notes?.trim() || null,
  }));
}

const pct = (part, whole) => whole > 0 ? round(part / whole * 100) : 0;
function makeInsights(transactions, investments, budgetRule = DEFAULT_BUDGET_RULE, savingsBalance = 0) {
  const totals = { income: 0, expense: 0, investment: 0, investmentReturns: 0, savingsBalance: round(savingsBalance) };
  const buckets = { Needs: 0, Wants: 0, Investments: 0, Savings: 0 };
  const expenseCategories = {};
  const activeInvestmentIds = new Set(investments.map((item) => item.id));
  transactions.forEach((t) => {
    const isInvestmentReturn = t.type === 'Income' && (t.investmentId || /^Investment (return|sale)$/i.test(t.category || ''));
    const isClosedInvestmentContribution = t.type === 'Investment' && t.investmentId && !activeInvestmentIds.has(t.investmentId);
    if (isInvestmentReturn) totals.investmentReturns += t.amount;
    else if (t.type === 'Income') totals.income += t.amount;
    else if (t.type === 'Expense') {
      totals.expense += t.amount;
      expenseCategories[t.category || 'Other'] = (expenseCategories[t.category || 'Other'] || 0) + t.amount;
    }
    else if (t.type === 'Investment' && !isClosedInvestmentContribution) totals.investment += t.amount;
    if (t.bucket && t.bucket !== 'Income' && !isInvestmentReturn && !isClosedInvestmentContribution) buckets[t.bucket] = (buckets[t.bucket] || 0) + t.amount;
  });
  // Keep the allocation chart tied to regular income. Investment sale proceeds
  // are shown in their own row and included in the running savings balance.
  buckets.Savings = round(buckets.Savings + Math.max(totals.income - totals.expense - totals.investment, 0));
  Object.keys(totals).forEach((key) => { totals[key] = round(totals[key]); });
  totals.net = round(totals.income - totals.expense - totals.investment);
  totals.available = totals.net;
  Object.keys(buckets).forEach((key) => { buckets[key] = round(buckets[key]); });
  const cashInsights = [];
  if (totals.income <= 0) cashInsights.push({ level: 'info', category: 'Cashflow', message: 'No income logged yet this period. Add your salary to unlock the 50/30/20 analysis.' });
  else {
    const wantsShare = pct(buckets.Wants, totals.income);
    const topWant = Object.entries(expenseCategories)
      .filter(([category]) => CATEGORY_TO_BUCKET[category] === 'Wants')
      .sort((a, b) => b[1] - a[1])[0];
    if (wantsShare > (Number(budgetRule.wants) || 30)) {
      cashInsights.push({
        level: 'warning', category: 'Flexible spending',
        message: `You spent ${wantsShare}% of this month's income on wants, above your ${budgetRule.wants || 30}% guide.${topWant ? ` ${topWant[0]} was the biggest at ${round(topWant[1])}. Consider setting a limit for the rest of the month.` : ' Try setting a limit for the rest of the month.'}`,
      });
    } else if (totals.expense > totals.income * 0.5) {
      cashInsights.push({ level: 'warning', category: 'Spending check', message: `Everyday expenses are ${pct(totals.expense, totals.income)}% of this month's income. Review the category breakdown and pause any non-essential purchases if you can.` });
    } else if (totals.available > 0) {
      cashInsights.push({ level: 'success', category: 'Good progress', message: `You have ${totals.available} left after logged expenses and investments this month. Consider keeping some aside for savings.` });
    } else if (totals.available < 0) {
      cashInsights.push({ level: 'warning', category: 'Cash check', message: `Your recorded spending and investments are ${Math.abs(totals.available)} more than this month's income. Review recent entries and try to pause flexible spending.` });
    }
    const savingShare = pct(buckets.Savings, totals.income);
    const savingTarget = Number(budgetRule.savings) || 20;
    cashInsights.push(savingShare >= savingTarget
      ? { level: 'success', category: 'Saving', message: `Nice work — ${savingShare}% of your regular income is available for savings after expenses and investments.` }
      : { level: 'info', category: 'Saving idea', message: `You have ${savingShare}% of regular income left for savings after expenses and investments. If spending is still ahead this month, consider pausing non-essential purchases.` });
  }
  const portfolio = portfolioSummary(investments);
  const investmentInsights = investments.length
    ? portfolio.classes.map((item) => ({ level: item.pnl >= 0 ? 'success' : 'warning', category: item.assetType, message: `${item.assetType} is ${item.pnl >= 0 ? 'up' : 'down'} ${Math.abs(item.roi)}% (${item.pnl >= 0 ? '+' : ''}${item.pnl} on ${item.invested} invested).`, roi: item.roi, pnl: item.pnl }))
    : [{ level: 'info', category: 'Portfolio', message: 'No investments tracked yet. Log your first holding to see PnL and ROI.' }];
  investmentInsights.unshift({ level: portfolio.pnl >= 0 ? 'success' : 'warning', category: 'Wealth', message: portfolio.roi > 10 ? `Overall wealth is strong: portfolio up ${portfolio.roi}% (+${portfolio.pnl}).` : portfolio.roi >= 0 ? `Overall wealth is stable: portfolio up ${portfolio.roi}% (+${portfolio.pnl}).` : portfolio.roi > -10 ? `Overall wealth is slightly down ${Math.abs(portfolio.roi)}% (${portfolio.pnl}), within normal volatility.` : `Caution: portfolio is down ${Math.abs(portfolio.roi)}% (${portfolio.pnl}). Review your laggards.` });
  const categoryDetails = Object.entries(expenseCategories)
    .map(([category, amount]) => ({ category, amount: round(amount) }))
    .sort((a, b) => b.amount - a.amount);
  if (totals.investmentReturns > 0) {
    cashInsights.push({ level: 'success', category: 'Investment returns', message: `${round(totals.investmentReturns)} from investment payouts went directly to savings and is kept separate from regular income.` });
  }
  return { generatedAt: new Date().toISOString(), cashflow: { summary: { totals, buckets, expenseCategories: categoryDetails }, insights: cashInsights }, investment: { summary: portfolio, insights: investmentInsights }, insights: [...cashInsights, ...investmentInsights] };
}

export async function getInsights(params = {}) {
  let query = supabase.from('transactions').select('*');
  if (params.from) query = query.gte('date', new Date(params.from).toISOString());
  if (params.to) query = query.lte('date', new Date(params.to).toISOString());
  const [transactions, investmentRows, profile, loans] = await Promise.all([
    query.then(unwrap),
    supabase.from('investments').select('*').then(unwrap),
    getProfileRow(),
    supabase.from('loans').select('direction, outstanding_amount').then(unwrap),
  ]);
  // Use the same paged ledger balance as the pre-investment affordability
  // check, so the amount shown on the dashboard matches the amount enforced.
  const allRows = await getAllLedgerTransactions();
  let savingsBalance = allRows.reduce((balance, row) => balance + transactionAffectsSavings(row), 0);
  const loanAdjustment = loans.reduce((balance, loan) => {
    const outstanding = Number(loan.outstanding_amount) || 0;
    return balance + (loan.direction === 'Borrowed' ? outstanding : -outstanding);
  }, 0);
  savingsBalance += loanAdjustment;
  return makeInsights(transactions.map((t) => ({ type: t.type, amount: Number(t.amount) || 0, bucket: t.bucket, category: t.category, investmentId: t.investment_id })), investmentRows.filter((row) => row.status === 'Active').map(mapInvestment), profile.budget_rule || DEFAULT_BUDGET_RULE, savingsBalance);
}
