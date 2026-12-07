import type { Category, Transaction } from '../types';
import { monthOf } from './dates';

/**
 * 這筆收入／支出是否不計入收支（代墊、代墊還款、借款入帳）。
 * 錢照樣進出帳戶，只是不算收入、支出、結餘和預算。
 */
export function isUncounted(t: Transaction, catById: Map<string, Category>): boolean {
  if (t.type !== 'income' && t.type !== 'expense') return false;
  return !!(t.categoryId && catById.get(t.categoryId)?.special);
}

/** 某個月各分類的支出；小類的支出同時計入它的大類（不計入收支的小類不算） */
export function spentByCategory(transactions: Transaction[], categories: Category[], month: string): Map<string, number> {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense' || !t.categoryId || monthOf(t.date) !== month || isUncounted(t, catById)) continue;
    out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
    const parent = catById.get(t.categoryId)?.parentId;
    if (parent) out.set(parent, (out.get(parent) ?? 0) + t.amount);
  }
  return out;
}

/** 每月收入與支出合計（轉帳、還款本身、不計入收支的小類不算，但轉帳手續費算支出） */
export function monthTotals(transactions: Transaction[], month: string, categories: Category[] = []): { income: number; expense: number } {
  const catById = new Map(categories.map((c) => [c.id, c]));
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month || isUncounted(t, catById)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
    else if (t.type === 'transfer') expense += t.fee ?? 0;
  }
  return { income, expense };
}

/** 某個月的轉帳手續費合計 */
export function transferFees(transactions: Transaction[], month: string): number {
  return transactions.reduce((s, t) => s + (t.type === 'transfer' && monthOf(t.date) === month ? (t.fee ?? 0) : 0), 0);
}

export interface OutstandingAdvances {
  /** 全部期間「代墊」減掉「代墊還款」；正數 = 還有錢沒收回 */
  total: number;
  /** 依標籤分開（一筆有多個標籤時，每個標籤都算），只列出不為 0 的；沒有標籤的歸在 '' */
  byTag: { tag: string; amount: number }[];
}

/** 代墊未收回：從以前累計到現在（上個月代墊、這個月才還的也要對得起來） */
export function outstandingAdvances(transactions: Transaction[], categories: Category[]): OutstandingAdvances {
  const catById = new Map(categories.map((c) => [c.id, c]));
  let total = 0;
  const byTag = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'income' && t.type !== 'expense') continue;
    const special = t.categoryId ? catById.get(t.categoryId)?.special : undefined;
    const amt = special === 'advance' ? t.amount : special === 'advanceBack' ? -t.amount : 0;
    if (amt === 0) continue;
    total += amt;
    const tags = t.tags.length > 0 ? t.tags : [''];
    for (const g of tags) byTag.set(g, (byTag.get(g) ?? 0) + amt);
  }
  return {
    total,
    byTag: [...byTag.entries()]
      .filter(([, v]) => Math.abs(v) > 1e-9)
      .map(([tag, amount]) => ({ tag, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}
