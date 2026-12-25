import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { auth, fs } from '../firebase';
import { defaultCategoryOps } from '../seed/defaultCategories';
import { ensureRebateCategory } from '../seed/migrations';
import { SyncEngine, type SyncStatus } from '../sync/engine';
import { clearLocal } from '../sync/localDb';
import { clearOfflineAccess, isNetworkError, readOfflineAccess, saveOfflineAccess } from '../sync/offlineAccess';
import { commit, createOp, setWriteOffline, setWriteUser } from '../sync/write';
import { deleteAccountAndData } from './deleteAccount';

/** admin = 在 config/allowlist 裡；member = 用邀請碼加入 */
export type Role = 'admin' | 'member';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'needsVerify'; user: User }
  | { status: 'notAllowed'; user: User }
  | { status: 'error'; user: User; message: string }
  /** offline = 還沒和雲端對上，先用上次的權限顯示本機資料（只能看） */
  | { status: 'ready'; user: User; role: Role; sync: SyncStatus; offline: boolean };

/** 有網路但雲端遲遲沒回應時，等這麼久就先顯示本機資料 */
const OFFLINE_WAIT_MS = 5_000;
/** 離線顯示期間，每隔這麼久重新確認一次權限（網路恢復、切回 APP 時也會立刻確認） */
const RETRY_MS = 30_000;

/** 用讀取自己的設定檔來確認是否有使用權限（白名單本身不開放讀取，避免外洩名單） */
async function checkAccess(uid: string): Promise<{ firstTime: boolean; role: Role }> {
  const snap = await getDoc(doc(fs(), 'users', uid, 'settings', 'main'));
  // 有權限但不是成員 → 一定是白名單裡的管理者
  const member = await getDoc(doc(fs(), 'members', uid));
  return { firstTime: !snap.exists(), role: member.exists() ? 'member' : 'admin' };
}

interface Ctx {
  state: AuthState;
  logout: () => Promise<void>;
  recheck: () => void;
  /** 刪除帳號與所有資料（呼叫前必須先重新驗證） */
  deleteAccount: (onProgress: (msg: string) => void) => Promise<void>;
}

const AuthCtx = createContext<Ctx>({
  state: { status: 'loading' },
  logout: async () => {},
  recheck: () => {},
  deleteAccount: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const engineRef = useRef<SyncEngine | null>(null);

  useEffect(() => {
    let cancelled = false;
    // 每次登入狀態改變就 +1，讓前一次還沒跑完的流程自動作廢
    let run = 0;
    let stopWaiting = () => {};
    const stopEngine = () => {
      engineRef.current?.stop();
      engineRef.current = null;
    };
    const unsub = onAuthStateChanged(auth(), async (user) => {
      const myRun = ++run;
      const stale = () => cancelled || myRun !== run;
      stopWaiting();
      stopEngine();
      setWriteOffline(false);
      if (!user) {
        setWriteUser(null);
        // 登出、或帳號在其他裝置被刪除後自動登出 → 清空本機副本
        await clearLocal();
        if (!stale()) setState({ status: 'signedOut' });
        return;
      }
      if (!user.emailVerified) {
        setState({ status: 'needsVerify', user });
        return;
      }
      setState({ status: 'loading' });
      setWriteUser(user.uid);

      // 這台裝置以前確認過權限、也完整同步過 → 連不上雲端時可以先看本機資料
      const saved = await readOfflineAccess(user.uid);
      if (stale()) return;

      let offlineView = false;
      const showOffline = () => {
        if (stale() || !saved || offlineView) return;
        offlineView = true;
        setWriteOffline(true);
        setState({ status: 'ready', user, role: saved.role, sync: { ready: true, error: null }, offline: true });
      };
      const waitTimer = setTimeout(showOffline, navigator.onLine ? OFFLINE_WAIT_MS : 0);

      const startSync = async ({ firstTime, role }: { firstTime: boolean; role: Role }) => {
        if (firstTime) {
          try {
            // 預設分類已經包含「手續費退佣」，所以直接標記成已補過
            await commit([createOp('settings', { costMethod: 'avg', addedRebateCategory: true }, 'main'), ...defaultCategoryOps()]);
          } catch (e) {
            // 另一台裝置可能同時在建立，忽略即可，之後同步會收到
            console.warn('初始化設定失敗', e);
          }
          if (stale()) return;
        }

        const engine = new SyncEngine(user.uid);
        engineRef.current = engine;
        let synced = false;
        engine.onStatus((sync) => {
          if (stale() || engineRef.current !== engine) return;
          if (sync.ready && !synced) {
            synced = true;
            clearTimeout(waitTimer);
            offlineView = false;
            setWriteOffline(false);
            saveOfflineAccess(user.uid, role).catch((e) => console.warn('記錄離線權限失敗', e));
            // 同步完成後執行一次資料補充（例如新增的預設小類）
            ensureRebateCategory().catch((e) => console.warn('補充預設分類失敗', e));
          }
          // 已經在看本機資料時，同步在背景進行，不要退回「同步中」畫面
          setState({ status: 'ready', user, role, sync: offlineView ? { ...sync, ready: true } : sync, offline: offlineView });
        });
        await engine.start();
      };

      let checking = false;
      const verify = async () => {
        if (checking || stale()) return;
        checking = true;
        try {
          const access = await checkAccess(user.uid);
          if (stale()) return;
          stopRetry();
          await startSync(access);
        } catch (e) {
          if (stale()) return;
          if (saved && isNetworkError(e)) {
            showOffline();
            return;
          }
          stopWaiting();
          setWriteOffline(false);
          if ((e as { code?: string }).code === 'permission-denied') {
            // 權限已被取消 → 之後離線也不能再看
            await clearOfflineAccess();
            if (!stale()) setState({ status: 'notAllowed', user });
          } else setState({ status: 'error', user, message: (e as Error).message });
        } finally {
          checking = false;
        }
      };

      const onVisible = () => {
        if (document.visibilityState === 'visible') verify();
      };
      const retryTimer = setInterval(verify, RETRY_MS);
      window.addEventListener('online', verify);
      document.addEventListener('visibilitychange', onVisible);
      const stopRetry = () => {
        clearInterval(retryTimer);
        window.removeEventListener('online', verify);
        document.removeEventListener('visibilitychange', onVisible);
      };
      stopWaiting = () => {
        clearTimeout(waitTimer);
        stopRetry();
      };
      await verify();
    });
    return () => {
      cancelled = true;
      unsub();
      stopWaiting();
      stopEngine();
    };
  }, [nonce]);

  const logout = async () => {
    engineRef.current?.stop();
    engineRef.current = null;
    // 共用裝置的隱私：登出時清空本機資料
    await clearLocal();
    await signOut(auth());
  };

  const deleteAccount = async (onProgress: (msg: string) => void) => {
    const user = auth().currentUser;
    if (!user) throw new Error('尚未登入');
    // 先停止同步，避免刪除過程中又把資料寫回本機
    engineRef.current?.stop();
    engineRef.current = null;
    await deleteAccountAndData(user, onProgress);
  };

  return (
    <AuthCtx.Provider value={{ state, logout, recheck: () => setNonce((n) => n + 1), deleteAccount }}>{children}</AuthCtx.Provider>
  );
}

export function useAuth() {
  return useContext(AuthCtx);
}
