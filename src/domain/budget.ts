import type { Category, Transaction } from '../types';
import { monthOf } from './dates';

/** 分類是否不計入收支：自己勾選，或所屬的大類勾選 */
export function isUncountedCategory(catById: Map<string, Category>, id: string | null | undefined): boolean {
  const c = id ? catById.get(id) : undefined;
  if (!c) return false;
  if (c.uncounted) return true;
  return !!(c.parentId && catById.get(c.parentId)?.uncounted);
}

/**
 * 這筆紀錄是否算進收支：只有收入、支出，而且分類沒有勾「不計入收支」。
 * （轉帳手續費另外計算；個人借貸、負債還款都不算）
 */
export function countsAsIncomeExpense(t: Transaction, catById: Map<string, Category>): boolean {
  return (t.type === 'income' || t.type === 'expense') && !isUncountedCategory(catById, t.categoryId);
}

/** 某個月各分類的支出；小類的支出同時計入它的大類（不計入收支的分類不算） */
export function spentByCategory(transactions: Transaction[], categories: Category[], month: string): Map<string, number> {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense' || !t.categoryId || monthOf(t.date) !== month || !countsAsIncomeExpense(t, catById)) continue;
    out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
    const parent = catById.get(t.categoryId)?.parentId;
    if (parent) out.set(parent, (out.get(parent) ?? 0) + t.amount);
  }
  return out;
}

/**
 * 每月收入與支出合計：轉帳手續費算支出；轉帳本身、個人借貸、不計入收支的分類不算。
 * repay = 負債還款整筆金額（本金＋利息），總覽另外列出，不算支出
 */
export function monthTotals(transactions: Transaction[], month: string, categories: Category[] = []): { income: number; expense: number; repay: number } {
  const catById = new Map(categories.map((c) => [c.id, c]));
  let income = 0;
  let expense = 0;
  let repay = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    if (t.type === 'transfer') expense += t.fee ?? 0;
    else if (t.type === 'debtPayment') repay += t.amount;
    else if (!countsAsIncomeExpense(t, catById)) continue;
    else if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense, repay };
}

/** 某個月的轉帳手續費合計 */
export function transferFees(transactions: Transaction[], month: string): number {
  return transactions.reduce((s, t) => s + (t.type === 'transfer' && monthOf(t.date) === month ? (t.fee ?? 0) : 0), 0);
}
