import type { Account, Allocation, DocData, ISODate, Transaction } from '../types';
import { balanceAt, type LedgerEvent } from './ledger';
import { round2 } from './series';

export interface AccountTotals {
  /** 使用中的帳戶，依幣別加總 */
  active: Map<string, number>;
  /** 已封存但還有餘額的帳戶，依幣別加總（不算進合計，只另外提醒） */
  archived: Map<string, number>;
  /**
   * 合計曲線要算進去的帳戶：使用中的，加上餘額已經是 0 的封存帳戶。
   * 後者不影響現在的合計，但要保留它的歷史，否則封存前轉出的錢會在曲線上變成突然多出來的一筆。
   */
  curveIds: Set<string>;
}

/** 「所有帳戶合計」：已封存的帳戶不算 */
export function accountTotals(accounts: Account[], ledger: LedgerEvent[], today: ISODate): AccountTotals {
  const active = new Map<string, number>();
  const archived = new Map<string, number>();
  const curveIds = new Set<string>();
  for (const a of accounts) {
    const bal = round2(balanceAt(ledger, a.id, today));
    if (a.archived && bal !== 0) {
      archived.set(a.currency, (archived.get(a.currency) ?? 0) + bal);
      continue;
    }
    curveIds.add(a.id);
    if (!a.archived) active.set(a.currency, (active.get(a.currency) ?? 0) + bal);
  }
  return { active, archived, curveIds };
}

/** 今天以後才會入帳或扣款的紀錄（待交割股款、未來日期的收支）：封存後餘額還會再變，要先等它完成 */
export function hasFutureEvents(ledger: LedgerEvent[], accountId: string, today: ISODate): boolean {
  return ledger.some((e) => e.accountId === accountId && e.date > today);
}

/**
 * 封存前把餘額清成 0 的紀錄：
 *  1. 各子帳戶的錢先劃撥回「未分配」（子帳戶是負數就從未分配補足）
 *  2. 一筆轉帳把整個帳戶的餘額轉到另一個帳戶；餘額是負數時方向相反，由另一個帳戶補足
 * 餘額本來就是 0 → 不需要任何紀錄。
 */
export function emptyAccountRecords(input: {
  account: Account;
  subIds: string[];
  ledger: LedgerEvent[];
  today: ISODate;
  other: { accountId: string; subId: string | null };
  /** 幣別不同時，另一個帳戶實際收到（或付出）的金額；同幣別為 null */
  otherAmount: number | null;
}): { allocations: DocData<Allocation>[]; transfer: DocData<Transaction> | null } {
  const { account, subIds, ledger, today, other, otherAmount } = input;
  const balance = round2(balanceAt(ledger, account.id, today));
  if (balance === 0) return { allocations: [], transfer: null };

  const note = `封存「${account.name}」`;
  const allocations: DocData<Allocation>[] = [];
  for (const sub of subIds) {
    const b = round2(balanceAt(ledger, account.id, today, sub));
    if (b === 0) continue;
    allocations.push({ accountId: account.id, fromSubId: b > 0 ? sub : null, toSubId: b > 0 ? null : sub, amount: Math.abs(b), date: today, note });
  }

  const mine = { accountId: account.id, subId: null };
  const [from, to] = balance > 0 ? [mine, other] : [other, mine];
  const abs = Math.abs(balance);
  const transfer: DocData<Transaction> = {
    type: 'transfer',
    accountId: from.accountId,
    subAccountId: from.subId,
    toAccountId: to.accountId,
    toSubAccountId: to.subId,
    debtId: null,
    amount: balance > 0 ? abs : (otherAmount ?? abs),
    toAmount: otherAmount === null ? null : balance > 0 ? otherAmount : abs,
    fee: null,
    categoryId: null,
    loanKind: null,
    counterparty: null,
    tags: [],
    date: today,
    note,
  };
  return { allocations, transfer };
}
