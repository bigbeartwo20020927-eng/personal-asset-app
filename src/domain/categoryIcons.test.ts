import { describe, expect, it } from 'vitest';
import { defaultCategoryOps } from '../seed/defaultCategories';
import type { Category } from '../types';
import { categoryIcon, DEFAULT_ICON, FIXED_ICONS, ICON_GROUPS, iconFromName, lastEmoji } from './categoryIcons';

function cat(id: string, name: string, parentId: string | null = null, icon?: string | null): Category {
  return { id, version: 1, updatedAt: 0, deleted: false, name, kind: 'expense', parentId, order: 0, icon };
}
const mapOf = (...cats: Category[]) => new Map(cats.map((c) => [c.id, c]));

describe('分類圖示', () => {
  it('每個預設分類都有自己的圖示', () => {
    for (const op of defaultCategoryOps()) {
      const name = (op.data as { name: string }).name;
      expect(iconFromName(name), name).not.toBeNull();
    }
  });

  it('自訂名稱用關鍵字配，較明確的優先', () => {
    expect(iconFromName('貓咪飼料')).toBe('🐱');
    expect(iconFromName('旅平險')).toBe('☂️');
    expect(iconFromName('機車維修')).toBe('🛵');
    expect(iconFromName('constructor')).toBeNull();
    expect(iconFromName('')).toBeNull();
  });

  it('順序：自己選的 → 名稱 → 大類 → 通用', () => {
    const p = cat('p', '餐飲');
    const m = mapOf(p);
    expect(categoryIcon(m, cat('a', '飲料', 'p', '🧋'))).toBe('🧋');
    expect(categoryIcon(m, cat('a', '飲料', 'p', null))).toBe('🥤');
    expect(categoryIcon(m, cat('a', 'ABC', 'p'))).toBe('🍜');
    expect(categoryIcon(mapOf(cat('p', '餐飲', null, '🍕')), cat('a', 'ABC', 'p'))).toBe('🍕');
    expect(categoryIcon(mapOf(cat('p', 'XYZ')), cat('a', 'ABC', 'p'))).toBe(DEFAULT_ICON);
    expect(categoryIcon(m, undefined)).toBe(DEFAULT_ICON);
  });

  it('輸入文字只取表情符號，組合的算一個', () => {
    expect(lastEmoji('abc')).toBeNull();
    expect(lastEmoji('12')).toBeNull();
    expect(lastEmoji('早餐🍳')).toBe('🍳');
    expect(lastEmoji('🍳👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(lastEmoji('👍🏽')).toBe('👍🏽');
    expect(lastEmoji('🇹🇼')).toBe('🇹🇼');
  });

  it('內建圖示都是單一表情符號，而且不重複', () => {
    const all = ICON_GROUPS.flatMap((g) => g.icons);
    for (const i of [...all, ...Object.values(FIXED_ICONS), DEFAULT_ICON]) expect(lastEmoji(i), i).toBe(i);
    expect(all.filter((x, i) => all.indexOf(x) !== i)).toEqual([]);
    expect(all.length).toBeGreaterThan(200);
  });
});
