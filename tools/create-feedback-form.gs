/**
 * 建立「家庭應變卡」意見回饋表單。
 * 用法：到 https://script.google.com 新增專案，貼上全部內容，執行 createFeedbackForm，
 * 完成後在「執行記錄」複製「填答連結」。
 * 不蒐集 email，也不詢問姓名、電話、住址或健康資料。
 */
function createFeedbackForm() {
  const form = FormApp.create('安心同行｜家庭應變卡：意見回饋')
  form.setDescription(
    '謝謝你試用。請告訴我們這個工具還缺少什麼，大約 2 分鐘。\n\n' +
      '請不要填寫姓名、電話、住址、用藥等個人資料，也不要貼上你的應變卡內容。\n' +
      '這不是緊急求助管道，遇到緊急狀況請直接聯絡 110 或 119。',
  )
  form.setCollectEmail(false)
  form.setConfirmationMessage('已收到，謝謝你幫忙讓這個工具更好用。')

  form.addParagraphTextItem().setTitle('你覺得這個工具還缺少什麼？').setRequired(true)
  form
    .addCheckboxItem()
    .setTitle('哪些功能對你最有幫助？（最多選 3 項）')
    .setChoiceValues([
      '斷網時怎麼報平安',
      '用電維生設備的停電計畫',
      '飲水與物資計算、到期提醒',
      '慢性病用藥餘量表',
      '其他語言版本',
      '大字版或易讀版',
      '兒童版與學校接送約定',
      '鄰里互助盤點表',
    ])
    .showOtherOption(true)
    .setValidation(FormApp.createCheckboxValidation().requireSelectAtMost(3).build())
  form
    .addMultipleChoiceItem()
    .setTitle('你有完成一張卡片嗎？')
    .setChoiceValues(['有，已列印或下載', '有填，但還沒輸出', '填到一半就停了', '只是看看'])
  form.addParagraphTextItem().setTitle('哪一步最難填，或看不懂？')
  form.addScaleItem().setTitle('畫面上的字看得清楚嗎？').setBounds(1, 5).setLabels('很難看清楚', '很清楚')
  form.addMultipleChoiceItem().setTitle('你用什麼裝置？').setChoiceValues(['iPhone 或 iPad', 'Android 手機或平板', '電腦'])
  form
    .addCheckboxItem()
    .setTitle('家裡有以下情況嗎？（選填）')
    .setChoiceValues(['有長者', '有幼兒或學童', '有人需要照護或使用輔具', '有寵物', '以上都沒有'])
  form.addParagraphTextItem().setTitle('官方建議的內容有錯誤或過期嗎？請告訴我們是哪一段。')

  // 新版表單預設不公開，需要另外發布；舊版沒有這個方法
  try {
    form.setPublished(true)
  } catch (e) {
    Logger.log('請在編輯畫面右上角手動按「發布」。')
  }
  Logger.log('填答連結（貼到網頁）：' + form.getPublishedUrl())
  Logger.log('編輯連結（自己保留，不要公開）：' + form.getEditUrl())
}
