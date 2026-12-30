# 消防泵房 QR Code 巡查記錄系統

**正式網站**　https://hiulungchu-art.github.io/pump-room-qr/

[專案總覽](https://hiulungchu-art.github.io/pump-room-qr/) · [列印 QR Code](https://hiulungchu-art.github.io/pump-room-qr/qr.html) · [管理員入口](https://hiulungchu-art.github.io/pump-room-qr/admin.html) · [示範報表](https://hiulungchu-art.github.io/pump-room-qr/report.html?project=sample)

純靜態網站（HTML / CSS / JS），專為 **RNB Engineering Hong Kong Limited 創基工程** 巡查 **香港理工大學 45 間消防系統泵房** 及 **大學職員審批簽署** 而設計，透過 **GitHub Pages** 發佈，支援手機掃碼使用。

## 頁面結構

- `index.html` — **承辦商主頁（專案列表）**：建立巡查專案（選擇創建日期）、檢視各專案狀態與進度、設定 QR Code 預設寫入的專案、匯出／匯入備份
- `project.html?id=...` — **專案詳情頁**：45 間泵房進度與管理員退回備註、預覽 PDF 報表、簽署並產生「提交審批」連結給管理員
- `form.html?room=1` ～ `45` — **單間泵房手機表單（Google Form 風格）**：已列印 QR Code 網址固定不變，自動寫入預設專案；每間可獨立選擇檢查日期、時間、壓力錶讀數與檢查狀態
- `admin.html` — **管理員審批介面**：PIN 鎖定、貼連結匯入提交、檢視異常項目與全部 45 間記錄、逐房備註、退回修改、或選擇簽署人「批核並自動簽署」
- `qr.html` — **45 間泵房專屬 QR Code 列印頁**：離線產生向量 SVG QR Code，整批列印 A4 貼紙（每頁 12 張）
- `report.html` — **三頁 A4 橫向 PDF 報表頁**：還原原 PDF 三頁格式，管理員端批核後自動套用簽名輸出 PDF

## 工作流程

1. **建立專案**：承辦商在 `index.html` 按「＋ 新增巡查專案」並選擇創建日期。
2. **掃碼填寫**：逐間掃描泵房門口 QR Code（`form.html?room=N`），確認或選擇該房檢查日期，填寫讀數與檢查狀態。
3. **提交審批**：巡查完成後到 `project.html` 按「提交審批」，手寫簽名後產生壓縮連結（或下載 JSON 檔）傳給管理員。
4. **管理員審批與自動簽名**：管理員打開 `admin.html`（首次設定 PIN 並於「簽名與設定」手寫或上傳簽名），審批時可逐房備註、退回修改，或按「批核並簽署」自動簽名於 3 頁 PDF 報表。
5. **通知承辦商與輸出 PDF**：管理員在自己電腦列印／儲存已簽署的 3 頁 A4 橫向 PDF，並可把不含簽名圖片的批核通知連結傳回承辦商。

## 資料與私隱說明

- 網站為純靜態網頁，沒有後端伺服器；巡查資料與管理員簽名只儲存在各自裝置的瀏覽器 `localStorage` 中，**不會自動同步**，換電腦／手機請使用匯出／匯入 JSON。
- 管理員 PIN 碼僅為前端使用門檻（SHA-256 雜湊存於本機），並非伺服器級安全驗證。
- **管理員簽名只留在本機瀏覽器**，絕不會放進回傳給承辦商的連結或提交檔。
- 若需多人即時雲端同步與正式帳號登入，日後可考慮串接 Firebase 或 Supabase。

## 參與設計

歡迎在 [Issues](https://github.com/hiulungchu-art/pump-room-qr/issues) 提出建議，或 [Fork 專案](https://github.com/hiulungchu-art/pump-room-qr/fork) 後提交 Pull Request。修改介面時，請附上手機或電腦畫面截圖，並使用測試資料。

巡查記錄只保存在目前瀏覽器，不會自動同步。請勿將實際巡查記錄或簽名上傳至公開儲存庫。
