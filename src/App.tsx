import { useCallback, useEffect, useRef, useState } from 'react'
import type { Variant } from './cardView'
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog'
import { DataPanel, type SaveState } from './components/DataPanel'
import { Editor } from './components/Editor'
import { Preview } from './components/Preview'
import { createEmptyData, type CardData } from './model'
import { DRAFT_KEY, loadDraft, removeDraft, saveDraft } from './storage'

const TEXT_SIZES = [
  { label: '標準', percent: 112.5 },
  { label: '大', percent: 131.25 },
  { label: '特大', percent: 150 },
]

const timeNow = () => new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })

function initialState(): { data: CardData; save: SaveState } {
  const r = loadDraft()
  if (r.status === 'loaded') return { data: r.data, save: { kind: 'saved', at: '先前保存' } }
  const data = createEmptyData()
  if (r.status === 'invalid') {
    return {
      data,
      save: {
        kind: 'off',
        error: `此裝置上有一份草稿，但無法讀取。${r.error}重新勾選保存會覆蓋它。`,
        canRemove: true,
      },
    }
  }
  return { data, save: { kind: 'off' } }
}

export function App() {
  const [init] = useState(initialState)
  const [data, setData] = useState(init.data)
  const [save, setSave] = useState<SaveState>(init.save)
  /** 最近一次已保存、已匯出或剛清空的內容；與目前內容不同就代表有未保存變更 */
  const [clean, setClean] = useState<CardData | null>(init.data)
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [variant, setVariant] = useState<Variant>('full')
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [message, setMessage] = useState('')
  const [textSize, setTextSize] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  const saving = save.kind !== 'off'
  const dirty = data !== clean

  const persist = useCallback((d: CardData): boolean => {
    const ok = saveDraft(d)
    if (ok) setClean(d)
    return ok
  }, [])

  // 已啟用保存時，每次內容變更都寫入；init.data 是剛讀出來的，不需要再寫一次
  const lastWritten = useRef<CardData>(init.data)
  useEffect(() => {
    if (!saving || lastWritten.current === data) return
    lastWritten.current = data
    setSave(persist(data) ? { kind: 'saved', at: timeNow() } : { kind: 'failed' })
  }, [data, saving, persist])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // 只改根字級：畫面單位都是 rem，列印用 pt，所以紙本大小不受影響
  useEffect(() => {
    document.documentElement.style.fontSize = `${TEXT_SIZES[textSize].percent}%`
  }, [textSize])

  // 另一個分頁改動或刪除草稿時，這個分頁停止保存，避免互相覆蓋或把已清除的資料寫回去
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== DRAFT_KEY) return
      setSave((s) =>
        s.kind === 'off'
          ? s
          : {
              kind: 'off',
              message: '另一個分頁更動了此裝置的草稿，這個分頁已停止保存。重新勾選會用這裡的內容覆蓋。',
              canRemove: e.newValue !== null,
            },
      )
      setClean(null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const dropDraft = (): SaveState =>
    removeDraft()
      ? { kind: 'off', message: '此裝置上的草稿已刪除，畫面內容仍保留。' }
      : { kind: 'off', error: '無法確認草稿已刪除，請到瀏覽器設定清除這個網站的資料。', canRemove: true }

  const setSaving = (on: boolean) => {
    if (!on) {
      setSave(dropDraft())
      setClean(null)
      return
    }
    lastWritten.current = data
    setSave(
      persist(data)
        ? { kind: 'saved', at: timeNow() }
        : { kind: 'off', error: '瀏覽器不允許保存或空間不足，草稿沒有存下來。請改用「匯出備份檔」。' },
    )
  }

  const clearAll = () => {
    const empty = createEmptyData()
    const result = dropDraft()
    setSave(result.kind === 'off' && result.error ? result : { kind: 'off', message: '已清除全部資料。' })
    setData(empty)
    setClean(empty)
    setVariant('full')
    setMessage('已清除全部資料')
    heading.current?.focus()
    window.scrollTo(0, 0)
  }

  const statusText = saving
    ? save.kind === 'failed'
      ? '最近的修改沒有存成功，請匯出備份檔。'
      : '草稿保存在此裝置，沒有上傳。'
    : dirty
      ? '有未保存的內容，重新整理或關閉頁面會遺失。'
      : '內容只留在這個頁面，不會上傳。重新整理後不會保留。'

  return (
    <div className="app" data-view={view}>
      <header className="no-print">
        <h1 ref={heading} tabIndex={-1}>
          安心同行<span className="bar">｜</span>
          <span className="sub">家庭應變卡</span>
        </h1>
        <div className="text-size" role="group" aria-label="文字大小">
          <span aria-hidden="true">文字大小</span>
          {TEXT_SIZES.map((s, i) => (
            <button key={s.label} type="button" aria-pressed={textSize === i} onClick={() => setTextSize(i)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="lead">先和家人把電話、集合地點和照護需求寫下來，印成卡片帶在身上。先填前三項就夠用。</p>
        <p className="save-line" data-testid="save-line">
          {statusText}
        </p>
      </header>
      <nav className="tabs no-print" aria-label="切換畫面">
        {(['edit', 'preview'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v)
              window.scrollTo(0, 0)
            }}
          >
            {v === 'edit' ? '編輯' : '預覽與列印'}
          </button>
        ))}
      </nav>
      <main>
        <div className="edit-pane no-print">
          <Editor data={data} update={setData} confirm={setRequest} announce={setMessage} />
          <DataPanel
            data={data}
            save={save}
            setSaving={setSaving}
            removeStoredDraft={() => setSave(dropDraft())}
            onExported={() => {
              setClean(data)
              setMessage('已交給瀏覽器下載備份檔')
            }}
            onImport={(d) => {
              setData(d)
              setClean(d)
              setMessage('備份檔已匯入')
              heading.current?.focus()
              window.scrollTo(0, 0)
            }}
            onClear={clearAll}
            confirm={setRequest}
          />
        </div>
        <div className="preview-pane">
          <Preview data={data} variant={variant} setVariant={setVariant} update={setData} announce={setMessage} />
        </div>
      </main>
      <footer className="no-print">
        <p>
          這是家庭計畫整理工具，不是官方警報、救援派遣或醫療服務。遇到緊急狀況，請依現場安全狀況與官方指示行動。
        </p>
      </footer>
      <p className="sr-only" role="status" data-testid="live">
        {message}
      </p>
      {request && <ConfirmDialog request={request} onClose={() => setRequest(null)} />}
    </div>
  )
}
