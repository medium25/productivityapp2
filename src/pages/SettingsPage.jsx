import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { SECTIONS, getSectionTitle } from '../constants/sections'
import { useSettingsStore } from '../store/useSettingsStore'
import { useAuthStore } from '../store/useAuthStore'
import { accountLabel } from '../features/auth/phoneAccount'
import LoginSettings from '../features/auth/LoginSettings'
import SegmentedControl from '../layout/SegmentedControl'
import { IconSun, IconMoon, IconMonitor, IconChevronDown, IconFocus, IconCheckCircle, IconTrash, IconArrowRight } from '../icons/Icons'
import FriendsPanel from '../features/social/FriendsPanel'
import RingtonePicker from '../features/focus/RingtonePicker'
import TelegramLinkSetting from '../features/telegram/TelegramLinkSetting'
import { WORK_START_RINGTONES, REST_START_RINGTONES } from '../audio/longRingtones'

// Section id -> the Firestore storageName its createChatStore(...) uses
// (see useReferenceInfoStore.js / useInsightsStore.js / usePrinciplesStore.js)
// — only these three sections are chat feeds that can mirror to Telegram.
const TELEGRAM_LINKABLE_SECTIONS = {
  referenceInfo: 'productivity-hub-reference-info',
  insights: 'productivity-hub-insights',
  principles: 'productivity-hub-principles',
}

const LANGUAGES = [
  { value: 'ru', content: 'Русский' },
  { value: 'en', content: 'English' },
  { value: 'uz', content: "O'zbekcha" },
]

export default function SettingsPage() {
  const { t, i18n } = useTranslation()
  const language = useSettingsStore((s) => s.language)
  const setLanguage = useSettingsStore((s) => s.setLanguage)
  const theme = useSettingsStore((s) => s.theme)
  const navLayout = useSettingsStore((s) => s.navLayout)
  const setNavLayout = useSettingsStore((s) => s.setNavLayout)
  const homeLayout = useSettingsStore((s) => s.homeLayout)
  const dayListStyle = useSettingsStore((s) => s.dayListStyle)
  const setDayListStyle = useSettingsStore((s) => s.setDayListStyle)
  const setHomeLayout = useSettingsStore((s) => s.setHomeLayout)
  const setTheme = useSettingsStore((s) => s.setTheme)
  const enabledSections = useSettingsStore((s) => s.enabledSections)
  const toggleSection = useSettingsStore((s) => s.toggleSection)
  const sectionNameOverrides = useSettingsStore((s) => s.sectionNameOverrides)
  const workStartRingtoneId = useSettingsStore((s) => s.workStartRingtoneId)
  const setWorkStartRingtoneId = useSettingsStore((s) => s.setWorkStartRingtoneId)
  const restStartRingtoneId = useSettingsStore((s) => s.restStartRingtoneId)
  const setRestStartRingtoneId = useSettingsStore((s) => s.setRestStartRingtoneId)
  const user = useAuthStore((s) => s.user)
  const signOutUser = useAuthStore((s) => s.signOutUser)
  const [exportMessage, setExportMessage] = useState('')
  const [expandedSection, setExpandedSection] = useState(null)

  const changeLanguage = (lng) => {
    setLanguage(lng)
    i18n.changeLanguage(lng)
  }

  const themeItems = [
    { value: 'light', content: <IconSun size={16} />, ariaLabel: t('settings.themeLight') },
    { value: 'system', content: <IconMonitor size={16} />, ariaLabel: t('settings.themeSystem') },
    { value: 'dark', content: <IconMoon size={16} />, ariaLabel: t('settings.themeDark') },
    { value: 'paperclip', content: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9-9a3.7 3.7 0 0 1 5.2 5.2l-9 9a1.8 1.8 0 0 1-2.6-2.6l8.2-8.2" /></svg>, ariaLabel: t('settings.themePaperclip') },
  ]

  // The export libraries (docx, xlsx, jsPDF) are large and only needed here, so
  // each one is fetched the first time its button is pressed, not at app start.
  const EXPORTERS = {
    pdf: async () => (await import('../export/exportToPdf')).exportToPdf,
    word: async () => (await import('../export/exportToWord')).exportToWord,
    excel: async () => (await import('../export/exportToExcel')).exportToExcel,
  }
  const runExport = async (section, kind) => {
    const [{ collectSectionData }, fn] = await Promise.all([import('../export/collectSectionData'), EXPORTERS[kind]()])
    const data = collectSectionData(section, t)
    await fn(data, t)
    setExportMessage(t('export.success'))
    setTimeout(() => setExportMessage(''), 3000)
  }

  return (
    <div className="section-card">
      <h1>{t('settings.title')}</h1>

      {/* Result & Statistics/Completed/Trash moved in here (per user
          request — each still a full, unchanged page at its own route,
          just reached from inside Settings now instead of its own sidebar
          row). */}
      <div className="settings-block">
        <Link to="/focus" className="settings-row settings-row--link">
          <span className="settings-row__label"><IconFocus size={17} /> {t('sections.focus.title')}</span>
          <IconArrowRight size={16} />
        </Link>
        <Link to="/completed" className="settings-row settings-row--link">
          <span className="settings-row__label"><IconCheckCircle size={17} /> {t('nav.completedGroup')}</span>
          <IconArrowRight size={16} />
        </Link>
        <Link to="/trash" className="settings-row settings-row--link">
          <span className="settings-row__label"><IconTrash size={17} /> {t('nav.trashGroup')}</span>
          <IconArrowRight size={16} />
        </Link>
      </div>

      <div className="settings-block">
        <h2>{t('settings.account')}</h2>
        <div className="settings-row">
          <span>{accountLabel(user?.email) || user?.phoneNumber}</span>
          <button type="button" onClick={signOutUser}>{t('auth.signOut')}</button>
        </div>
        {user?.email && <LoginSettings user={user} />}
      </div>

      <div className="settings-block">
        <h2>{t('settings.language')}</h2>
        <div className="settings-row">
          <span>{t('settings.language')}</span>
          <SegmentedControl items={LANGUAGES} value={language} onChange={changeLanguage} ariaLabel={t('settings.language')} />
        </div>
      </div>

      <div className="settings-block">
        <h2>{t('settings.theme')}</h2>
        <div className="settings-row">
          <span>{t('settings.theme')}</span>
          <SegmentedControl items={themeItems} value={theme} onChange={setTheme} ariaLabel={t('settings.theme')} />
        </div>
      </div>

      <div className="settings-block">
        <h2>{t('settings.dayListStyle')}</h2>
        <div className="settings-row">
          <span>{t('settings.dayListStyle')}</span>
          <SegmentedControl
            items={[
              { value: 'notes', content: t('settings.dayListNotes') },
              { value: 'cards', content: t('settings.dayListCards') },
            ]}
            value={dayListStyle}
            onChange={setDayListStyle}
            ariaLabel={t('settings.dayListStyle')}
          />
        </div>
      </div>

      <div className="settings-block settings-block--wide-only">
        <h2>{t('settings.navLayout')}</h2>
        <div className="settings-row">
          <span>{t('settings.navLayout')}</span>
          <SegmentedControl
            items={[
              { value: 'tiles', content: t('settings.navTiles') },
              { value: 'panel', content: t('settings.navPanel') },
            ]}
            value={navLayout}
            onChange={setNavLayout}
            ariaLabel={t('settings.navLayout')}
          />
        </div>
        <div className="settings-row">
          <span>{t('settings.homeLayout')}</span>
          <SegmentedControl
            items={[
              { value: 'tiles', content: t('settings.navTiles') },
              { value: 'dashboard', content: t('settings.homeDashboard') },
            ]}
            value={homeLayout}
            onChange={setHomeLayout}
            ariaLabel={t('settings.homeLayout')}
          />
        </div>
      </div>

      <div className="settings-block">
        <h2>{t('settings.visibleSections')}</h2>
        <p className="settings-hint">{t('settings.visibleSectionsHint')}</p>
        {SECTIONS.map((s) => (
          <div className="settings-row" key={s.id}>
            <span className="settings-row__label"><s.Icon size={17} /> {getSectionTitle(s, sectionNameOverrides, t)}</span>
            <button
              type="button"
              className="toggle"
              data-on={enabledSections[s.id] !== false}
              onClick={() => toggleSection(s.id)}
              aria-pressed={enabledSections[s.id] !== false}
              aria-label={getSectionTitle(s, sectionNameOverrides, t)}
            />
          </div>
        ))}
      </div>

      <div className="settings-block">
        <h2>{t('settings.sectionSettings')}</h2>
        <p className="settings-hint">{t('settings.sectionSettingsHint')}</p>
        {SECTIONS.map((s) => {
          const isOpen = expandedSection === s.id
          return (
            <div className="section-settings-item" key={s.id}>
              <button
                type="button"
                className="settings-row section-settings-item__header"
                onClick={() => setExpandedSection(isOpen ? null : s.id)}
                aria-expanded={isOpen}
              >
                <span className="settings-row__label"><s.Icon size={17} /> {getSectionTitle(s, sectionNameOverrides, t)}</span>
                <IconChevronDown size={16} className={'section-settings-item__chevron' + (isOpen ? ' open' : '')} />
              </button>
              {isOpen && (
                <div className="section-settings-item__body">
                  {s.id === 'focus' && (
                    <>
                      <FriendsPanel />
                      <RingtonePicker
                        titleKey="focus.restStartRingtoneTitle"
                        pool={REST_START_RINGTONES}
                        selectedId={restStartRingtoneId}
                        onSelect={setRestStartRingtoneId}
                      />
                      <RingtonePicker
                        titleKey="focus.workStartRingtoneTitle"
                        pool={WORK_START_RINGTONES}
                        selectedId={workStartRingtoneId}
                        onSelect={setWorkStartRingtoneId}
                      />
                    </>
                  )}
                  {TELEGRAM_LINKABLE_SECTIONS[s.id] && (
                    <TelegramLinkSetting storageName={TELEGRAM_LINKABLE_SECTIONS[s.id]} />
                  )}
                  <div className="settings-row">
                    <span>{t('settings.exportThisSection')}</span>
                    <div className="export-row__actions">
                      <button type="button" onClick={() => runExport(s, 'pdf')}>PDF</button>
                      <button type="button" onClick={() => runExport(s, 'word')}>Word</button>
                      <button type="button" onClick={() => runExport(s, 'excel')}>Excel</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        {exportMessage && <div className="export-toast">{exportMessage}</div>}
      </div>
    </div>
  )
}
