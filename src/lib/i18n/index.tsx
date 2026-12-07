import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ja } from './ja'
import { vi, type Dictionary } from './vi'
import type { Language } from './format'

interface I18nContextValue {
  language: Language
  setLanguage: (next: Language) => void
  dict: Dictionary
  t: (viText: string, jaText: string) => string
}

const STORAGE_KEY = 'language'

const I18nContext = createContext<I18nContextValue | null>(null)

function readInitialLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'ja' ? 'ja' : 'vi'
  } catch {
    return 'vi'
  }
}

export function LanguageProvider({
  children,
  onLanguageChange,
}: {
  children: ReactNode
  onLanguageChange?: (language: Language) => void
}) {
  const [language, setLanguage] = useState<Language>(readInitialLanguage)

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage ở chế độ riêng tư nghiêm ngặt.
    }
    onLanguageChange?.(language)
  }, [language, onLanguageChange])

  const value = useMemo<I18nContextValue>(() => {
    const dict = language === 'ja' ? ja : vi
    return {
      language,
      setLanguage,
      dict,
      t: (viText: string, jaText: string) => (language === 'ja' ? jaText : viText),
    }
  }, [language])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) {
    throw new Error('useI18n phải được dùng bên trong LanguageProvider')
  }
  return context
}

export type { Dictionary, Language }
