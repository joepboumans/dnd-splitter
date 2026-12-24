import 'pixi.js/unsafe-eval'
import { IconContext } from '@phosphor-icons/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { currentTheme } from '../../../shared/theme'
import { api } from '../api'
import { CONCENTRATION_BLUE_CSS } from '../render/concentrationRing'
import { App } from './App'
import { applyTheme } from './Appearance'
import '../assets/fonts/fonts.css'
import './styles.css'

// Before the first render, so the DM View never shows another Theme first (#177).
applyTheme(currentTheme(api.initialAppearance))
// The one Concentration blue, for styles.css; Themes never set it.
document.documentElement.style.setProperty('--concentration-blue', CONCENTRATION_BLUE_CSS)

// Icons only decorate: a button's name comes from its label or text. Lucide hides its icons by itself, Phosphor does not.
const ICON_DEFAULTS = { color: 'currentColor', size: '1em', weight: 'regular', mirrored: false, 'aria-hidden': true } as const

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <IconContext.Provider value={ICON_DEFAULTS}>
      <App />
    </IconContext.Provider>
  </StrictMode>,
)
