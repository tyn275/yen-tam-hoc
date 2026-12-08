import { useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n'

interface Props {
  name: string
  label: string
  date: string
  time: string
  min: string
  max?: string
  onSelect: (date: string) => void
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

function shiftDay(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0,10)
}

export function IPhoneDateField({ label, date, time, min, max, onSelect, ...field }: Props) {
  const { dict, language } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const earliest = shiftDay(min.slice(0,10), time && time < min.slice(11) ? 1 : 0)
  const latest = max && shiftDay(max.slice(0,10), time && time > max.slice(11) ? -1 : 0)
  const [year, setYear] = useState('')
  const [month, setMonth] = useState(1)
  const stamp = year.padStart(4,'0') + '-' + String(month).padStart(2,'0')
  const validYear = /^\d{4}$/.test(year) && year >= earliest.slice(0,4) && (!latest || year <= latest.slice(0,4))
  const first = new Date(stamp + '-01T00:00:00Z')
  const days = validYear ? new Date(Date.UTC(Number(year), month, 0)).getUTCDate() : 0
  function open() {
    const start = date && date >= earliest && (!latest || date <= latest) ? date : earliest
    setYear(start.slice(0,4))
    setMonth(Number(start.slice(5,7)))
    dialog.current?.showModal()
  }
  function select(day: string) {
    onSelect(day)
    dialog.current?.close()
  }
  return <div className="native-date-label">
    <small>{dict.tasks.date}</small>
    <button type="button" {...field} className="iphone-date-trigger" aria-haspopup="dialog"
      aria-label={label + ' · ' + dict.tasks.date} onClick={open}>
      {date ? date.split('-').reverse().join('/') : 'dd/mm/yyyy'}
    </button>
    <dialog ref={dialog} className="account-profile iphone-calendar" aria-label={label}>
      <strong>{label}</strong>
      <div className="calendar-period">
        <label>{dict.tasks.month}<select value={month} onChange={e=>setMonth(Number(e.target.value))}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
        </select></label>
        <label>{dict.tasks.year}<input inputMode="numeric" maxLength={4} value={year}
          onFocus={e=>e.target.select()} onChange={e=>setYear(e.target.value.replace(/\D/g,''))} /></label>
      </div>
      <div className="iphone-days">
        {Array.from({length:7},(_,i)=><small key={'w'+i}>{new Date(Date.UTC(2024,0,i+1)).toLocaleDateString(language,{weekday:'narrow',timeZone:'UTC'})}</small>)}
        {validYear && Array.from({length:(first.getUTCDay()+6)%7},(_,i)=><span key={'s'+i} />)}
        {Array.from({length:days},(_,i)=>{
          const day = stamp + '-' + String(i+1).padStart(2,'0')
          return <button key={day} type="button" aria-label={day} disabled={day < earliest || Boolean(latest && day > latest)}
            aria-pressed={date === day} onClick={()=>select(day)}>{i+1}</button>
        })}
      </div>
      <div className="profile-actions">
        {date && <button className="btn btn-link" type="button" onClick={()=>select('')}>{dict.app.delete}</button>}
        <button className="btn btn-secondary" type="button" onClick={()=>dialog.current?.close()}>{dict.app.cancel}</button>
      </div>
    </dialog>
  </div>
}
