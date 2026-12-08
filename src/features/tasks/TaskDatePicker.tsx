import { useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n'

interface Props {
  name: string
  label: string
  value: string
  min: string
  max?: string
  onChange: (value: string) => void
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export function TaskDatePicker({ label, value, min, max, onChange, ...field }: Props) {
  const { dict, language } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [month, setMonth] = useState('')
  const [selected, setSelected] = useState('')
  const locale = language === 'ja' ? 'ja-JP' : 'vi-VN'
  const [year, number] = month.split('-').map(Number)
  const monthDate = (offset: number) => new Date(Date.UTC(year, number - 1 + offset, 1))
  const day = selected.slice(0, 10)
  const hour = selected.slice(11, 13)
  const opening = () => {
    const initial = value && value >= min && (!max || value <= max) ? value : min
    setSelected(initial)
    setMonth(initial.slice(0, 7))
    dialog.current?.showModal()
  }
  function choose(candidate: string) {
    setSelected(candidate < min ? min : max && candidate > max ? max : candidate)
  }
  const stamp = value && new Date(value + ':00Z')
  const display = stamp ? new Intl.DateTimeFormat(locale, {dateStyle:'short', timeStyle:'short', timeZone:'UTC', hour12:false}).format(stamp) : '—'
  return <>
    <button type="button" className="date-trigger" {...field} aria-label={label + ' · ' + display} onClick={opening}>{display}</button>
    <dialog className="account-profile task-calendar" ref={dialog} aria-label={label}>
      <strong>{label}</strong>
      {month && <>
        <div className="row-between">
          {[-1, 0, 1].map(offset => {
            const date = monthDate(offset)
            const key = date.toISOString().slice(0,7)
            return offset === 0 ? <strong key={offset}>{date.toLocaleDateString(locale,{month:'long',year:'numeric',timeZone:'UTC'})}</strong> :
              <button type="button" key={offset} aria-label={key} disabled={key < min.slice(0,7) || Boolean(max && key > max.slice(0,7))}
                onClick={() => setMonth(key)}>{offset < 0 ? '‹' : '›'}</button>
          })}
        </div>
        <div className="calendar-grid">
          {Array.from({length:7}, (_,i) => <small key={'w'+i}>{new Date(Date.UTC(2024,0,1+i)).toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</small>)}
          {Array.from({length:(monthDate(0).getUTCDay()+6)%7},(_,i)=><span key={'s'+i}/>)}
          {Array.from({length:new Date(Date.UTC(year,number,0)).getUTCDate()},(_,i)=>{
            const date = month+'-'+pad(i+1)
            return <button type="button" key={date} disabled={date < min.slice(0,10) || Boolean(max && date > max.slice(0,10))}
              aria-pressed={date === day} onClick={()=>choose(date+selected.slice(10))}>{i+1}</button>
          })}
        </div>
        <div className="profile-actions">
          <select aria-label={dict.tasks.hour} value={hour} onChange={e=>choose(day+'T'+e.target.value+selected.slice(13))}>
            {Array.from({length:24},(_,i)=>pad(i)).filter(h=>day+'T'+h+':59' >= min && (!max || day+'T'+h+':00' <= max)).map(h=><option key={h}>{h}</option>)}
          </select>
          <span>:</span>
          <select aria-label={dict.tasks.minute} value={selected.slice(14)} onChange={e=>choose(selected.slice(0,14)+e.target.value)}>
            {Array.from({length:60},(_,i)=>pad(i)).filter(m=>selected.slice(0,14)+m >= min && (!max || selected.slice(0,14)+m <= max)).map(m=><option key={m}>{m}</option>)}
          </select>
        </div>
        <div className="profile-actions">
          {value && <button type="button" onClick={()=>{onChange('');dialog.current?.close()}}>{dict.app.delete}</button>}
          <button type="button" onClick={()=>dialog.current?.close()}>{dict.app.cancel}</button>
          <button type="button" disabled={selected < min || Boolean(max && selected > max)} onClick={()=>{onChange(selected);dialog.current?.close()}}>OK</button>
        </div>
      </>}
    </dialog>
  </>
}
