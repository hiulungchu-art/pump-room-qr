# 消防泵房 QR Code 巡查記錄系統

**正式網站**　https://hiulungchu-art.github.io/pump-room-qr/

[專案總覽](https://hiulungchu-art.github.io/pump-room-qr/) · [列印 QR Code](https://hiulungchu-art.github.io/pump-room-qr/qr.html) · [管理員入口](https://hiulungchu-art.github.io/pump-room-qr/admin.html) · [示範報表](https://hiulungchu-art.github.io/pump-room-qr/report.html?project=sample)

純靜態網站（HTML / CSS / JS），專為 **RNB Engineering Hong Kong Limited 創基工程** 巡查 **香港理工大學 45 間消防系統泵房** 及 **大學職員審批簽署** 而設計，透過 **GitHub Pages** 發佈，支援手機掃碼使用。

## 頁面結構

- `index.html` — **承辦商主頁（專案列表）**：建立巡查專案（選擇創建日期）、檢視各專案狀態與進度、設定 QR Code 預設寫入的專案、匯出／匯入備份
- `project.html?id=...` — **專案詳情頁**：45 間泵房進度與退回備註、預覽 PDF 報表、簽署確認後直接送至管理員審批中心（免複製長連結）
- `form.html?room=1` ～ `45` — **單間泵房手機表單（Google Form 風格）**：已列印 QR Code 網址固定不變，自動寫入預設專案；每間可獨立選擇檢查日期、時間、壓力錶讀數與檢查狀態
- `admin.html` — **管理員審批中心（免匯入、PDF 優先）**：公開免密碼直入，直接列出全部巡查專案；點開即可直接看到完整 3 頁 A4 PDF，按「批核並簽署」原地手寫或套用已儲存簽名，並自動存一份 PDF 到 Google Drive
- `qr.html` — **單張 A4 網站入口 QR 海報**：離線產生向量 SVG QR Code，指向網站主頁（掃描 → 首頁 → 在「繼續巡查」格子點選泵房）；舊有已張貼的 `form.html?room=1`～`45` 貼紙仍可繼續使用
- `report.html` — **三頁 A4 橫向 PDF 報表頁**：還原原 PDF 三頁格式，支援直接「下載 PDF 檔」、管理員端批核後自動套用簽名並一鍵備份至 Google Drive
- `Code.gs` — **Google Apps Script 後端 v2（仿照 TS8 Manager 模式）**：自動建立雲端硬碟資料夾，同時維護跨裝置共用資料庫 `pump-room-db.json` 與已批核 PDF 存檔索引 `pump-room-archive.json`
- `config.js` — **前端連線設定**：填入部署後的 Google Apps Script `/exec` 網址後，承辦商手機與管理員電腦即會自動同步專案與已批核 PDF 存檔清單

## 工作流程

1. **建立專案**：承辦商在 `index.html` 按「＋ 新增巡查專案」並選擇創建日期。
2. **掃碼選房填寫**：掃描單張 QR 海報進入網站主頁，在「繼續巡查」格子點選要巡查的泵房（或直接掃描舊有 `form.html?room=N` 貼紙），確認檢查日期後填寫讀數與檢查狀態。
3. **提交審批（免匯入）**：巡查完成後到 `project.html` 按「提交審批」並手寫簽名，專案會**直接出現在管理員審批中心**（免複製連結、免匯入 JSON）。
4. **檢視 PDF 與原地簽署**：管理員打開 `admin.html` 點選專案，畫面直接呈現填妥的 3 頁 A4 橫向 PDF；按「批核並簽署」可原地手寫或選用已記住簽名，簽名立刻蓋上全部 3 頁報表。
5. **自動存檔至 Google Drive**：若已部署 `Code.gs` 並填入 `/exec` 網址，批核後系統會在瀏覽器內自動產生 3 頁已簽署 PDF 上傳到你的 Google Drive 資料夾，主頁 `index.html` 與專案頁皆會自動連回該份 PDF。

## Google Drive 與跨裝置同步部署（一次性，3 步驟）

1. 前往 [script.google.com](https://script.google.com/) 建立新專案，將 `Code.gs` 的內容完整貼上並儲存（預設會自動建立資料夾 `PolyU 消防泵房巡查記錄`）。
2. 按右上角「**部署 → 新增部署**」，類型選「**網頁應用程式**」，執行身分選「**我**」，誰可以存取選「**所有人（Anyone）**」。
3. 複製部署後的 `.../exec` 網址，填入「`admin.html?view=settings` → Google Drive 自動存檔與跨裝置同步」按「儲存並測試連線」；如需讓全部裝置共用，同步貼到 `config.js` 的 `DRIVE_WEBAPP_URL` 後 commit 即可。

## 資料與私隱說明

- 網站為純靜態網頁，沒有自建後端伺服器；編輯中的巡查草稿與管理員原始簽名只儲存在各自裝置的瀏覽器 `localStorage` 中，換電腦／手機請使用匯出／匯入 JSON。
- 已批核的 PDF 存檔清單由 Google Apps Script 讀取雲端硬碟上的 `pump-room-archive.json` 並同步顯示於主頁。
- **管理員原始簽名檔只留在本機瀏覽器**，絕不會放進回傳給承辦商的連結或 GitHub 儲存庫；只有「已批核並已簽署的 PDF 副本」會存入你自己的 Google Drive。

## 參與設計

歡迎在 [Issues](https://github.com/hiulungchu-art/pump-room-qr/issues) 提出建議，或 [Fork 專案](https://github.com/hiulungchu-art/pump-room-qr/fork) 後提交 Pull Request。修改介面時，請附上手機或電腦畫面截圖，並使用測試資料。

巡查記錄只保存在目前瀏覽器，不會自動同步。請勿將實際巡查記錄或簽名上傳至公開儲存庫。
