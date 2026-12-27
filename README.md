# 安心同行｜家庭應變卡

在自己的裝置上整理家人的聯絡方式、集合地點與照護需求，產生可列印、可離線閱讀的家庭應變卡。
適用於地震、颱風、停電、通訊中斷等情境。

這是家庭計畫整理工具，不是官方警報、救援派遣或醫療服務。它不推薦避難地點，也不判斷路線是否安全。

## 使用

需要 Node.js 22 以上（開發時使用 24.13）。

```sh
npm install
npm run dev        # 開發模式
npm run build      # 型別檢查並建置到 dist/
npm run preview    # 在本機開啟建置結果
npm test           # 單元測試
npm run test:e2e   # 建置後用本機安裝的 Google Chrome 跑端對端測試
npm run update:shelters   # 更新官方避難收容處所清單
npm run update:air-raid   # 更新各縣市防空避難處所清單
```

`dist/` 是純靜態檔案，可放在任何靜態主機，但要透過 HTTP(S) 開啟；直接雙擊 `dist/index.html` 不能用。

## 閱讀輔助

- 畫面內文預設 18px，頁首可切換「標準／大／特大」（18／21／24px）。選擇不會被記住，重新整理後回到標準。
- 字級只影響畫面，不影響列印尺寸。下載的 HTML 卡片固定為 18px，可用手機瀏覽器自行放大。
- 一次只填一步。進度軸顯示目前位置，並用小字列出還缺什麼；可以直接跳到任何一步。
- 選版本、列印、下載都在「預覽、列印與下載」面板裡，從右側打開。寬螢幕可以邊填邊看，手機會蓋滿畫面。
- 「返回」會回到上一步或收起預覽。瀏覽紀錄只存步驟編號，不含填寫內容。

## 官方建議的內容

每一步的「官方怎麼建議」集中在 `src/guidance.ts`，摘自國防部全民防衛動員署、內政部警政署、內政部消防署與教育部，每則附出處與查核日期。

- 國防部網站文字依[政府資料開放授權條款第 1 版](https://prepare.mnd.gov.tw/policies)使用並註明出處。本工具未經官方認可。
- 內容不會自動更新。修改前要重新打開來源核對，並更新 `CHECKED_ON`；建議至少每半年檢查一次。
- 工具只連到官方查詢頁，不推薦特定避難地點，也不判斷路線。點連結會離開本工具，不會帶出填寫內容。

## 我家附近的避難地點

在第 3 步選填。卡片上各種地點分開列，並各自標明來源：

| 種類 | 來源 | 卡片標題 |
|---|---|---|
| 集合地點 | 家人約定 | 集合地點（家人約定） |
| 防空避難處所 | 各縣市官方清單勾選，最多 10 處 | 防空避難處所（空襲用，官方清單） |
| 防空避難處所 | 使用者到[警政署網站](https://adr.npa.gov.tw/)查詢後自己填，最多 3 處 | 防空避難處所（空襲用，家人自填） |
| 避難收容處所 | 官方清單勾選，最多 10 處 | 避難收容處所（地震、水災等用，官方清單） |

- 完整版一定會印；精簡版預設不放，由使用者勾選。
- 不要求住址。用縣市選單時，同村里的場所排在一起，順序不代表遠近或安全程度。
- 按下「用我現在的位置排序」才會取得位置，依直線距離排序。位置只在記憶體裡計算，不上傳，也不寫進草稿、備份、卡片或網址；清除、離開這一步或重新整理就消失。
- 距離是直線距離，不是步行距離，不代表能走到、安全或有開放。沒有座標的場所不會出現在排序結果，畫面會說明筆數與縣市。
- 官方清單按下按鈕才載入。全國資料放在同一個檔案，網站主機無法從請求得知使用者選了哪個縣市。
- 卡片存的是勾選當時的內容。官方清單更新後，若內容不一致，打開清單時會提醒重新挑選。

### 更新官方清單

資料來源：內政部消防署「[避難收容處所點位檔](https://data.gov.tw/dataset/73242)」，依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)使用。本工具未經官方認可。

`npm run update:shelters` 會下載並改寫 `src/data/shelters.json`，可重複執行。也可以用 `-- --from 檔案.csv` 改讀已下載的檔案。

- 只保留縣市鄉鎮、村里、名稱、地址、座標、適用災害類別；不收錄管理人姓名與電話，原始 CSV 不會留在專案裡。
- 欄位、筆數、縣市、災害類別、空白比例或編碼異常時中止，舊資料不變。比上一版少一成以上也會中止。
- 完全重複的列只留一筆，所以筆數略少於官方檔。官方檔裡變成「?」的罕用字照原樣保留，並在畫面上說明。
- 日期是下載日期，不是官方核定日期。清單不會自動更新，更新後要檢查差異、跑測試再發布。

### 更新防空避難處所清單

`npm run update:air-raid` 會查政府資料開放平臺目前的下載網址，下載各縣市檔案並改寫 `src/data/air-raid.json`。各縣市的格式差異集中在 `tools/update-air-raid.mjs` 的 `SOURCES`。

- 任何一個縣市的任何檢查不通過就全部中止、舊資料不變，並列出失敗的縣市。暫時抓不到時可加 `-- --keep 縣市`，沿用該縣市的舊資料與舊日期。
- 沒收錄的縣市要寫在 `UNAVAILABLE`：雲林縣（資料集 37544，主機要求瀏覽器驗證，不繞過）、金門縣（資料集 151006 已下架）。
- 只取名稱、類別、村里、地址、座標與開放狀況。苗栗、花蓮等縣市的名稱欄混有屋主姓名，疑似姓名的一律不收錄，只留類別或地址。規則是推測的，更新後要抽查。
- 「不對外開放」「已歇業」照原文保留並顯示，不排除：官方清單仍列著，使用者也可能就在那裡工作或居住。出現沒看過的備註會中止。
- 資料日期分三種：官方標示、檔案更新日期、都沒有（顯示「不知道」和官方網頁更新日期）。不用下載日期代替。資料年份比今年早兩年以上會提醒較舊。
- 座標缺漏、超出台灣或離所屬鄉鎮市區太遠的，當成沒有座標。花蓮縣的清單沒有座標。
- 警政署各專業警察單位的清單（161583–161586、151666–151669）沒有收錄：筆數少、多在港區、機場、園區等管制範圍，部分場所已在縣市清單裡。

## 資料放在哪裡

| 位置 | 何時發生 | 如何移除 |
|---|---|---|
| 頁面記憶體 | 預設，只有這裡 | 重新整理或關閉頁面 |
| 瀏覽器 localStorage | 主動勾選「在此裝置保存草稿」後 | 取消勾選，或「清除全部資料」 |
| 下載的 JSON、HTML、PDF 與紙本 | 主動匯出或列印後 | 自行刪除或銷毀，工具無法代勞 |

- 以上都**沒有加密**。共用裝置不建議保存草稿。
- 沒有後端、分析、廣告、外部字型。正式建置的 CSP 設定 `connect-src 'none'`，由瀏覽器阻擋程式發出的連線。開發模式沒有這層 CSP。
- 照護需求預設不放進任何卡片，完整版與精簡版要分別勾選。JSON 備份則一定包含全部內容。
- 另一個分頁更動或清除草稿時，原分頁會停止保存，避免把已清除的資料寫回去。

## 離線使用

- **下載的 HTML 卡片**：單一檔案，不含 JavaScript 與外部資源，沒有網路也能閱讀。
- **網站本身**：沒有 Service Worker，不保證斷網時能重新開啟。請事先下載或印出卡片。

訪談題目見 [`docs/USER_QUESTIONS.md`](docs/USER_QUESTIONS.md)，後續規劃見 [`docs/ROADMAP.md`](docs/ROADMAP.md)。

## 語言

- 支援中文、英文、印尼文、越南文、泰文、菲律賓文。預設依瀏覽器語言，也可用 `?lang=en`、`id`、`vi`、`th`、`fil`、`zh` 直接指定，方便分享。
- 翻譯放在 `src/messages.ts`（介面與卡片）和 `src/messagesGuidance.ts`（官方建議），以中文原文為索引；缺任何一種語言時型別檢查不會通過。
- 翻譯**尚未經母語人士校對**，不是官方譯文；畫面上會註明，並連到國防部官方手冊（目前找到英文與泰文版，2026-12-27 查核）。
- 卡片跟著介面語言輸出；使用者自己填的內容不會翻譯。

## 意見回饋與發布

- 意見表單用 `tools/create-feedback-form.gs` 建立，填答連結寫在 `src/feedback.ts`；留空就不顯示。表單內容由 Google 處理，與卡片資料無關。
- 5 個試用問題用 `tools/add-trial-questions.gs` 加進既有表單，填答連結不變。
- 推送到 `main` 後，`.github/workflows/pages.yml` 會先測試、建置，再發布到 GitHub Pages。

## 程式結構

| 檔案 | 內容 |
|---|---|
| `src/model.ts` | 資料結構、字數與筆數上限 |
| `src/backup.ts` | JSON 匯出、匯入驗證 |
| `src/storage.ts` | 本機草稿的讀取、寫入、移除 |
| `src/cardView.ts` | 決定卡片放哪些內容；預覽、列印、HTML 共用 |
| `src/paginate.ts` | 隨身卡分頁 |
| `src/exportHtml.tsx` | 離線 HTML |
| `src/steps.ts` | 步驟與進度狀態 |
| `src/guidance.ts` | 官方建議與出處 |
| `src/shelters.ts` | 官方收容處所清單的載入與格式 |
| `src/airRaid.ts` | 防空避難處所清單的載入、篩選與日期 |
| `src/nearby.ts` | 定位與直線距離排序 |
| `src/data/air-raid.json` | 官方清單，由 `tools/update-air-raid.mjs` 產生，不要手改 |
| `src/data/shelters.json` | 官方清單，由 `tools/update-shelters.mjs` 產生，不要手改 |

### 備份格式（schemaVersion 3）

```jsonc
{
  "app": "family-emergency-card",
  "schemaVersion": 3,
  "exportedAt": "ISO 8601",
  "data": {
    "title": "", "confirmedOn": "YYYY-MM-DD 或空字串",
    "members": [{ "id": "", "name": "", "role": "空字串或 src/model.ts 的 ROLES 代碼", "roleOther": "" }],
    "contacts": [{ "id": "", "name": "", "relation": "", "phone": "", "note": "", "inCompact": true }],
    "outOfAreaContactId": "聯絡人 id 或 null",
    "primaryPlace": { "name": "", "detail": "" },
    "backupPlace": { "name": "", "detail": "" },
    "lostContactPlan": "",
    "shelters": [{ "id": "", "county": "", "town": "", "village": "", "name": "", "address": "",
                   "hazards": ["水災"], "downloadedOn": "YYYY-MM-DD" }],
    "airRaidPicked": [{ "id": "", "county": "", "town": "", "village": "", "name": "", "kind": "", "address": "", "note": "",
                        "agency": "", "dataset": 151681, "date": "YYYY、YYYY-MM 或 YYYY-MM-DD", "basis": "stated、file 或 page",
                        "downloadedOn": "YYYY-MM-DD" }],
    "airRaidShelters": [{ "id": "", "name": "", "address": "" }],
    "sheltersInCompact": false,
    "care": [{ "id": "", "memberId": "成員 id、household 或空字串", "allergies": "", "medicines": "",
               "careNotes": "", "assistive": "", "communication": "", "petNeeds": "" }],
    "checklist": [{ "id": "", "text": "", "checked": false }],
    "careInFull": false, "careInCompact": false
  }
}
```

草稿使用同一格式。版本 1、2 的備份檔與草稿仍可讀取，當時沒有的欄位會補成空白；其他版本一律拒絕。改變結構時要提高 `SCHEMA_VERSION`，並在 `src/backup.ts` 的 `MISSING` 補上舊版缺少的欄位與測試。

## 已知限制與未驗證項目

- 自動測試只在 Windows 的 Chrome 執行。Safari、Firefox、iOS、Android 實機都還沒測。
- 列印只驗證了 Chrome 產生的 PDF，沒有用實體印表機列印與裁切。列印時縮放請選 100%，否則小卡尺寸會改變。
- 沒有用螢幕閱讀器（NVDA、VoiceOver）實測，只檢查了標籤、焦點與鍵盤操作。
- 「五分鐘內完成」還沒有真人測試。
- 隨身卡以估算字寬分頁。特殊字型可能讓卡片略高於 65 mm，文字仍不會被裁掉。
- 使用者安裝的瀏覽器擴充功能可能讀得到頁面內容，不在本工具能控制的範圍。
