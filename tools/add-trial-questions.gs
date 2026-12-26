/**
 * 在「已經建立好」的意見表單加上 5 個試用問題（拆成 7 題），填答連結不變。
 * 用法：
 *   1. 把下面 FORM_EDIT_URL 換成表單的「編輯連結」（結尾是 /edit，不要公開）。
 *   2. 到 https://script.google.com 貼上全部內容，執行 addTrialQuestions。
 * 重複執行不會重複加題。所有題目都是選填，也不詢問個人健康資料。
 */
const FORM_EDIT_URL = '貼上表單的編輯連結'

function addTrialQuestions() {
  const form = FormApp.openByUrl(FORM_EDIT_URL)
  const existing = form.getItems().map((i) => i.getTitle())
  const choice = (title, options, other) => {
    if (existing.includes(title)) return
    form.addMultipleChoiceItem().setTitle(title).setChoiceValues(options).showOtherOption(Boolean(other))
  }
  const paragraph = (title, help) => {
    if (existing.includes(title)) return
    form.addParagraphTextItem().setTitle(title).setHelpText(help)
  }

  choice('從開始填到完成一張卡片，大約花了多久？', ['5 分鐘內', '5 到 10 分鐘', '10 到 20 分鐘', '超過 20 分鐘', '沒有完成'])
  choice('家中長輩看得清楚隨身小卡上的字嗎？', ['看得清楚', '有點小，但看得懂', '看不清楚', '還沒印出來', '家中沒有長輩'])
  choice('你會把隨身小卡放進皮夾或書包嗎？', ['已經放了', '會', '可能會', '不會'], true)
  choice('「聯絡不到彼此時」那一欄，家人有一起討論出做法嗎？', ['有，討論出做法了', '有討論，但還沒有結論', '我自己先填，還沒討論', '沒有填'])
  choice('如果沒有另外保存或下載，重新整理網頁後，填的內容會怎樣？（憑印象回答就好）', ['會消失', '會保留', '不確定'])
  choice('你會把照護資訊（例如過敏、藥品）印在卡片上嗎？', ['會，家裡和隨身的都印', '只印在放家裡的那張', '不會', '家裡沒有這個需要'])
  paragraph('為什麼會，或為什麼不會？', '說明考量就好，請不要寫出任何人的病名、用藥或姓名。')

  form.setDescription(form.getDescription().replace('大約 2 分鐘', '大約 4 分鐘，除了第一題都可以跳過'))
  Logger.log('完成，目前共有 ' + form.getItems().length + ' 題。填答連結不變：' + form.getPublishedUrl())
}
