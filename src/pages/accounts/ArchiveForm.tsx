import { useState } from 'react';
import AccountSelect from '../../components/AccountSelect';
import Modal from '../../components/Modal';
import { useAction, useToast } from '../../components/Toast';
import { Money } from '../../components/ui';
import { subsOf, type AccountsData } from '../../data/useData';
import { emptyAccountRecords } from '../../domain/archive';
import { today } from '../../domain/dates';
import { subBalanceProblem } from '../../domain/guards';
import { balanceAt } from '../../domain/ledger';
import { round2 } from '../../domain/series';
import { CURRENCIES, roundTo } from '../../format';
import { commit, createOp, updateOp } from '../../sync/write';
import type { Account } from '../../types';

/** 封存還有餘額的帳戶：先選一個帳戶把錢轉出（負數則由它補足），轉帳和封存一次完成 */
export default function ArchiveForm({ data, account, onBack, onDone }: { data: AccountsData; account: Account; onBack: () => void; onDone: () => void }) {
  const act = useAction();
  const toast = useToast();
  const [otherId, setOtherId] = useState('');
  const [otherSub, setOtherSub] = useState<string | null>(null);
  const [otherAmount, setOtherAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const t = today();
  const balance = round2(balanceAt(data.ledger, account.id, t));
  const negative = balance < 0;
  const subs = subsOf(data.subAccounts, account.id);
  const other = data.accountById.get(otherId);
  const cross = !!other && other.currency !== account.currency;
  const hasOther = data.accounts.some((a) => !a.archived && a.id !== account.id);

  const submit = async () => {
    if (!other) return toast('請選擇帳戶', 'error');
    const amt = cross ? roundTo(Number(otherAmount), other.currency) : null;
    if (amt !== null && !(amt > 0)) return toast('幣別不同，請輸入金額', 'error');
    const { allocations, transfer } = emptyAccountRecords({
      account,
      subIds: subs.map((s) => s.id),
      ledger: data.ledger,
      today: t,
      other: { accountId: other.id, subId: otherSub },
      otherAmount: amt,
    });
    // 防呆：由別的帳戶補足時，不能讓它的子帳戶變成負數
    const fake = { version: 0, updatedAt: 0, deleted: false };
    const before = { accounts: data.accounts, transactions: data.transactions, allocations: data.allocations, trades: data.trades };
    const after = {
      ...before,
      transactions: transfer ? [...data.transactions, { ...transfer, ...fake, id: 'new' }] : data.transactions,
      allocations: [...data.allocations, ...allocations.map((a, i) => ({ ...a, ...fake, id: `new${i}` }))],
    };
    const problem = subBalanceProblem(before, after, (id) => data.subById.get(id)?.name ?? '子帳戶');
    if (problem) return toast(problem, 'error');

    setBusy(true);
    const ok = await act(
      () =>
        commit([
          ...allocations.map((a) => createOp('allocations', a)),
          ...(transfer ? [createOp('transactions', transfer)] : []),
          updateOp('accounts', account, { archived: true }),
        ]),
      transfer ? (negative ? '已補足並封存' : '已轉出並封存') : '已封存',
    );
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <Modal open title={`封存「${account.name}」`} onClose={onBack}>
      <div className="space-y-3">
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">目前餘額</span>
            <Money value={balance} currency={account.currency} className="font-semibold" />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {negative ? '餘額是負數，請選一個帳戶補足後再封存。' : '這個帳戶還有錢，請選一個帳戶轉入後再封存。'}
            會自動記一筆今天的轉帳{subs.length > 0 && '，子帳戶的錢會先劃撥回未分配'}。
          </p>
        </div>
        {hasOther ? (
          <div>
            <label className="label">{negative ? '由哪個帳戶補足' : '轉入哪個帳戶'}</label>
            <AccountSelect
              accounts={data.accounts}
              subAccounts={data.subAccounts}
              accountId={otherId}
              subId={otherSub}
              exclude={account.id}
              onChange={(a, s) => {
                if (a !== otherId) setOtherAmount('');
                setOtherId(a);
                setOtherSub(s);
              }}
            />
          </div>
        ) : (
          <p className="text-sm text-red-600">沒有其他使用中的帳戶，請先新增一個帳戶。</p>
        )}
        {cross && (
          <div>
            <label className="label">
              {negative ? '付出' : '收到'}的金額（{CURRENCIES.find((c) => c.code === other.currency)?.name ?? other.currency}）
            </label>
            <input className="input" type="number" inputMode="decimal" min="0" step="any" value={otherAmount} onChange={(e) => setOtherAmount(e.target.value)} />
          </div>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <button className="btn" disabled={busy} onClick={onBack}>
          返回
        </button>
        <button className="btn-primary flex-1 py-2.5" disabled={busy || !hasOther} onClick={submit}>
          {negative ? '補足並封存' : '轉出並封存'}
        </button>
      </div>
    </Modal>
  );
}
