import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Variant } from './cardView'
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog'
import { DataPanel, type SaveState } from './components/DataPanel'
import { Editor } from './components/Editor'
import { OutputControls, Preview } from './components/Preview'
import { StepButtons, Timeline } from './components/Steps'
import { getLang, LANGS, langTag, pickLang, setLang, t, type Lang } from './i18n'
import { FEEDBACK_URL } from './feedback'
import { createEmptyData, translateDefaults, type CardData } from './model'
import { LAST_STEP, stepProgress } from './steps'
import { DRAFT_KEY, loadDraft, removeDraft, saveDraft } from './storage'

const TEXT_SIZES = [
  { label: '標準', percent: 112.5 },
  { label: '大', percent: 131.25 },
  { label: '特大', percent: 150 },
] as const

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

const timeNow = () => new Date().toLocaleTimeString(langTag(), { hour: '2-digit', minute: '2-digit', hour12: false })

const detectLang = () => pickLang(location.search, navigator.languages)

/** 讓目前這筆瀏覽紀錄的網址對得上畫面語言，重新整理才不會跳回別的語言 */
function keepLangInUrl() {
  if (detectLang() === getLang()) return
  const url = new URL(location.href)
  url.searchParams.set('lang', getLang())
  history.replaceState(history.state, '', url)
}

function initialState(): { data: CardData; save: SaveState } {
  setLang(detectLang())
  const r = loadDraft()
  if (r.status === 'loaded') return { data: translateDefaults(r.data), save: { kind: 'saved' } }
  const data = createEmptyData()
  if (r.status === 'invalid') {
    return {
      data,
      save: {
        kind: 'off',
        error: '此裝置上有一份草稿，但無法讀取。{0}重新勾選保存會覆蓋它。',
        detail: r.error,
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
  const [lang, showLang] = useState(getLang)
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
      keepLangInUrl()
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

  useEffect(() => {
    document.documentElement.lang = langTag()
    document.title = [t('安心同行'), t('家庭應變卡')].join('｜')
  }, [lang])

  /**
   * 切換語言。寫進網址的 ?lang=，重新整理後不會跑掉，也方便分享給同語言的人；
   * 不存進裝置，網址也不含任何填寫內容。
   */
  const changeLang = (next: Lang) => {
    setLang(next)
    showLang(next)
    keepLangInUrl()
    const translated = translateDefaults(data)
    setData(translated)
    if (!dirty) setClean(translated)
    setMessage('')
  }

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
    setMessage(t('已清除全部資料。'))
    if (!failed) goStep(0)
  }

  // 保存出問題時，在任何一步都要看得到；第 6 步本身已有完整訊息，不重複顯示
  const problem =
    save.kind === 'failed'
      ? t('最近的修改沒有存成功。')
      : save.kind === 'off'
        ? save.error
          ? t(save.error, save.detail ?? '')
          : save.canRemove && save.message && t(save.message)
        : undefined
  const showProblem = problem && (step !== LAST_STEP || (previewOpen && narrow))

  const statusText = saving
    ? save.kind === 'failed'
      ? t('最近的修改沒有存成功，請匯出備份檔。')
      : t('草稿保存在此裝置，沒有上傳。')
    : dirty
      ? t('有未保存的內容，重新整理或關閉頁面會遺失。')
      : t('內容只留在這個頁面，不會上傳。重新整理後不會保留。')

  // 窄螢幕打開預覽時，後面的內容看不到，也不該被鍵盤或螢幕閱讀器選到
  const covered = narrow && previewOpen
  const closePreview = () => go({ step, view: 'edit' })

  return (
    <div className="app" data-view={view}>
      <header className="no-print" inert={covered}>
        <div className="title-row">
          <h1>
            {t('安心同行')}
            <span className="bar">｜</span>
            <span className="sub">{t('家庭應變卡')}</span>
          </h1>
          <div className="title-tools">
            <div className="prefs">
              <div className="language">
                <label htmlFor="language">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9" />
                    <ellipse cx="12" cy="12" rx="4" ry="9" />
                    <path d="M3 12h18" />
                  </svg>
                  <span className="sr-only">
                    語言 <span lang="en">Language</span>
                  </span>
                </label>
                <select id="language" value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>
                  {LANGS.map((l) => (
                    <option key={l.code} value={l.code} lang={l.tag}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-size" role="group" aria-label={t('文字大小')}>
                {TEXT_SIZES.map((s, i) => (
                  <button key={s.label} type="button" aria-pressed={textSize === i} onClick={() => setTextSize(i)}>
                    {/* 用大小不同的 A 節省空間；報讀名稱仍是完整文字 */}
                    <span className="sr-only">{t(s.label)}</span>
                    <span aria-hidden="true" style={{ fontSize: `${0.9 + i * 0.25}em` }}>
                      A
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {FEEDBACK_URL && (
              <a className="feedback" href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer">
                {t('缺少什麼？填寫意見表單')}
                <span className="sr-only">{t('（Google 表單，另開新分頁）')}</span>
              </a>
            )}
          </div>
        </div>
        <p className="lead">{t('先和家人把電話、集合地點和照護需求寫下來，印成卡片帶在身上。先填前三項就夠用。填好後按「預覽、列印與下載」，選好版本再印出來或存檔。')}</p>
        <p className="save-line" data-testid="save-line">
          {statusText}
        </p>
        {showProblem && (
          <div role="alert">
            <p className="error">{t('注意：{0}', problem)}</p>
            <button type="button" onClick={() => goStep(LAST_STEP)}>
              {t('前往保存與備份')}
            </button>
          </div>
        )}
      </header>
      <div className="top-bar no-print" inert={covered}>
        <p>
          {previewOpen
            ? t('卡片顯示在右側。想專心填寫時，按右邊的「收起預覽」。')
            : t('填好後，按右邊的「預覽、列印與下載」按鈕，就能看卡片、選版本、列印或下載。')}
        </p>
        <button
          ref={previewToggle}
          type="button"
          className="preview-toggle"
          aria-expanded={previewOpen}
          aria-controls="preview"
          onClick={() => go({ step, view: previewOpen ? 'edit' : 'preview' })}
        >
          {previewOpen ? t('收起預覽') : t('預覽、列印與下載')}
        </button>
      </div>
      <main>
        <div className="edit-pane no-print" inert={covered}>
          <Timeline step={step} progress={stepProgress(data, save)} onGo={goStep} />
          {step < LAST_STEP ? (
            <Editor step={step} data={data} update={setData} confirm={setRequest} announce={setMessage} />
          ) : (
            <DataPanel
              key={lang}
              data={data}
              save={save}
              setSaving={setSaving}
              removeStoredDraft={() => setSave(dropDraft())}
              onExported={() => {
                setClean(data)
                setMessage(t('已交給瀏覽器下載備份檔'))
              }}
              onImport={(d) => {
                const translated = translateDefaults(d)
                setData(translated)
                setClean(translated)
                setMessage(t('備份檔已匯入'))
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
              {t('預覽、列印與下載')}
            </h2>
            <button type="button" onClick={closePreview}>
              {t('關閉')}
            </button>
            <OutputControls data={data} variant={variant} setVariant={setVariant} announce={setMessage} />
          </div>
          <Preview data={data} variant={variant} update={setData} />
        </section>
      </main>
      <footer className="no-print" inert={covered}>
        <p>
          {t('這是家庭計畫整理工具，不是官方警報、救援派遣或醫療服務。遇到緊急狀況，請依現場安全狀況與官方指示行動。')}
        </p>
      </footer>
      <p className="sr-only" role="status" data-testid="live">
        {message}
      </p>
      {request && <ConfirmDialog request={request} onClose={() => setRequest(null)} />}
    </div>
  )
}
