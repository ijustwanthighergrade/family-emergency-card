import { useId, useRef, useState } from 'react'
import { MAX_FILE_BYTES, parseBackup, serializeBackup } from '../backup'
import { downloadText } from '../exportHtml'
import { careHasContent, contactHasContent, localDate, type CardData } from '../model'
import type { ConfirmRequest } from './ConfirmDialog'
import { CheckField, Panel } from './Fields'

export type SaveState =
  | { kind: 'off'; message?: string; error?: string; canRemove?: boolean }
  | { kind: 'saved'; at: string }
  | { kind: 'failed' }

interface Props {
  data: CardData
  save: SaveState
  setSaving: (on: boolean) => void
  removeStoredDraft: () => void
  onExported: () => void
  onImport: (d: CardData) => void
  onClear: () => void
  confirm: (r: ConfirmRequest) => void
}

export function DataPanel(p: Props) {
  const fileId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')

  const readFile = async (file: File) => {
    setError('')
    if (file.size > MAX_FILE_BYTES) {
      setError('檔案太大（上限 2 MB），這應該不是應變卡的備份檔。現有內容沒有改變。')
      return
    }
    let raw: string
    try {
      raw = await file.text()
    } catch {
      setError('讀不到這個檔案，請再選一次。現有內容沒有改變。')
      return
    }
    const r = parseBackup(raw)
    if (!r.ok) {
      setError(`${r.error}現有內容沒有改變。`)
      return
    }
    const d = r.data
    p.confirm({
      title: '用備份檔取代目前內容？',
      body: `備份檔有 ${d.members.filter((m) => m.name.trim()).length} 位成員、${
        d.contacts.filter(contactHasContent).length
      } 位聯絡人、${d.care.filter(careHasContent).length} 筆照護需求。目前畫面上的內容會全部被取代，無法復原。`,
      confirmLabel: '取代並匯入',
      onConfirm: () => p.onImport(d),
    })
  }

  return (
    <Panel
      title="6. 保存、備份與清除"
      status={p.save.kind === 'saved' ? '已保存草稿' : p.save.kind === 'failed' ? '保存失敗' : '沒有保存草稿'}
      reveal={p.save.kind === 'failed' || (p.save.kind === 'off' && Boolean(p.save.error || p.save.canRemove))}
    >
      <CheckField
        label="在此裝置保存草稿"
        checked={p.save.kind !== 'off'}
        hint="存在這個瀏覽器裡，沒有加密。共用或公用的裝置不建議保存。清除瀏覽器資料後，草稿可能會消失。取消勾選會立即刪除已保存的草稿，畫面上的內容會保留。"
        onChange={p.setSaving}
      />
      <div data-testid="save-status" role="status">
        {p.save.kind === 'saved' && <p>已儲存在此裝置（{p.save.at}）。</p>}
        {p.save.kind === 'off' && p.save.message && <p>{p.save.message}</p>}
      </div>
      {p.save.kind === 'failed' && (
        <p className="error" role="alert">
          錯誤：最近的修改沒有存進此裝置，可能是空間不足或瀏覽器不允許。請改用下方的「匯出備份檔」。
        </p>
      )}
      {p.save.kind === 'off' && p.save.error && (
        <p className="error" role="alert">
          錯誤：{p.save.error}
        </p>
      )}
      {p.save.kind === 'off' && p.save.canRemove && (
        <button type="button" onClick={p.removeStoredDraft}>
          刪除此裝置上的草稿
        </button>
      )}

      <h3>備份檔</h3>
      <p className="hint">
        備份檔（JSON）可以在其他裝置匯入繼續編輯。檔案包含你填寫的全部內容，包括照護需求，而且沒有加密，請自行妥善保管。
      </p>
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            downloadText(`家庭應變卡-備份-${localDate()}.json`, serializeBackup(p.data), 'application/json')
            p.onExported()
          }}
        >
          匯出備份檔
        </button>
      </div>
      <div className="field-block">
        <label htmlFor={fileId}>匯入備份檔</label>
        <input
          ref={input}
          id={fileId}
          type="file"
          accept=".json,application/json"
          aria-describedby={error ? `${fileId}-err` : undefined}
          aria-invalid={error !== ''}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void readFile(f).finally(() => input.current && (input.current.value = ''))
          }}
        />
        {error && (
          <p className="error" id={`${fileId}-err`} role="alert">
            錯誤：{error}
          </p>
        )}
      </div>

      <h3>清除</h3>
      <p className="hint">會清除畫面上的內容與此裝置的草稿。已經下載的檔案和印出的紙本不會被刪除，需要自己處理。</p>
      <button
        type="button"
        className="danger"
        onClick={() =>
          p.confirm({
            title: '清除全部資料？',
            body: '畫面上的內容與此裝置保存的草稿都會刪除，無法復原。已下載或印出的副本不受影響。',
            confirmLabel: '全部清除',
            onConfirm: p.onClear,
          })
        }
      >
        清除全部資料
      </button>
    </Panel>
  )
}
