import { RequiredMark } from '../../components/RequiredMark'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import { toVietnamDateTimeLocalValue, formatIsoDate, formatWeekdayShort } from '../../lib/i18n/format'
import {
  listReminderRules, listSavedChannels, rememberChannel,
  createReminderRules,
  importTimetableRules,
  updateReminderRules,
  type ReminderRule,
  type RepeatMode,
} from './reminders'
import { parseQldtTimetable, timetableCalendar, weekMonday, shiftDate, formatStudyWeeks, type ParsedTimetableRule } from './timetableParser'

import { enableDevicePush, inspectDevicePushStatus, isIosWithoutStandalone, type PushUiStatus } from './pushNotifications'

interface ReminderDraft {
  userId: string
  channels: string[]
  content: string
  starts: string
  ends: string
  mode: RepeatMode | 'timetable'
  weekdays: number[]
  times: string[]
  pasteCollapsed: boolean
  currentWeek: string
  timetableText: string
  deselected: string[]
}

const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

function timetableKey(rule: ParsedTimetableRule) {
  return `${rule.weeks}__${rule.content}__${rule.remindAt}__${rule.weekdays.join(',')}`
}

function matchesExistingTimetableRule(
  existing: ReminderRule,
  parsed: ParsedTimetableRule,
  studyWeeks: string[] | null,
) {
  if (!existing.enabled || existing.repeat_mode !== 'weekly') return false
  const existingChannels = existing.channels ?? [existing.channel]
  if (existingChannels.length !== 1 || existingChannels[0] !== 'Teams') return false
  if (existing.remind_at.slice(0, 5) !== parsed.remindAt) return false
  if ((existing.content ?? '') !== parsed.content) return false
  if (existing.study_weeks?.join() !== studyWeeks?.join()) return false
  if (!studyWeeks && existing.ends_on) return false
  const existingDays = [...existing.weekdays].sort((a, b) => a - b).join(',')
  const parsedDays = [...parsed.weekdays].sort((a, b) => a - b).join(',')
  return existingDays === parsedDays
}

export function ReminderForm({
  userId,
  initialRule,
  onSaved,
  onCancel,
}: {
  userId: string
  initialRule: ReminderRule | null
  onSaved: (savedRules: ReminderRule[]) => void
  onCancel: () => void
}) {
  const { dict, language } = useI18n()
  const [restored] = useState<ReminderDraft | undefined>(() => {
    const saved = window.history.state?.reminderDraft
    return !initialRule && saved?.userId === userId ? saved : undefined
  })
  const pushDialog = useRef<HTMLDialogElement>(null)
  const [pushStatus, setPushStatus] = useState<PushUiStatus | 'error'>('disabled')
  const [keepDraft, setKeepDraft] = useState(Boolean(restored))
  const isEditing = Boolean(initialRule)
  const [channels, setChannels] = useState<string[]>(restored?.channels ?? initialRule?.channels ?? [initialRule?.channel ?? 'Teams'])
  const [draft, setDraft] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [saved,setSaved] = useState<string[]>([])
  const [adding,setAdding] = useState(false)
  const [addError,setAddError] = useState(false)
  useEffect(() => {
    let active = true
    listSavedChannels(userId).then(names => {
      if (active) setSaved(current => [...new Set([...names,...current])])
    }).catch(() => { if (active) setError('channelLoadError') })
    return () => {active=false}
  },[userId])

  async function addChannel(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim() || adding) return
    setAdding(true)
    setAddError(false)
    try {
      const known = ['Teams','Slack',...saved,...channels].find(item => item.toLowerCase() === draft.trim().toLowerCase())
      const name = known ?? await rememberChannel(draft.trim())
      setSaved(current => [...new Set([...current,name])])
      setChannels(current => [...new Set([...current,name])])
      setError('')
      dialog.current?.close()
    } catch { setAddError(true) }
    finally { setAdding(false) }
  }
  const [content, setContent] = useState(restored?.content ?? initialRule?.content ?? '')
  const vietnamToday = () => toVietnamDateTimeLocalValue(new Date()).slice(0,10)
  const [today, setToday] = useState(vietnamToday)
  const [starts, setStarts] = useState(restored?.starts ?? (initialRule ? initialRule.starts_on ?? '' : today))
  const [ends, setEnds] = useState(restored?.ends ?? initialRule?.ends_on ?? '')
  function selectDate(field: 'start' | 'end', value: string) {
    const current = vietnamToday()
    setToday(current)
    const preservedPast =
      field === 'start'
        ? Boolean(initialRule?.starts_on && value === initialRule.starts_on)
        : Boolean(initialRule?.ends_on && value === initialRule.ends_on)

    if (value && !preservedPast && value < current) {
      setError('pastStartDate')
      return
    }
    if (field === 'end' && value && (!starts || value < starts)) {
      setError('invalidRange')
      return
    }
    if (field === 'start') {
      setStarts(value)
      if (ends && (!value || ends < value)) {
        setError('invalidRange')
      } else {
        setError('')
      }
    } else {
      setEnds(value)
      setError('')
    }
  }
  const [mode, setMode] = useState<RepeatMode | 'timetable'>(restored?.mode ?? initialRule?.repeat_mode ?? 'daily')
  const [weekdays, setWeekdays] = useState<number[]>(restored?.weekdays ?? initialRule?.weekdays ?? [])
  const [times, setTimes] = useState<string[]>(
    restored?.times ?? (initialRule ? [initialRule.remind_at.slice(0, 5)] : ['20:00']),
  )
  const [pasteCollapsed, setPasteCollapsed] = useState(restored?.pasteCollapsed ?? false)
  const [currentWeek, setCurrentWeek] = useState(restored?.currentWeek ?? '')
  const week = Number(currentWeek)
  const blankWeek = currentWeek.trim() === ''
  const validWeek = /^\d+$/.test(currentWeek) && week >= 1 && week <= 53
  const monday = weekMonday(today)
  const [timetableText, setTimetableText] = useState(restored?.timetableText ?? '')
  const [deselectedTkb, setDeselectedTkb] = useState<Set<string>>(() => new Set(restored?.deselected))
  const [existingRules, setExistingRules] = useState<ReminderRule[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'invalidRange' | 'pastStartDate' | 'channelLoadError' | 'pickChannel' | 'validationPickTime' | 'validationUniqueTimes' | 'validationPickDay' | 'duplicateRule' | 'timetablePickOne' | 'saveFailed' | ''>('')

  useEffect(() => {
    if (isEditing || mode !== 'timetable' || existingRules !== null) return
    let active = true
    listReminderRules(userId)
      .then(rules => {
        if (active) setExistingRules(rules)
      })
      .catch(() => {
        /* Vẫn cho phép phân tích và lưu; nếu trùng DB sẽ báo qua mã lỗi 23505. */
      })
    return () => {
      active = false
    }
  }, [isEditing, mode, existingRules, userId])

  const parsedTimetable = useMemo(
    () => (mode === 'timetable' ? parseQldtTimetable(timetableText, 15, !blankWeek) : { rules: [], skippedCourses: [] }),
    [mode, timetableText, blankWeek],
  )

  const timetablePreview = useMemo(() => {
    const knownRules = existingRules ?? []
    return [...parsedTimetable.rules].sort((a, b) => a.weekdays[0] - b.weekdays[0] || a.classTime.localeCompare(b.classTime)).map(rule => {
      const key = timetableKey(rule)
      const calendar = validWeek ? timetableCalendar(rule, monday, week) : { studyWeeks: null, endsOn: null }
      const expired = calendar.endsOn !== null && Date.parse(calendar.endsOn + 'T' + rule.remindAt + ':00+07:00') <= Date.now()
      const duplicate = knownRules.some(existing => matchesExistingTimetableRule(existing, rule, calendar.studyWeeks))
      return {
        key,
        rule: { ...rule, ...calendar },
        expired,
        duplicate,
        selected: (blankWeek || validWeek) && !expired && !duplicate && !deselectedTkb.has(key),
      }
    })
  }, [parsedTimetable.rules, existingRules, monday, week, validWeek, blankWeek, deselectedTkb])

  const selectedTimetableRules = timetablePreview.filter(item => item.selected).map(item => item.rule)

  function toggleTimetableItem(key: string) {
    setError('')
    setDeselectedTkb(current => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleWeekday(day: number) {
    setError('')
    setWeekdays(current =>
      current.includes(day) ? current.filter(item => item !== day) : [...current, day],
    )
  }

  useEffect(() => {
    if (!keepDraft) return
    const reminderDraft: ReminderDraft = { userId, channels, content, starts, ends, mode, weekdays, times, pasteCollapsed, currentWeek, timetableText, deselected: [...deselectedTkb] }
    try {
      window.history.replaceState({ ...window.history.state, reminderDraft }, '')
    } catch { /* Giữ bản nháp trong form nếu trình duyệt giới hạn dung lượng. */ }
  }, [keepDraft, userId, channels, content, starts, ends, mode, weekdays, times, pasteCollapsed, currentWeek, timetableText, deselectedTkb])

  function clearReminderDraft() {
    if (window.history.state?.reminderDraft) window.history.replaceState({ ...window.history.state, reminderDraft: null }, '')
  }

  async function canCreateReminder() {
    let status: PushUiStatus | 'error'
    try { status = await inspectDevicePushStatus() } catch { status = 'error' }
    if (status === 'enabled') return true
    setKeepDraft(true)
    setPushStatus(status)
    pushDialog.current?.showModal()
    return false
  }

  async function enableNotifications() {
    setBusy(true)
    try {
      const status = await enableDevicePush(language)
      setPushStatus(status)
      if (status === 'enabled') pushDialog.current?.close()
    } catch { setPushStatus('error') }
    finally { setBusy(false) }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    if (mode === 'timetable') {
      if (selectedTimetableRules.length === 0) {
        setError('timetablePickOne')
        return
      }
      setBusy(true)
      setError('')
      try {
        if (!(await canCreateReminder())) return
        const importDate = vietnamToday()
        const created = await importTimetableRules(selectedTimetableRules, importDate)
        clearReminderDraft()
        onSaved(created)
      } catch (err) {
        setError(err && typeof err === 'object' && 'code' in err && err.code === '23505'
          ? 'duplicateRule' : 'saveFailed')
      } finally {
        setBusy(false)
      }
      return
    }

    if (ends && (!starts || ends < starts)) return setError('invalidRange')
    const details = { content: content.trim() || null, starts_on: starts || null, ends_on: ends || null }
    const selected = channels
    if (!selected.length) {
      setError('pickChannel')
      return
    }
    const cleanedTimes = times.map(item => item.trim()).filter(Boolean)
    if (!cleanedTimes.length) {
      setError('validationPickTime')
      return
    }
    if (new Set(cleanedTimes).size !== cleanedTimes.length) {
      setError('validationUniqueTimes')
      return
    }
    if (mode === 'weekly' && !weekdays.length) {
      setError('validationPickDay')
      return
    }

    setBusy(true)
    setError('')
    try {
      if (!isEditing && !(await canCreateReminder())) return
      const existing = await listReminderRules(userId)
      const selectedDays = [...weekdays].sort((a, b) => a - b).join(',')
      if (existing.some(rule => rule.id !== initialRule?.id && rule.enabled && (rule.channels ?? [rule.channel]).length === selected.length && (rule.channels ?? [rule.channel]).every(c => selected.includes(c))
        && rule.content === details.content && rule.starts_on === details.starts_on && rule.ends_on === details.ends_on
        && rule.repeat_mode === mode && cleanedTimes.includes(rule.remind_at.slice(0,5))
        && (mode === 'daily' || [...rule.weekdays].sort((a, b) => a - b).join(',') === selectedDays))) {
        setError('duplicateRule')
        return
      }
      if (initialRule) {
        const updated = await updateReminderRules(
          initialRule.id,
          selected,
          mode,
          weekdays,
          cleanedTimes[0], details,
        )
        onSaved(updated)
      } else {
        const created = await createReminderRules(selected, mode, weekdays, cleanedTimes, details)
        clearReminderDraft()
        onSaved(created)
      }
    } catch (err) {
      setError(err && typeof err === 'object' && 'code' in err && err.code === '23505'
        ? 'duplicateRule' : 'saveFailed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <><form className="stack" onSubmit={handleSubmit}>
      <h1>{isEditing ? dict.reminders.editTitle : dict.reminders.createTitle}</h1>

      <Card className="stack">
        <fieldset className="field-group">
          <legend className="field-legend"><span>{dict.reminders.repeatLabel}<RequiredMark /></span></legend>
          <div className="repeat-mode-options">
            <Button
              variant="chip"
              active={mode === 'daily'}
              onClick={() => {
                setMode('daily')
                setError('')
              }}
            >
              {dict.reminders.daily}
            </Button>
            <Button
              variant="chip"
              active={mode === 'weekly'}
              onClick={() => {
                setMode('weekly')
                setError('')
              }}
            >
              {dict.reminders.weekly}
            </Button>
            {!isEditing && (
              <Button
                variant="chip"
                active={mode === 'timetable'}
                onClick={() => {
                  setMode('timetable')
                  setError('')
                }}
              >
                {dict.reminders.timetableMode}
              </Button>
            )}
          </div>
        </fieldset>

        {mode !== 'timetable' && (
          <>
            <fieldset className="field-group">
              <legend className="field-legend"><span>{dict.reminders.channelLabel}<RequiredMark /></span></legend>
              <div className="row-wrap">
                {Array.from(new Set(['Teams','Slack',...saved,...channels])).map(item => (
                  <Button
                    key={item}
                    variant="chip"
                    active={channels.includes(item)}
                    onClick={() => {
                      setChannels(current => current.includes(item) ? current.filter(c => c !== item) : [...current,item])
                      setError('')
                    }}
                  >
                    {item}
                  </Button>
                ))}
                <Button variant="chip" className="add-channel-chip" onClick={() => {
                  setDraft(''); setAddError(false); dialog.current?.showModal()
                }}>＋ {dict.reminders.addChannel}</Button>
              </div>
            </fieldset>

            <label className="field-label">{dict.reminders.contentLabel}
              <input maxLength={300} value={content} onChange={e => setContent(e.target.value)} />
            </label>
            <fieldset className="field-group">
              <legend className="field-legend"><span>{dict.reminders.timeLabel}<RequiredMark /></span></legend>
              <div className="stack-sm">
                {times.map((time, index) => (
                  <div className="time-row" key={index}>
                    <label className="field-label clock-field"><span>{dict.reminders.hourMinute} ◷</span>
                    <input
                      required
                      type="time"
                      value={time}
                      aria-label={`${dict.reminders.timeSingleLabel} ${index + 1}`}
                      onChange={event => {
                        setError('')
                        setTimes(current =>
                          current.map((value, idx) => (idx === index ? event.target.value : value)),
                        )
                      }}
                    />
                    </label>
                    {!isEditing && index > 0 && (
                      <button
                        type="button"
                        className="icon-circle-btn"
                        aria-label={dict.reminders.removeTime}
                        onClick={() => setTimes(current => current.filter((_, idx) => idx !== index))}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {!isEditing && times.length < 3 && (
                <div>
                  <Button
                    variant="chip"
                    onClick={() => {
                      setError('')
                      setTimes(current => [...current, '12:00'])
                    }}
                  >
                    {dict.reminders.addTime}
                  </Button>
                </div>
              )}
            </fieldset>
          </>
        )}

        {mode === 'weekly' && (
          <fieldset className="field-group">
            <legend className="field-legend"><span>{dict.reminders.weekdaysLabel}<RequiredMark /></span></legend>
            <div className="weekday-grid">
              {ISO_WEEKDAYS.map(day => (
                <Button
                  key={day}
                  variant="chip"
                  active={weekdays.includes(day)}
                  onClick={() => toggleWeekday(day)}
                >
                  {formatWeekdayShort(day, dict)}
                </Button>
              ))}
            </div>
          </fieldset>
        )}

        {mode === 'timetable' ? (
          <section className="stack-sm timetable-import">
            <p style={{ fontSize: '0.86rem' }}>{dict.reminders.timetableHint}</p>
            {pasteCollapsed ? <Button variant="chip" onClick={() => setPasteCollapsed(false)}>{dict.reminders.editPaste}</Button> : <label className="field-label"><span>{dict.reminders.pasteLabel}<RequiredMark /></span><textarea
              rows={3}
              onPaste={event => {
                const target = event.currentTarget
                const next = target.value.slice(0, target.selectionStart) + event.clipboardData.getData('text/plain') + target.value.slice(target.selectionEnd)
                if (parseQldtTimetable(next).rules.length) {
                  event.preventDefault()
                  setTimetableText(next)
                  setDeselectedTkb(new Set())
                  setError('')
                  setPasteCollapsed(true)
                }
              }}
              value={timetableText}
              placeholder={dict.reminders.timetablePlaceholder}
              onChange={event => {
                setTimetableText(event.target.value)
                setDeselectedTkb(new Set())
                setError('')
              }}
            /></label>}

            {timetableText.trim().length > 0 && timetablePreview.length === 0 && (
              <InlineAlert tone="warning">{dict.reminders.timetableEmpty}</InlineAlert>
            )}

            <label className="field-label"><span>{dict.reminders.currentWeek}</span>
              <input type="text" inputMode="numeric" aria-invalid={!blankWeek && !validWeek} aria-describedby="study-week-hint" value={currentWeek} onChange={e => setCurrentWeek(e.target.value)} />
            </label>
            {blankWeek && <small id="study-week-hint">{dict.reminders.noWeekHint}</small>}
            {!blankWeek && !validWeek && <small id="study-week-hint" role="alert">{dict.reminders.invalidWeek}</small>}
            {validWeek && <small id="study-week-hint">{dict.reminders.weekLabel} {week} · {formatIsoDate(monday, language)} – {formatIsoDate(shiftDate(monday, 6), language)}</small>}
            {timetablePreview.length > 0 && (
              <div className="stack-sm">
                <strong style={{ fontSize: '0.88rem' }}>
                  {dict.reminders.timetablePreviewTitle(timetablePreview.length)}
                </strong>
                <div className="timetable-preview-list">
                  {timetablePreview.map(({ key, rule, duplicate, expired, selected }) => (
                    <label
                      key={key}
                      className={`timetable-preview-item ${duplicate ? 'is-duplicate' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={(!blankWeek && !validWeek) || expired || duplicate || busy}
                        onChange={() => toggleTimetableItem(key)}
                      />
                      <span className="timetable-preview-body">
                        <strong>{rule.content.replace(/ \([^)]+\)$/, '')} <small className="tag tag-neutral">{rule.content.match(/ \(([^)]+)\)$/)?.[1]}</small></strong>
                        <span className="timetable-preview-meta">
                          {rule.weekdays.map(day => formatWeekdayShort(day, dict)).join(' · ')} ·{' '}
                          {dict.reminders.lessonTime} {rule.classTime} · {dict.reminders.notifyTime} <b>{rule.remindAt}</b>
                        </span>
                        {rule.endsOn && <small>{dict.reminders.weekLabel} {formatStudyWeeks(rule.weeks)} · {dict.reminders.lastReminder} {formatIsoDate(rule.endsOn, language)}</small>}
                        {expired && <small>{dict.reminders.classEnded}</small>}
                        {duplicate && (
                          <span className="tag tag-neutral" style={{ alignSelf: 'flex-start' }}>
                            {dict.reminders.timetableAlreadyExists}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {parsedTimetable.skippedCourses.length > 0 && (
              <InlineAlert tone="info">
                {dict.reminders.timetableSkipped(parsedTimetable.skippedCourses.join(', '))}
              </InlineAlert>
            )}
            {validWeek && /Thay đổi\s*:/iu.test(timetableText.normalize('NFC')) && <small>{dict.reminders.weeklyNote}</small>}
          </section>
        ) : (
          <>
            <label className="field-label"><span>{dict.reminders.startDate}{(!initialRule || Boolean(ends)) && <RequiredMark />}</span>
              <input type="date" min={starts && starts === initialRule?.starts_on && starts < today ? undefined : today} onFocus={() => setToday(vietnamToday())} required={!initialRule || Boolean(ends)} value={starts} onChange={e => selectDate('start', e.target.value)} />
            </label>
            <label className="field-label">{dict.reminders.endDate}
              <input type="date" min={ends && ends === initialRule?.ends_on && ends < today ? starts || undefined : starts > today ? starts : today} onFocus={() => setToday(vietnamToday())} value={ends} onChange={e => selectDate('end', e.target.value)} />
            </label>
          </>
        )}
      </Card>

      {error && <InlineAlert tone="error">{dict.reminders[error]}</InlineAlert>}

      <Button type="submit" variant="primary" fullWidth busy={busy} disabled={mode === 'timetable' && !selectedTimetableRules.length}>
        {mode === 'timetable' ? dict.reminders.createSelected(selectedTimetableRules.length) : dict.reminders.saveRule}
      </Button>
      <Button variant="link" fullWidth disabled={busy} onClick={() => { clearReminderDraft(); onCancel() }}>
        {dict.app.cancel}
      </Button>
    </form>
    <dialog className="account-profile" ref={pushDialog} aria-labelledby="reminder-push-title">
      <div className="stack">
        <h2 id="reminder-push-title">{dict.reminders.reminderPushPrompt}</h2>
        {isIosWithoutStandalone() ? <p>{dict.app.installHintIos}</p> :
          pushStatus === 'denied' ? <p>{dict.reminders.pushDenied}</p> :
          pushStatus === 'unsupported' ? <p>{dict.reminders.pushUnsupported}</p> :
          pushStatus === 'missing_key' ? <p>{dict.reminders.pushMissingKey}</p> :
          <Button variant="primary" busy={busy} onClick={enableNotifications}>{dict.reminders.enablePush}</Button>}
        {pushStatus === 'error' && <InlineAlert tone="error">{dict.account.pushError}</InlineAlert>}
        <Button variant="secondary" disabled={busy} onClick={() => pushDialog.current?.close()}>{dict.app.back}</Button>
      </div>
    </dialog>
    <dialog className="account-profile" ref={dialog} aria-labelledby="add-channel-title" onCancel={e => {if(adding)e.preventDefault()}}>
      <form className="stack-sm" onSubmit={addChannel}>
        <h2 id="add-channel-title">{dict.reminders.addChannel}</h2>
        <label className="field-label"><span>{dict.reminders.customChannel}<RequiredMark /></span>
          <input autoFocus required maxLength={80} value={draft} onChange={e => setDraft(e.target.value)} />
        </label>
        {addError && <InlineAlert tone="error">{dict.reminders.channelSaveError}</InlineAlert>}
        <div className="profile-actions">
          <Button variant="secondary" disabled={adding} onClick={() => dialog.current?.close()}>{dict.app.cancel}</Button>
          <Button variant="primary" type="submit" disabled={!draft.trim()} busy={adding}>{dict.reminders.addChannel}</Button>
        </div>
      </form>
    </dialog></>
  )
}
