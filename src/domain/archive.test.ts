import { describe, expect, it } from 'vitest';
import type { Account, Allocation, DocData, Transaction } from '../types';
import { accountTotals, emptyAccountRecords, hasFutureEvents } from './archive';
import { balanceAt, buildLedger, minSubBalances, type LedgerInput } from './ledger';
import { cumulativeSeries } from './series';
import { trade, tx } from './testUtils';

const T = '2026-12-25';
const meta = { version: 1, updatedAt: 0, deleted: false };
const acc = (id: string, initialBalance: number, p: Partial<Account> = {}): Account => ({
  id, ...meta, name: id, type: 'bank', currency: 'TWD', initialBalance, initialDate: '2026-01-01', isBroker: false,
  feeDiscount: 1, minFee: 20, minFeeOddLot: 1, settleSubAccountId: null, archived: false, order: 0, ...p,
});
const alloc = (toSubId: string, amount: number): Allocation => ({ id: `al-${toSubId}`, ...meta, accountId: 'old', fromSubId: null, toSubId, amount, date: '2026-02-01', note: '' });
const input = (p: Partial<LedgerInput>): LedgerInput => ({ accounts: [], transactions: [], allocations: [], trades: [], ...p });

/** 把封存產生的紀錄加進原本的資料，重新算一次帳本 */
function apply(before: LedgerInput, r: { allocations: DocData<Allocation>[]; transfer: DocData<Transaction> | null }) {
  return buildLedger({
    ...before,
    allocations: [...before.allocations, ...r.allocations.map((a, i) => ({ ...a, id: `n${i}`, ...meta }))],
    transactions: [...before.transactions, ...(r.transfer ? [{ ...r.transfer, id: 'nt', ...meta }] : [])],
  });
}

describe('所有帳戶合計', () => {
  it('不算已封存帳戶，還有餘額的依幣別另外列出', () => {
    const accounts = [acc('a', 1000), acc('b', 300, { archived: true }), acc('u', 50, { currency: 'USD', archived: true }), acc('z', 0, { archived: true })];
    const r = accountTotals(accounts, buildLedger(input({ accounts })), T);
    expect([...r.active]).toEqual([['TWD', 1000]]);
    expect([...r.archived]).toEqual([['TWD', 300], ['USD', 50]]);
    expect([...r.curveIds]).toEqual(['a', 'z']);
  });

  it('轉出後封存：合計不變，曲線保留封存前的歷史、終點等於合計', () => {
    const before = input({ accounts: [acc('old', 500), acc('new', 1000)] });
    const ledger = buildLedger(before);
    const after = apply(before, emptyAccountRecords({ account: before.accounts[0], subIds: [], ledger, today: T, other: { accountId: 'new', subId: null }, otherAmount: null }));
    const r = accountTotals([acc('old', 500, { archived: true }), acc('new', 1000)], after, T);
    expect(r.active.get('TWD')).toBe(1500);
    expect(r.archived.size).toBe(0);
    const points = cumulativeSeries(after.filter((e) => r.curveIds.has(e.accountId)), T, '1M').slice(1);
    expect(new Set(points.map((p) => p.value))).toEqual(new Set([1500]));
  });
});

describe('封存前轉出餘額', () => {
  it('子帳戶的錢先劃回未分配，再整筆轉出，每一部分都歸零', () => {
    const before = input({ accounts: [acc('old', 1000), acc('new', 0)], allocations: [alloc('s1', 300), alloc('s2', 200)] });
    const r = emptyAccountRecords({ account: before.accounts[0], subIds: ['s1', 's2', 's3'], ledger: buildLedger(before), today: T, other: { accountId: 'new', subId: 'n1' }, otherAmount: null });
    expect(r.allocations).toHaveLength(2);
    expect(r.transfer).toMatchObject({ accountId: 'old', toAccountId: 'new', toSubAccountId: 'n1', amount: 1000, toAmount: null });
    const after = apply(before, r);
    for (const s of [undefined, null, 's1', 's2']) expect(balanceAt(after, 'old', T, s)).toBe(0);
    expect(balanceAt(after, 'new', T, 'n1')).toBe(1000);
    expect([...minSubBalances(after).values()].every((v) => v >= 0)).toBe(true);
  });

  it('餘額是負數：由另一個帳戶補足', () => {
    const before = input({ accounts: [acc('old', -200), acc('new', 1000)] });
    const after = apply(before, emptyAccountRecords({ account: before.accounts[0], subIds: [], ledger: buildLedger(before), today: T, other: { accountId: 'new', subId: null }, otherAmount: null }));
    expect(balanceAt(after, 'old', T)).toBe(0);
    expect(balanceAt(after, 'new', T)).toBe(800);
  });

  it('幣別不同：各自用自己的金額，正負餘額都歸零', () => {
    for (const [start, end] of [[100, 3200], [-100, -3200]]) {
      const before = input({ accounts: [acc('old', start, { currency: 'USD' }), acc('new', 0)] });
      const after = apply(before, emptyAccountRecords({ account: before.accounts[0], subIds: [], ledger: buildLedger(before), today: T, other: { accountId: 'new', subId: null }, otherAmount: 3200 }));
      expect(balanceAt(after, 'old', T)).toBe(0);
      expect(balanceAt(after, 'new', T)).toBe(end);
    }
  });

  it('餘額是 0（含小數誤差）→ 不產生紀錄', () => {
    const before = input({ accounts: [acc('old', 0.3)], transactions: [tx({ type: 'expense', amount: 0.1, date: T, accountId: 'old' }), tx({ type: 'expense', amount: 0.2, date: T, accountId: 'old' })] });
    const r = emptyAccountRecords({ account: before.accounts[0], subIds: [], ledger: buildLedger(before), today: T, other: { accountId: 'new', subId: null }, otherAmount: null });
    expect(r).toEqual({ allocations: [], transfer: null });
  });

  it('有待交割股款時判斷得出來', () => {
    const trades = [trade({ kind: 'buy', symbol: '2330', shares: 1, price: 100, tradeDate: '2026-12-24', accountId: 'old' })];
    const ledger = buildLedger(input({ accounts: [acc('old', 1000)], trades }));
    expect(hasFutureEvents(ledger, 'old', T)).toBe(true);
    expect(hasFutureEvents(ledger, 'old', '2026-12-28')).toBe(false);
    expect(hasFutureEvents(ledger, 'new', T)).toBe(false);
  });
});
