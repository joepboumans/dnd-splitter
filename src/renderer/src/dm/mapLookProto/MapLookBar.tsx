/** PROTOTYPE (#352): the switcher at the bottom of the DM Screen. Both screens change at once. */
import { useEffect, useReducer, useRef, useState } from 'react'
import type { DmScreenModel } from '../../../../core/types'
import { DEFAULT_COLOURS, LOOKS, MAP_COLOURS, mapLook, onMapLook, setMapLook, TODAYS_COLOURS, type LookId, type MapColour } from '../../render/mapLook'
import { buildScene, pingAll, seeModel, showGround } from './scene'
import './mapLook.css'

const ids = Object.keys(LOOKS) as LookId[]

export function MapLookBar({ model }: { model: DmScreenModel | null }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [colours, setColours] = useState(false)
  const [message, setMessage] = useState('')
  const built = useRef(false)
  useEffect(() => onMapLook(redraw), [])
  seeModel(model)
  const build = () => {
    setMessage('Building the demo Map…')
    void buildScene().then(() => setMessage(''), (e) => setMessage(String(e)))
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
