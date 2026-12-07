import { useI18n } from '../lib/i18n'

export function LanguageSwitcher() {
  const { language, setLanguage, dict } = useI18n()

  return (
    <div className="lang-switcher" role="group" aria-label={dict.app.languageLabel}>
      <button
        type="button"
        className={`lang-btn ${language === 'vi' ? 'is-active' : ''}`}
        aria-pressed={language === 'vi'}
        onClick={() => setLanguage('vi')}
      >
        VI
      </button>
      <button
        type="button"
        className={`lang-btn ${language === 'ja' ? 'is-active' : ''}`}
        aria-pressed={language === 'ja'}
        onClick={() => setLanguage('ja')}
      >
        日本語
      </button>
    </div>
  )
}
