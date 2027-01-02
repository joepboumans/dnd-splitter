// Move to Map (ADR-0029), a Token action: the Token's menu on a right-click on the Map, and the button in its detail
// window. Which Maps it offers is `moveToMapChoices` in mapTabRules.ts; this only draws them and takes the choice.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { DmViewModel, Point } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { moveToMapChoices } from './mapTabRules'

export interface TokenMenuState {
  tokenId: string
  /** Where it opens: the pointer's page point. */
  at: Point
}

/** Closes a floating menu on Esc, or a press or the wheel anywhere outside it. */
export function useCloseOutside(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const latest = useRef(onClose)
  latest.current = onClose
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    function onPressElsewhere(e: Event) {
      if (!ref.current?.contains(e.target as Node)) latest.current()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPressElsewhere, true)
    window.addEventListener('wheel', onPressElsewhere, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPressElsewhere, true)
      window.removeEventListener('wheel', onPressElsewhere, true)
    }
  }, [ref])
}

/** The least a menu keeps from the app window's edges (px). */
const MENU_GAP = 4
/** Places a floating menu at the page point `at`, whole inside the window, also as what is in it changes. */
export function useMenuAt(ref: RefObject<HTMLElement | null>, at: Point) {
  useLayoutEffect(() => {
    const el = ref.current!
    const { width, height } = el.getBoundingClientRect()
    el.style.left = `${Math.max(0, Math.min(at.x, window.innerWidth - width - MENU_GAP))}px`
    el.style.top = `${Math.max(0, Math.min(at.y, window.innerHeight - height - MENU_GAP))}px`
  })
}

/** The Map choices, one menu item each; in a Project of one Map, a disabled line saying why there are none. */
function MoveToMapItems({ model, tokenId, dispatch, onDone }: { model: DmViewModel; tokenId: string; dispatch: Dispatch; onDone: () => void }) {
  const choices = moveToMapChoices(model, tokenId)
  if (choices.length === 0) {
    return (
      <button role="menuitem" disabled title="Add another Map with + after the Map tabs first">
        No other Map
      </button>
    )
  }
  return (
    <>
      {choices.map((choice, i) => (
        <button
          key={i}
          role="menuitem"
          title={`Move to ${choice.name}: the middle of its Table View rectangle; players see it after Send`}
          onClick={() => {
            onDone()
            void dispatch(choice.command)
          }}
        >
          {choice.name}
        </button>
      ))}
    </>
  )
}

/** A Token's menu, floating at the pointer: Move to Map, listing the other Maps. */
export function TokenMenu({ state, model, dispatch, onClose }: { state: TokenMenuState; model: DmViewModel; dispatch: Dispatch; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useCloseOutside(ref, onClose)
  const token = model.tokens.find((t) => t.id === state.tokenId)
  if (!token) return null
  return (
    <div className="token-menu" ref={ref} role="menu" aria-label={`${token.name} menu`} style={{ left: state.at.x, top: state.at.y }}>
      <div className="token-menu-heading muted small">Move to Map</div>
      <MoveToMapItems model={model} tokenId={token.id} dispatch={dispatch} onDone={onClose} />
    </div>
  )
}

/** Move to Map… in a Token's Details: a button that drops down the other Maps. */
export function MoveToMapButton({ model, tokenId, dispatch }: { model: DmViewModel; tokenId: string; dispatch: Dispatch }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <span className="move-to-map" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} title="Move this Token to another Map of the Project" onClick={() => setOpen(!open)}>
        Move to Map…
      </button>
      {open && <MoveToMapDropdown anchor={ref} model={model} tokenId={tokenId} dispatch={dispatch} onClose={() => setOpen(false)} />}
    </span>
  )
}

function MoveToMapDropdown({ anchor, model, tokenId, dispatch, onClose }: { anchor: RefObject<HTMLElement | null>; model: DmViewModel; tokenId: string; dispatch: Dispatch; onClose: () => void }) {
  useCloseOutside(anchor, onClose)
  return (
    <div className="map-tab-menu" role="menu" aria-label="Move to Map">
      <MoveToMapItems model={model} tokenId={tokenId} dispatch={dispatch} onDone={onClose} />
    </div>
  )
}
