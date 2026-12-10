import { useMemo, useState } from 'react';
import { useTxForm } from '../../components/TransactionForm';
import TxList from '../../components/TxList';
import { Empty, Money } from '../../components/ui';
import type { AccountsData } from '../../data/useData';
import { loanTotals, personBalances } from '../../domain/loans';

/** 個人借貸：每個對象目前欠我多少、我欠對方多少（點對象看紀錄） */
export default function PersonalLoansCard({ data }: { data: AccountsData }) {
  const { openTx } = useTxForm();
  const [open, setOpen] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const loanTxs = useMemo(() => data.transactions.filter((t) => t.type === 'loan'), [data.transactions]);
  const balances = useMemo(() => personBalances(loanTxs, (id) => data.accountById.get(id)?.currency ?? 'TWD'), [loanTxs, data.accountById]);
  const totals = loanTotals(balances);
  const active = balances.filter((b) => Math.abs(b.amount) > 1e-9);
  const settled = balances.filter((b) => Math.abs(b.amount) <= 1e-9);
  const keyOf = (b: { person: string; currency: string }) => `${b.currency}|${b.person}`;

  const row = (b: (typeof balances)[number]) => {
    const k = keyOf(b);
    const txs = loanTxs.filter((t) => ((t.counterparty ?? '').trim() || '（未填對象）') === b.person && (data.accountById.get(t.accountId)?.currency ?? 'TWD') === b.currency);
    return (
      <div key={k}>
        <button className="flex w-full items-center justify-between py-2 text-left text-sm hover:bg-slate-50" onClick={() => setOpen(open === k ? null : k)}>
          <span>
            {b.person} <span className="text-xs text-slate-400">{b.count} 筆</span>
          </span>
          <span className="text-right">
            {b.amount > 1e-9 && <span className="mr-2 text-xs text-slate-500">欠我</span>}
            {b.amount < -1e-9 && <span className="mr-2 text-xs text-slate-500">我欠</span>}
            <Money value={Math.abs(b.amount)} currency={b.currency} className={b.amount < -1e-9 ? 'text-red-600' : b.amount > 1e-9 ? 'text-emerald-600' : 'text-slate-400'} />
          </span>
        </button>
        {open === k && (
          <div className="mb-2 rounded-lg bg-slate-50 px-2">
            <TxList txs={txs} data={data} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">個人借貸</h2>
        <button className="text-sm text-teal-700 hover:underline" onClick={() => openTx({ defaults: { type: 'loan' } })}>
          ＋ 記一筆借貸
        </button>
      </div>
      {balances.length === 0 ? (
        <Empty>還沒有個人借貸紀錄。記一筆時選「借貸」，填上對象即可。</Empty>
      ) : (
        <>
          <div className="mb-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2">
              <div className="text-xs text-slate-500">別人欠我</div>
              <Money value={totals.owedToMe} className="font-semibold text-emerald-600" />
            </div>
            <div className="rounded-lg bg-slate-50 p-2">
              <div className="text-xs text-slate-500">我欠別人</div>
              <Money value={totals.iOwe} className="font-semibold text-red-600" />
            </div>
          </div>
          <div className="divide-y divide-slate-100">{active.map(row)}</div>
          {active.length === 0 && <p className="py-2 text-center text-sm text-slate-400">全部都結清了</p>}
          {settled.length > 0 && (
            <>
              <button className="mt-1 text-xs text-slate-500 hover:underline" onClick={() => setShowSettled((v) => !v)}>
                {showSettled ? '隱藏' : '顯示'}已結清的 {settled.length} 人
              </button>
              {showSettled && <div className="divide-y divide-slate-100">{settled.map(row)}</div>}
            </>
          )}
          <p className="mt-2 text-xs text-slate-400">不算收入或支出。別人欠我的算進淨資產，我欠別人的從淨資產扣掉（只算新台幣帳戶）。</p>
        </>
      )}
    </div>
  );
}
