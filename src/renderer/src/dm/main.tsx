import 'pixi.js/unsafe-eval'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { currentTheme } from '../../../shared/theme'
import { api } from '../api'
import { CONCENTRATION_BLUE_CSS } from '../render/concentrationRing'
import { App } from './App'
import { applyTheme } from './Appearance'
import './styles.css'
import { startLook } from './devPanel/look'
import { startMapLook } from '../render/mapLook'

// Before the first render, so the DM Screen never shows another Theme first (#177).
applyTheme(currentTheme(api.initialAppearance))
// The one Concentration blue, for styles.css; Themes never set it.
document.documentElement.style.setProperty('--concentration-blue', CONCENTRATION_BLUE_CSS)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PROTOTYPE (#348): F9 opens the dev panel. Left out of builds.
if (import.meta.env.DEV) void import('./devPanel/DevPanel').then((m) => m.startDevPanel())
else startLook()
void startMapLook()
