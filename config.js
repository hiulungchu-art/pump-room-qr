/**
 * Google Drive 自動存檔設定（仿照 ts8-link-manager 架構）
 *
 * 將部署好的 Google Apps Script Web App 網址（.../exec）填入 DRIVE_WEBAPP_URL 後 commit，
 * 所有瀏覽此網站的裝置即會自動連線並讀取「已批核存檔（Google Drive）」清單。
 * 亦可先在「管理員 → 簽名與設定 → Google Drive 自動存檔設定」中於本機測試填入。
 */
window.PUMP_CONFIG = {
  DRIVE_WEBAPP_URL: '',
  DRIVE_SECRET: 'pump-room-upload-2026',
  DRIVE_FOLDER_URL: ''
};
