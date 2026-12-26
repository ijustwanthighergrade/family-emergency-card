import { createEmptyData, newCare, newContact, newMember, type CardData } from '../src/model'

/** 以下全部是虛構資料。 */
export function fictional(): CardData {
  const m = { ...newMember(), name: '虛構小安' }
  const c1 = { ...newContact(), name: '虛構阿姨', relation: '阿姨', phone: '+886 2-0000-0000 #123', note: '虛構備註' }
  const c2 = { ...newContact(), name: '虛構鄰居', phone: '0900-000-000', inCompact: false }
  return {
    ...createEmptyData(),
    title: '虛構家庭應變卡',
    confirmedOn: '2026-12-27',
    members: [m],
    contacts: [c2, c1],
    outOfAreaContactId: c1.id,
    primaryPlace: { name: '虛構公園東門', detail: '虛構地標旁' },
    backupPlace: { name: '虛構圖書館', detail: '' },
    lostContactPlan: '先傳訊息給虛構阿姨。\n再到第一地點等。',
    care: [{ ...newCare(), memberId: m.id, allergies: '虛構過敏原', medicines: '虛構藥品' }],
  }
}
