import type { Category, Transaction } from '../types';
import { monthOf } from './dates';

/** 某個月各分類的支出；小類的支出同時計入它的大類 */
export function spentByCategory(transactions: Transaction[], categories: Category[], month: string): Map<string, number> {
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
  const out = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense' || !t.categoryId || monthOf(t.date) !== month) continue;
    out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
    const parent = parentOf.get(t.categoryId);
    if (parent) out.set(parent, (out.get(parent) ?? 0) + t.amount);
  }
  return out;
}

/** 負債還款裡的利息（算支出）與本金（不算支出） */
export function debtPaymentParts(t: Transaction): { interest: number; principal: number } {
  if (t.type !== 'debtPayment') return { interest: 0, principal: 0 };
  const interest = Math.min(t.amount, Math.max(0, t.interest ?? 0));
  return { interest, principal: t.amount - interest };
}

/**
 * 每月收入與支出合計：轉帳手續費、負債還款的利息算支出；轉帳本身、還款本金不算。
 * repay = 負債還款的本金（總覽另外列出，不算支出）
 */
export function monthTotals(transactions: Transaction[], month: string): { income: number; expense: number; repay: number } {
  let income = 0;
  let expense = 0;
  let repay = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
    else if (t.type === 'transfer') expense += t.fee ?? 0;
    else if (t.type === 'debtPayment') {
      const p = debtPaymentParts(t);
      expense += p.interest;
      repay += p.principal;
    }
  }
  return { income, expense, repay };
}

/** 某個月的轉帳手續費合計 */
export function transferFees(transactions: Transaction[], month: string): number {
  return transactions.reduce((s, t) => s + (t.type === 'transfer' && monthOf(t.date) === month ? (t.fee ?? 0) : 0), 0);
}
