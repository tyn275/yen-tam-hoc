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
  const [date, time] = value.split('T')
  const display = time ? time + ' ' + date.split('-').reverse().join('/') : 'hh:mm dd/mm/yyyy'

  return <label className="native-date-label">
    <small>{dict.tasks.hour}</small>
    <span className="native-date-field">
      <input {...field} type="datetime-local" step={60} min={min} max={max} value={value}
        aria-label={label}
        onClick={event => {
          try { event.currentTarget.showPicker?.() } catch { /* Dùng thao tác mở mặc định của thiết bị. */ }
        }}
        onChange={event => onChange(event.currentTarget.value)} />
      <span aria-hidden="true">{display}</span>
    </span>
  </label>
}
