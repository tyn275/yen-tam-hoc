import { IPhoneDateField } from './IPhoneDateField'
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

export function TaskDatePicker({ label, value, min, max, onChange, ...field }: Props) {
  const { dict } = useI18n()
  const [date, time = ''] = value.split('T')
  function update(day: string, clock: string) {
    onChange(day || clock ? day + 'T' + clock : '')
  }

  return <div className="task-date-pair" role="group" aria-label={label}>
    {(['time', 'date'] as const).map(type => {
      const isTime = type === 'time'
      const caption = isTime ? dict.tasks.hour : dict.tasks.date
      const lower = isTime ? (date === min.slice(0,10) ? min.slice(11) : undefined) : min.slice(0,10)
      const upper = isTime ? (date && date === max?.slice(0,10) ? max.slice(11) : undefined) : max?.slice(0,10)
      if (!isTime && /iPhone/.test(navigator.userAgent)) {
        return <IPhoneDateField key={type} {...field} label={label} date={date} time={time} min={min} max={max}
          onSelect={day => update(day, time)} />
      }
      return <label key={type} className="native-date-label">
        <small>{caption}</small>
        <span className="native-date-field">
          <input {...field} name={isTime ? field.name + '-time' : field.name} type={type}
            min={lower} max={upper} value={isTime ? time : date} aria-label={label + ' · ' + caption}
            onClick={event => {
              try { event.currentTarget.showPicker?.() } catch { /* Dùng bộ chọn mặc định của thiết bị. */ }
            }}
            onChange={event => isTime ? update(date, event.target.value) : update(event.target.value, time)} />
          <span aria-hidden="true">{isTime ? time || 'hh:mm' : date ? date.split('-').reverse().join('/') : 'dd/mm/yyyy'}</span>
        </span>
      </label>
    })}
  </div>
}
