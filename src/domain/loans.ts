import type { ISODate, LoanKind, Transaction } from '../types';
import type { DatedAmount } from './series';

export const LOAN_LABEL: Record<LoanKind, string> = {
  lend: '借出／代墊',
  collect: '收回',
  borrow: '跟人借錢',
  repay: '還錢給人',
};

/** 帳戶的現金變動方向：借出、還錢給人扣款；收回、跟人借錢入帳 */
export function loanCashSign(kind: LoanKind | null | undefined): 1 | -1 {
  return kind === 'collect' || kind === 'borrow' ? 1 : -1;
}

/** 對「對方欠我」的影響：借出 +、收回 −、跟人借錢 −（我欠對方）、還錢給人 + */
function claimDelta(t: Transaction): number {
  return t.type === 'loan' ? -loanCashSign(t.loanKind) * t.amount : 0;
}

export interface PersonBalance {
  person: string;
  /** 帳戶幣別 */
  currency: string;
  /** 正數 = 對方欠我；負數 = 我欠對方 */
  amount: number;
  count: number;
}

/** 每個對象（依幣別分開）目前的借貸餘額；同一個人互相借，會互相抵銷 */
export function personBalances(transactions: Transaction[], currencyOf: (accountId: string) => string, upTo?: ISODate): PersonBalance[] {
  const m = new Map<string, PersonBalance>();
  for (const t of transactions) {
    if (t.type !== 'loan' || (upTo && t.date > upTo)) continue;
    const person = (t.counterparty ?? '').trim() || '（未填對象）';
    const currency = currencyOf(t.accountId);
    const key = `${currency}|${person}`;
    const b = m.get(key) ?? { person, currency, amount: 0, count: 0 };
    b.amount += claimDelta(t);
    b.count++;
    m.set(key, b);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

/** 淨資產用：對方欠我的算資產、我欠對方的算負債（只傳入新台幣帳戶的紀錄） */
export function loanClaimEvents(transactions: Transaction[]): DatedAmount[] {
  return transactions.filter((t) => t.type === 'loan').map((t) => ({ date: t.date, amount: claimDelta(t) }));
}

/** 別人欠我、我欠別人的合計（新台幣） */
export function loanTotals(balances: PersonBalance[]): { owedToMe: number; iOwe: number } {
  let owedToMe = 0;
  let iOwe = 0;
  for (const b of balances) {
    if (b.currency !== 'TWD') continue;
    if (b.amount > 0) owedToMe += b.amount;
    else iOwe -= b.amount;
  }
  return { owedToMe, iOwe };
}
