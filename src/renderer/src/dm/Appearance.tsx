import { useRef, useState } from 'react'
import type { AppStatus } from '../../../shared/api'
import {
  allThemes,
  currentTheme,
  DEFAULT,
  isThemeColour,
  MAIN_ROLES,
  MAP_ROLES,
  mapColours,
  READY_MADE_THEMES,
  ROLE_NAMES,
  THEME_ROLES,
  uniqueThemeName,
  type Appearance,
  type MapRole,
  type Theme,
  type ThemeRole,
} from '../../../shared/theme'
import { api } from '../api'
import { isHexColour } from '../../../core/colour'
import { Dialog, useAsk } from './dialogs'
import { ColourField, TextField } from './fields'

/**
 * Puts a Theme on the DM View's own controls: its colour roles as CSS variables on <html>, and light or dark native
 * controls. The Map is drawn on a canvas and takes its colours from `MapView.setMapColours`; beside it they are the
 * same, without transparency.
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement
  const colours = { ...theme.colours, ...mapColours(theme) }
  for (const role of THEME_ROLES) root.style.setProperty(`--${role}`, colours[role])
  root.style.colorScheme = theme.mode
}

const isMapRole = (role: ThemeRole): role is MapRole => (MAP_ROLES as readonly ThemeRole[]).includes(role)

/** The Theme editor's sections that fold open under the main colours. */
const SECTIONS: { title: string; roles: readonly ThemeRole[] }[] = [
  { title: 'On the Map', roles: MAP_ROLES },
  { title: 'All colours', roles: THEME_ROLES.filter((role) => !MAIN_ROLES.includes(role) && !isMapRole(role)) },
]

const isReadyMade = (theme: Theme) => READY_MADE_THEMES.includes(theme)

/**
 * The Appearance dialog (#177): pick a Theme, Customise a copy of it, edit a custom Theme live, and Export or Import
 * Theme files. A device setting: saved in settings.json, never in the Project. While a colour is dragged, `onDraft` gets
 * the Theme as it would be, for the DM View only; saving it takes it to the Table View too, and then the draft is null.
 */
export function AppearanceDialog({ appearance, onDraft, onClose }: { appearance: Appearance; onDraft: (theme: Theme | null) => void; onClose: () => void }) {
  const ask = useAsk()
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  /** The titles of the sections folded open, kept while the DM looks at a ready-made Theme. */
  const [openSections, setOpenSections] = useState<string[]>([])
  const theme = currentTheme(appearance)
  const names = allThemes(appearance).map((t) => t.name)
  /** The last draft given to `onDraft`. */
  const lastDraft = useRef<Theme | null>(null)
  const draft = (next: Theme | null) => {
    lastDraft.current = next
    onDraft(next)
  }
  const save = async (next: Appearance) => {
    const saved = lastDraft.current
    await api.setAppearance(next)
    // Not the draft of a colour the DM began to drag while this was being saved.
    if (lastDraft.current === saved) draft(null)
  }
  const replace = (edited: Theme) =>
    save({ themeName: edited.name, custom: appearance.custom.map((t) => (t.name === theme.name ? edited : t)) })

  const customise = () => {
    const copy = { ...theme, name: uniqueThemeName(theme.name, names), colours: { ...theme.colours } }
    save({ themeName: copy.name, custom: [...appearance.custom, copy] })
  }
  const remove = async () => {
    if (!(await ask(`Delete the Theme “${theme.name}”?`, 'Delete'))) return
    save({ themeName: DEFAULT.name, custom: appearance.custom.filter((t) => t.name !== theme.name) })
  }
  const exportTheme = async () => {
    const r = await api.exportTheme(theme)
    setMessage(r.ok ? (r.path ? { text: `Exported to ${r.path}` } : null) : { text: r.error, error: true })
  }
  const importTheme = async () => {
    const r = await api.importTheme()
    if (!r.ok) return setMessage({ text: r.error, error: true })
    if (!r.theme) return setMessage(null)
    const imported = { ...r.theme, name: uniqueThemeName(r.theme.name, names) }
    await save({ themeName: imported.name, custom: [...appearance.custom, imported] })
    setMessage({ text: `Imported “${imported.name}”.` })
  }

  const colourRow = (role: ThemeRole) => {
    const label = ROLE_NAMES[role]
    // The Map is drawn without transparency, so its colours always get a colour field.
    const value = isMapRole(role) ? mapColours(theme)[role] : theme.colours[role]
    const withColour = (colour: string) => ({ ...theme, colours: { ...theme.colours, [role]: colour } })
    const set = (colour: string) => replace(withColour(colour))
    return (
      <label key={role} className="field">
        <span>{label}</span>
        {isHexColour(value) ? (
          <ColourField aria-label={label} value={value} onInput={(colour) => draft(withColour(colour))} onCommit={set} />
        ) : (
          <TextField aria-label={label} value={value} onCommit={(text) => isThemeColour(text) && void set(text)} />
        )}
      </label>
    )
  }

  return (
    <Dialog title="Appearance" onClose={onClose} className="appearance">
      <div className="segmented wrap" role="radiogroup" aria-label="Theme">
        {allThemes(appearance).map((t) => (
          <label key={t.name} className={`theme-choice${t.name === theme.name ? ' active' : ''}`}>
            <input type="radio" name="theme" checked={t.name === theme.name} onChange={() => save({ ...appearance, themeName: t.name })} />
            <span className="theme-swatch" style={{ background: t.colours.bg, borderColor: t.colours.accent }} />
            {t.name}
          </label>
        ))}
      </div>
      <div className="row wrap">
        <button onClick={customise} title="Make a copy of this Theme to edit">
          Customise
        </button>
        <button onClick={exportTheme} title="Save this Theme to a .theme.json file to share">
          Export…
        </button>
        <button onClick={importTheme} title="Add a Theme from a .theme.json file">
          Import…
        </button>
      </div>
      {message && (
        <p className={`small ${message.error ? 'error' : 'muted'}`} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
      {isReadyMade(theme) ? (
        <p className="muted small">Ready-made Themes can’t be edited: Customise makes a copy you can change.</p>
      ) : (
        <section className="theme-editor" aria-label="Edit Theme">
          <label className="field">
            <span>Name</span>
            <TextField
              aria-label="Theme name"
              value={theme.name}
              onCommit={(name) => {
                const trimmed = name.trim()
                if (!trimmed || names.includes(trimmed)) return false
                replace({ ...theme, name: trimmed })
              }}
            />
          </label>
          <div className="field">
            <span>Mode</span>
            <div className="segmented" role="group" aria-label="Mode">
              {(['dark', 'light'] as const).map((mode) => (
                <button key={mode} className={theme.mode === mode ? 'active' : ''} aria-pressed={theme.mode === mode} onClick={() => replace({ ...theme, mode })}>
                  {mode === 'dark' ? 'Dark' : 'Light'}
                </button>
              ))}
            </div>
          </div>
          {MAIN_ROLES.map(colourRow)}
          {SECTIONS.map(({ title, roles }) => (
            <details
              key={title}
              open={openSections.includes(title)}
              onToggle={(e) => {
                const { open } = e.currentTarget
                setOpenSections((titles) => [...titles.filter((t) => t !== title), ...(open ? [title] : [])])
              }}
            >
              <summary>{title}</summary>
              {roles.map(colourRow)}
            </details>
          ))}
          <button className="danger" onClick={remove}>
            Delete Theme
          </button>
        </section>
      )}
    </Dialog>
  )
}

/** The Appearance from the latest status, or the one read at startup until the first status arrives. */
export const appearanceOf = (status: AppStatus | null): Appearance => status?.appearance ?? api.initialAppearance
