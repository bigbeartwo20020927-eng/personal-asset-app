import { getMeta, LOCAL_FORMAT, setMeta } from './localDb';

/** 上次連線時確認過的權限；存在本機 meta，登出或換帳號清空本機時會一起消失 */
interface OfflineAccess {
  uid: string;
  role: 'admin' | 'member';
}

const KEY = 'offlineAccess';

/** 只有確認過權限、而且每個集合都同步完成後才能呼叫，確保本機資料是完整的 */
export async function saveOfflineAccess(uid: string, role: OfflineAccess['role']): Promise<void> {
  await setMeta(KEY, { uid, role } satisfies OfflineAccess);
}

export async function clearOfflineAccess(): Promise<void> {
  await setMeta(KEY, null);
}

/** 這個帳號能不能離線看本機資料；不行的話回傳 null */
export async function readOfflineAccess(uid: string): Promise<OfflineAccess | null> {
  const [saved, owner, format] = await Promise.all([getMeta<OfflineAccess | null>(KEY), getMeta<string>('uid'), getMeta<number>('format')]);
  return saved && saved.uid === uid && owner === uid && format === LOCAL_FORMAT ? saved : null;
}

/** 連不上雲端（而不是被拒絕） */
export function isNetworkError(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === 'unavailable' || code === 'deadline-exceeded';
}
