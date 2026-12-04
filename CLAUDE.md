# CLAUDE.md — 給 Claude 的專案規則

個人資產 PWA（React + TypeScript + Vite + Tailwind + Recharts，Firebase Auth + Firestore）。
線上網址：https://personal-asset-app.web.app 。專案現況、重要決定與待辦清單請看 `docs/交接與待辦.md`。

## 必守規則
1. **只用免費方案**：Firebase 維持 Spark 免費方案，**不綁信用卡**，不要做任何需要升級 Blaze 或付費的事（例如 Cloud Functions、需要計費的 API）。
2. **除了 Firebase 不註冊其他服務**：不要引入需要帳號、API 金鑰或付費的第三方服務。（目前讀取的 FinMind 公開資料與證交所官網是既有做法，不需註冊。）如果某個待辦需要付費方案或其他服務，先停下來問使用者。
3. **每個改動都開分支和 PR**：不要直接推送到 `main`；一個邏輯項目一個分支、一個 PR。
4. **沒有使用者同意不能合併**：PR 開好後等使用者明確同意才合併。
5. **不要部署**：部署（`npm run deploy`、`firebase deploy`，包含 `firestore.rules`）和手機實測都由使用者在自己電腦上做。
6. **先討論、確認後才動手**：待辦清單裡有選項的項目，先列出選項讓使用者決定再實作。

## 溝通
- 用**繁體中文**回覆。
- 解釋和選項用一般文字列出（選項視窗會擋住說明）。

## 修改流程
1. 從最新的 `main` 開分支
2. 修改程式
3. `npm test`（Vitest 單元測試，計算邏輯在 `src/domain/`）
4. `npm run build`（含 `tsc` 型別檢查）
5. 推送分支、開 PR，說明改了什麼和如何在手機上驗證
6. 使用者同意後才合併；合併後更新 `docs/交接與待辦.md` 的「已完成紀錄」
7. 合併後的分支要刪除前先問使用者

## 環境備註
- 使用者用 Windows PowerShell，會擋 `npx.ps1`，在使用者電腦上的指令請寫 `npm.cmd`／`npx.cmd`。
- 手機上的 APP 要「打開一次 → 完全滑掉 → 再打開」才會更新；用設定頁的版本號確認。
- 儲存庫是刻意公開的（作品集），不用再提醒。不要把金鑰或個人資料提交進來。
