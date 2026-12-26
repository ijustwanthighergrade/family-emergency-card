import { useEffect, useRef } from 'react'
import { t } from '../i18n'

export interface ConfirmRequest {
  title: string
  body: string
  confirmLabel: string
  onConfirm: () => void
}

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby="confirm-title" aria-describedby="confirm-body" onClose={onClose}>
      <h2 id="confirm-title">{request.title}</h2>
      <p id="confirm-body">{request.body}</p>
      <div className="actions">
        {/* 取消放前面：對話框開啟時的預設焦點落在安全的選項 */}
        <button type="button" onClick={() => ref.current?.close()}>
          {t('取消')}
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => {
            // 先關閉（瀏覽器會把焦點還給原按鈕），再執行動作，讓動作可以自行安排焦點
            ref.current?.close()
            request.onConfirm()
          }}
        >
          {request.confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
