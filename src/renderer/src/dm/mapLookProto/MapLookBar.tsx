/** PROTOTYPE (#352): the switcher at the bottom of the DM Screen. Both screens change at once. */
import { useEffect, useReducer, useRef, useState } from 'react'
import type { DmScreenModel } from '../../../../core/types'
import { DEFAULT_COLOURS, LOOKS, MAP_COLOURS, mapLook, onMapLook, setMapLook, TODAYS_COLOURS, type LookId, type MapColour } from '../../render/mapLook'
import { buildFight, hurtOrHeal, pingAll, seeModel, showGround } from './scene'
import { onStripLook, setStripLook, STRIP_LOOKS, stripLook, type StripLookId } from '../../player/stripProto'
import { STRIP_EDGES, stripEdgeOf } from '../../../../core/turnOrderStrip'
import { STRIP_SIZES } from '../../../../core/stripSize'
import { api } from '../../api'
import './mapLook.css'

const strips = Object.keys(STRIP_LOOKS) as StripLookId[]

const ids = Object.keys(LOOKS) as LookId[]

export function MapLookBar({ model }: { model: DmScreenModel | null }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [colours, setColours] = useState(false)
  const [message, setMessage] = useState('')
  const built = useRef(false)
  useEffect(() => onMapLook(redraw), [])
  useEffect(() => onStripLook(redraw), [])
  seeModel(model)
  const build = () => {
    setMessage('Building the demo Map…')
    void buildFight().then(() => setMessage(''), (e) => setMessage(String(e)))
  }
  // An empty Project gets the demo Map at once.
  useEffect(() => {
    if (!model || model.map || built.current) return
    built.current = true
    build()
  }, [model])
  const { look, colours: now } = mapLook()
  const step = (by: number) => setMapLook({ look: ids[(ids.indexOf(look) + by + ids.length) % ids.length] })
  const same = (p: object) => JSON.stringify(p) === JSON.stringify(now)
  return (
    <div className="map-look-bar" role="group" aria-label="Map look prototype">
      {colours && (
        <div className="map-look-colours">
          {(Object.keys(MAP_COLOURS) as MapColour[]).map((k) => (
            <label key={k}>
              <input type="color" value={now[k]} onInput={(e) => setMapLook({ colours: { ...now, [k]: e.currentTarget.value } })} />
              {MAP_COLOURS[k][0]} <code>{now[k]}</code>
            </label>
          ))}
        </div>
      )}
      {model && (
        <div className="map-look-row" role="group" aria-label="Strip prototype">
          <b>Strip:</b>
          {strips.map((id) => <button key={id} aria-pressed={stripLook() === id} onClick={() => setStripLook(id)}>{STRIP_LOOKS[id]}</button>)}
          <i />
          {STRIP_EDGES.map((e) => <button key={e} aria-pressed={stripEdgeOf(model.display) === e} onClick={() => void api.dispatch({ type: 'setDisplay', stripEdge: e })}>{e}</button>)}
          <i />
          {STRIP_SIZES.map((s) => <button key={s} aria-pressed={(model.display.stripSize ?? 1) === s} onClick={() => void api.dispatch({ type: 'setDisplay', stripSize: s })}>{s}×</button>)}
          <button aria-pressed={!!model.display.stripFlipped} onClick={() => void api.dispatch({ type: 'setDisplay', stripFlipped: !model.display.stripFlipped })}>Flip</button>
          <i />
          <button onClick={() => void api.dispatch({ type: 'previousTurn' })}>Previous turn</button>
          <button onClick={() => void api.dispatch({ type: 'nextTurn' })}>Next turn</button>
          <button onClick={() => void hurtOrHeal()}>Hurt or heal the Ogre</button>
        </div>
      )}
      <div className="map-look-row">
        <button aria-label="Previous look" onClick={() => step(-1)}>←</button>
        {ids.map((id) => <button key={id} aria-pressed={look === id} onClick={() => setMapLook({ look: id })}>{LOOKS[id]}</button>)}
        <button aria-label="Next look" onClick={() => step(1)}>→</button>
        <i />
        <button aria-pressed={same(DEFAULT_COLOURS)} onClick={() => setMapLook({ colours: DEFAULT_COLOURS })}>New colours</button>
        <button aria-pressed={same(TODAYS_COLOURS)} onClick={() => setMapLook({ colours: TODAYS_COLOURS })}>Today’s colours</button>
        <button aria-pressed={colours} onClick={() => setColours(!colours)}>Edit colours</button>
        <i />
        <span>Table view:</span>
        {['Dark', 'Forest', 'Light'].map((name, zone) => <button key={name} onClick={() => void showGround(zone)}>{name}</button>)}
        <button onClick={pingAll}>Ping</button>
        {message && <span role="status">{message}</span>}
      </div>
    </div>
  )
}
