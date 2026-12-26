import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Variant } from './cardView'
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog'
import { DataPanel, type SaveState } from './components/DataPanel'
import { Editor } from './components/Editor'
import { OutputControls, Preview } from './components/Preview'
import { StepButtons, Timeline } from './components/Steps'
import { FEEDBACK_URL } from './feedback'
import { createEmptyData, type CardData } from './model'
import { LAST_STEP, stepProgress } from './steps'
import { DRAFT_KEY, loadDraft, removeDraft, saveDraft } from './storage'

const TEXT_SIZES = [
  { label: '標準', percent: 112.5 },
  { label: '大', percent: 131.25 },
  { label: '特大', percent: 150 },
]

interface Nav {
  step: number
  view: 'edit' | 'preview'
}

/** 窄螢幕時預覽面板會蓋住整個畫面；斷點與 app.css 一致 */
const NARROW = '(width < 60rem)'
const useNarrow = () =>
  useSyncExternalStore(
    (notify) => {
      const q = matchMedia(NARROW)
      q.addEventListener('change', notify)
      return () => q.removeEventListener('change', notify)
    },
    () => matchMedia(NARROW).matches,
  )

const START: Nav = { step: 0, view: 'edit' }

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
  const [nav, setNav] = useState<Nav>(START)
  const [variant, setVariant] = useState<Variant>('full')
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [message, setMessage] = useState('')
  const [textSize, setTextSize] = useState(0)
  const { step, view } = nav
  const narrow = useNarrow()
  const previewOpen = view === 'preview'
  const previewToggle = useRef<HTMLButtonElement>(null)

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

  /**
   * 切換步驟或畫面。寫入瀏覽紀錄，讓「返回」回到上一步，而不是離開網站、遺失資料。
   * 紀錄裡只有步驟編號，網址不變，也不含任何填寫內容。
   */
  const go = (next: Nav) => {
    if (next.step !== step || next.view !== view) history.pushState(next, '')
    setNav({ ...next })
  }

  useEffect(() => {
    history.replaceState(START, '')
    const onPop = (e: PopStateEvent) => {
      setRequest(null)
      setNav({ ...START, ...(e.state as Partial<Nav> | null) })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // 切換後把焦點與畫面帶到新內容的標題；第一次載入不搶焦點
  const shown = useRef(nav)
  useEffect(() => {
    const before = shown.current
    if (before === nav) return
    shown.current = nav
    if (before.view !== nav.view && before.step === nav.step) {
      if (nav.view === 'preview') document.getElementById('preview-title')?.focus({ preventScroll: true })
      else previewToggle.current?.focus({ preventScroll: true })
      return
    }
    document.getElementById('step-title')?.focus({ preventScroll: true })
    document.querySelector('.edit-pane')?.scrollIntoView()
  }, [nav])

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

  // 寬螢幕切換步驟時保留已打開的預覽；窄螢幕則收起，才看得到要填的欄位
  const goStep = (n: number) => go({ step: n, view: narrow ? 'edit' : view })

  const clearAll = () => {
    const empty = createEmptyData()
    const result = dropDraft()
    const failed = result.kind === 'off' && result.error
    setSave(failed ? result : { kind: 'off', message: '已清除全部資料。' })
    setData(empty)
    setClean(empty)
    setVariant('full')
    setMessage('已清除全部資料')
    if (!failed) goStep(0)
  }

  // 保存出問題時，在任何一步都要看得到；第 6 步本身已有完整訊息，不重複顯示
  const problem =
    save.kind === 'failed'
      ? '最近的修改沒有存成功。'
      : save.kind === 'off'
        ? (save.error ?? (save.canRemove ? save.message : undefined))
        : undefined
  const showProblem = problem && (step !== LAST_STEP || (previewOpen && narrow))

  const statusText = saving
    ? save.kind === 'failed'
      ? '最近的修改沒有存成功，請匯出備份檔。'
      : '草稿保存在此裝置，沒有上傳。'
    : dirty
      ? '有未保存的內容，重新整理或關閉頁面會遺失。'
      : '內容只留在這個頁面，不會上傳。重新整理後不會保留。'

  // 窄螢幕打開預覽時，後面的內容看不到，也不該被鍵盤或螢幕閱讀器選到
  const covered = narrow && previewOpen
  const closePreview = () => go({ step, view: 'edit' })

  return (
    <div className="app" data-view={view}>
      <header className="no-print" inert={covered}>
        <div className="title-row">
          <h1>
            安心同行<span className="bar">｜</span>
            <span className="sub">家庭應變卡</span>
          </h1>
          {FEEDBACK_URL && (
            <a className="feedback" href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer">
              缺少什麼？填寫意見表單
              <span className="sr-only">（Google 表單，另開新分頁）</span>
            </a>
          )}
        </div>
        <div className="text-size" role="group" aria-label="文字大小">
          <span aria-hidden="true">文字大小</span>
          {TEXT_SIZES.map((s, i) => (
            <button key={s.label} type="button" aria-pressed={textSize === i} onClick={() => setTextSize(i)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="lead">先和家人把電話、集合地點和照護需求寫下來，印成卡片帶在身上。先填前三項就夠用。填好後按「預覽、列印與下載」，選好版本再印出來或存檔。</p>
        <p className="save-line" data-testid="save-line">
          {statusText}
        </p>
        {showProblem && (
          <div role="alert">
            <p className="error">注意：{problem}</p>
            <button type="button" onClick={() => goStep(LAST_STEP)}>
              前往保存與備份
            </button>
          </div>
        )}
      </header>
      <div className="top-bar no-print" inert={covered}>
        <p>
          {previewOpen
            ? '卡片顯示在右側。想專心填寫時，按右邊的「收起預覽」。'
            : '填好後，按右邊的「預覽、列印與下載」按鈕，就能看卡片、選版本、列印或下載。'}
        </p>
        <button
          ref={previewToggle}
          type="button"
          className="preview-toggle"
          aria-expanded={previewOpen}
          aria-controls="preview"
          onClick={() => go({ step, view: previewOpen ? 'edit' : 'preview' })}
        >
          {previewOpen ? '收起預覽' : '預覽、列印與下載'}
        </button>
      </div>
      <main>
        <div className="edit-pane no-print" inert={covered}>
          <Timeline step={step} progress={stepProgress(data, save)} onGo={goStep} />
          {step < LAST_STEP ? (
            <Editor step={step} data={data} update={setData} confirm={setRequest} announce={setMessage} />
          ) : (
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
                goStep(0)
              }}
              onClear={clearAll}
              confirm={setRequest}
            />
          )}
          <StepButtons step={step} onGo={goStep} onPreview={() => go({ step, view: 'preview' })} />
        </div>
        <section
          id="preview"
          className="drawer"
          aria-labelledby="preview-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') closePreview()
          }}
        >
          <div className="drawer-head no-print">
            <h2 id="preview-title" tabIndex={-1}>
              預覽、列印與下載
            </h2>
            <button type="button" onClick={closePreview}>
              關閉
            </button>
            <OutputControls data={data} variant={variant} setVariant={setVariant} announce={setMessage} />
          </div>
          <Preview data={data} variant={variant} update={setData} />
        </section>
      </main>
      <footer className="no-print" inert={covered}>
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
