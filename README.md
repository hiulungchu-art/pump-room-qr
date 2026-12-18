# 消防泵房 QR Code 巡查記錄系統

**正式網站**　https://hiulungchu-art.github.io/pump-room-qr/

[列印 QR Code](https://hiulungchu-art.github.io/pump-room-qr/qr.html) · [測試第一間泵房](https://hiulungchu-art.github.io/pump-room-qr/form.html?room=1) · [開啟報表](https://hiulungchu-art.github.io/pump-room-qr/report.html)

純靜態網站（HTML / CSS / JS），專為 **RNB Engineering Hong Kong Limited 創基工程** 巡查 **香港理工大學 45 間消防系統泵房** 而設計，可離線開啟，現已透過 **GitHub Pages** 發佈，支援手機掃碼使用。

## 頁面結構

- `index.html` — **總覽與歷史記錄分頁**：檢視本輪 45 間巡查進度、切換／建立每月巡查輪次、匯出／匯入合併資料
- `form.html?room=1` ～ `45` — **單間泵房手機表單（Google Form 風格）**：掃描各房 QR Code 進入，預填房號、壓力錶欄位與標準檢查項目，提交後直接跳轉下一間未巡查泵房
- `qr.html` — **45 間泵房專屬 QR Code 列印頁**：離線自動產生向量 SVG QR Code，支援設定 GitHub Pages 網址並整批列印 A4 貼紙（每頁 12 張）
- `report.html` — **三頁 A4 橫向 PDF 報表頁**：將該輪 45 間提交記錄自動彙整成與原 PDF 一致的 3 頁報表（含電子簽名與獨立 HTML 下載）

## 建議使用流程

1. 打開 `index.html` 建立或確認本月巡查輪次。
2. 打開 `qr.html`（確認網址為正式網站）列印 45 張 QR Code 貼紙貼在各泵房門口；目前離線測試可直接點卡片上的「測試表單」或從總覽點任何泵房進入。
3. 巡查人員逐間掃 QR Code 填寫時間、壓力讀數與檢查狀態並按「提交」。
4. 全部完成後進入 `report.html`，加上電子簽名並按「列印 / 儲存 PDF (A4 橫向)」輸出精準 3 頁 PDF，或按「下載獨立 HTML」留檔。


## 參與設計

歡迎在 [Issues](https://github.com/hiulungchu-art/pump-room-qr/issues) 提出建議，或 [Fork 專案](https://github.com/hiulungchu-art/pump-room-qr/fork) 後提交 Pull Request。修改介面時，請附上手機或電腦畫面截圖，並使用測試資料。

巡查記錄只保存在目前瀏覽器，不會自動同步。請勿將實際巡查記錄或簽名上傳至公開儲存庫。
