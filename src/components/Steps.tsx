import { useId, useRef, useState } from 'react'
import { t } from '../i18n'
import { ENOUGH_STEP, LAST_STEP, STEP_TITLES, type StepProgress } from '../steps'

interface TimelineProps {
  step: number
  progress: StepProgress[]
  onGo: (step: number) => void
}

/**
 * 進度軸。寬度足夠時橫向顯示全部步驟；窄螢幕只顯示目前步驟與圓點，
 * 按「所有步驟」展開成直向時間軸。兩種樣式共用同一份清單，由 CSS 切換。
 */
export function Timeline({ step, progress, onGo }: TimelineProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const mark = (i: number) => (i === step ? 'current' : progress[i].done ? 'done' : 'todo')
  return (
    <nav
      className="timeline"
      aria-label={t('填寫進度')}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        setOpen(false)
        toggle.current?.focus()
      }}
    >
      <div className="timeline-now">
        <p>
          {t('第 {0} 步，共 {1} 步', step + 1, STEP_TITLES.length)}
        </p>
        <button ref={toggle} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {t('所有步驟')}
        </button>
        <div className="dots" aria-hidden="true">
          {progress.map((p, i) => (
            <span key={i} data-mark={mark(i)}>
              {p.done ? '✓' : i + 1}
            </span>
          ))}
        </div>
        <p className="small">{progress[step].note}</p>
      </div>
      <ol id={id} data-open={open}>
        {STEP_TITLES.map((title, i) => (
          <li key={title} data-mark={mark(i)}>
            <button
              type="button"
              aria-current={i === step ? 'step' : undefined}
              onClick={() => {
                setOpen(false)
                onGo(i)
              }}
            >
              <span className="node" aria-hidden="true">
                {progress[i].done ? '✓' : i + 1}
              </span>
              <span>
                <span className="sr-only">{i + 1}. </span>
                <span className="step-name">{t(title)}</span>
                <span className="small">{progress[i].note}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function StepButtons(props: { step: number; onGo: (step: number) => void; onPreview: () => void }) {
  const { step, onGo, onPreview } = props
  return (
    <div className="step-buttons">
      {step < LAST_STEP && (
        <button type="button" className="primary" onClick={() => onGo(step + 1)}>
          {t('下一步：{0}', t(STEP_TITLES[step + 1]))}
        </button>
      )}
      {step >= ENOUGH_STEP && (
        <button type="button" className={step === LAST_STEP ? 'primary' : undefined} onClick={onPreview}>
          {t('去預覽、列印與下載')}
        </button>
      )}
      {step > 0 && (
        <button type="button" onClick={() => onGo(step - 1)}>
          {t('上一步')}
        </button>
      )}
    </div>
  )
}
