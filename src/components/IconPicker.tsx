import { useState } from 'react';
import { ICON_GROUPS, lastEmoji } from '../domain/categoryIcons';

/** 選分類圖示：從內建圖示挑，或用鍵盤輸入任何表情符號。value 為 null 時用自動配的圖示 */
export default function IconPicker({ value, auto, onChange }: { value: string | null; auto: string; onChange: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');

  const type = (v: string) => {
    const e = lastEmoji(v);
    if (e) onChange(e);
    // 選到表情符號就清空，方便直接再換一個
    setText(e ? '' : v);
  };

  return (
    <div className="mt-3">
      <div className="label">圖示</div>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-2xl">
          {value ?? auto}
        </span>
        <span className="flex-1 text-sm text-slate-500">{value ? '自己選的' : '依名稱自動配'}</span>
        {value && (
          <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => onChange(null)}>
            改回自動
          </button>
        )}
        <button type="button" className="text-sm text-teal-700 hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '收起' : '換圖示'}
        </button>
      </div>

      {open && (
        <div className="mt-2">
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 px-2 pb-2">
            {ICON_GROUPS.map((g) => (
              <div key={g.name}>
                <div className="sticky top-0 bg-white px-1 py-1 text-xs font-medium text-slate-400">{g.name}</div>
                <div className="grid grid-cols-7 gap-1 sm:grid-cols-9">
                  {g.icons.map((i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`圖示 ${i}`}
                      aria-pressed={value === i}
                      onClick={() => onChange(i)}
                      className={`flex h-10 items-center justify-center rounded-lg text-2xl ${value === i ? 'bg-teal-100 ring-2 ring-teal-700' : 'hover:bg-slate-100'}`}
                    >
                      {i}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <input className="input mt-2" value={text} onChange={(e) => type(e.target.value)} placeholder="找不到？用鍵盤輸入其他表情符號" aria-label="輸入表情符號" />
          {text.trim() && <p className="mt-1 text-xs text-red-600">這裡只能輸入表情符號</p>}
        </div>
      )}
    </div>
  );
}
