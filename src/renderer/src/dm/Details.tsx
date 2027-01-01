// The Details (ADR-0038): in the Combat column, in the Turn box's place while a Token, PC or Lair is selected, which they show
// in full; during Combat each has a tab (combatTabs.ts). Which one is decided in combatTrackerRules.ts; this only draws it.
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowsClockwiseIcon, EyeIcon, EyeSlashIcon, FileArrowUpIcon, IdentificationCardIcon, XIcon } from '@phosphor-icons/react'
import { pdfName, type SheetChange } from '../../../core/characterSheet'
import { sixSaves } from '../../../core/combat'
import type { CombatantView, CombatView, DmViewModel, PcView, TokenChanges, TokenView } from '../../../core/types'
import type { Dispatch, DispatchResponse } from '../../../shared/api'
import { api } from '../api'
import { MapColoursContext } from './mapColoursContext'
import { CharacterSheetView } from './CharacterSheetView'
import { CombatOptionsView } from './CombatOptionsView'
import { FriendlyToggle, HealthToggle, HpBox, HpField, InitiativeField, LairList, LegendaryCounter, PcColourMark, PcName, SavesLine, useAddPcToCombat, UsedTick } from './combatControls'
import { detailName } from './combatTabs'
import type { DetailView } from './combatTrackerRules'
import { ConditionChips } from './ConditionsEditor'
import { ConditionsBoxButton } from './ConditionsBox'
import { ColourField, DefaultColourButton, TextField } from './fields'
import { FoldCaret } from './FoldBar'
import { MoveToMapButton } from './MoveToMap'
import { Panel } from './Panel'
import { RestButtons } from './RestButtons'
import { StatBlockView } from './StatBlockView'
import { UnsentTag } from './UnsentTag'
import { useBusy } from './useBusy'
import { useOpenSpell } from './useOpenSpell'
import type { SheetFolds } from './useSheetFolds'
import { useTokenImageUrl } from './useTokenImageUrl'

export interface DetailsProps {
  model: DmViewModel
  view: DetailView
  dispatch: Dispatch
  /** Runs an import of a PC's Character Sheet (#277) and shows the DM why one failed. */
  importSheet: (run: () => Promise<DispatchResponse>) => Promise<void>
  /** Shows a PC's whole Character Sheet in a window (#402). */
  onOpenSheet: (pcId: string) => void
  onClose: () => void
  /** Their tab names what is selected and has the ✕, so they have no title of their own. */
  tabbed: boolean
  /** Whether the DM opened what is folded during Combat, and the click that does. */
  unfolded: boolean
  onFold: () => void
  /** Which sections of a PC's Character Sheet are open, in and out of Combat. */
  sheetFolds: SheetFolds
}

/** The selected Token, PC or Lair: a PC's Combat options, the controls a Combat Tracker row has no room for, then a monster's Stat Block. */
export function Details({ model, view, dispatch, importSheet, onOpenSheet, onClose, tabbed, unfolded, onFold, sheetFolds }: DetailsProps) {
  const combatant = view.combatant
  const kind = { token: '', pc: 'PC', lair: 'Lair' }[view.kind]
  const unsent = view.kind === 'token' && model.unsent.tokenIds.includes(view.token.id)
  const fold = model.combat ? { open: unfolded, onFold, unsent: tabbed && unsent } : null
  // In its tab it has neither: that names it and has the ✕.
  const header = tabbed
    ? {}
    : {
        title: (
          <>
            {detailName(view)} {kind && <span className="muted small">{kind}</span>} {combatant?.active && <span className="active-tag">Active</span>}
            {unsent && <UnsentTag />}
          </>
        ),
        onClose,
      }
  return (
    <Panel
      label="Details"
      {...header}
    >
      {view.kind === 'pc' && <CombatOptionsView pc={view.pc} combatant={combatant} dispatch={dispatch} />}
      {view.kind === 'pc' && view.pc.sheet && <RestButtons pcs={[view.pc]} onRest={(rest) => dispatch({ type: 'restPc', pcId: view.pc.id, rest })} />}
      {combatant && model.combat && <CombatantControls combat={model.combat} combatant={combatant} fiveEIcons={model.fiveEIcons} dispatch={dispatch} />}
      {view.kind === 'token' && <TokenDetails model={model} token={view.token} inCombat={!!combatant} dispatch={dispatch} fold={fold} />}
      {view.kind === 'pc' && (
        <>
          <PcDetails model={model} pc={view.pc} inCombat={!!combatant} dispatch={dispatch} fold={fold} />
          <PcCharacterSheet pc={view.pc} dispatch={dispatch} importSheet={importSheet} onOpenSheet={onOpenSheet} sheetFolds={sheetFolds} />
        </>
      )}
      {view.kind === 'lair' && view.combatant.lair && <LairList lair={view.combatant.lair} />}
    </Panel>
  )
}

/** How what is folded during Combat stands; null outside Combat, where nothing is. */
type Fold = { open: boolean; onFold: () => void; /** Says so on the bar, where no title does. */ unsent: boolean } | null

/** What the DM rarely needs in a fight, under a bar that says `what` it is during Combat (#391). */
function Folding({ fold, what, children }: { fold: Fold; what: string; children: ReactNode }) {
  if (!fold) return <>{children}</>
  return (
    <>
      <div className="row">
        <button type="button" className="details-fold" aria-expanded={fold.open} title={fold.open ? 'Fold these away' : 'Open these'} onClick={fold.onFold}>
          <FoldCaret open={fold.open} />
          {what}
        </button>
        {fold.unsent && <UnsentTag />}
      </div>
      {fold.open && children}
    </>
  )
}

/** During Combat: initiative, health toggle, counters, Conditions (put on through the Conditions box) and "take out of combat". */
function CombatantControls({ combat, combatant: c, fiveEIcons, dispatch }: { combat: CombatView; combatant: CombatantView; fiveEIcons: DmViewModel['fiveEIcons']; dispatch: Dispatch }) {
  return (
    <div className="combatant-controls">
      <div className="row wrap">
        <label className="field-inline" title="Initiative">
          <span className="muted small">Init</span>
          <InitiativeField combatant={c} dispatch={dispatch} />
        </label>
        {c.health && c.tokenId && <HealthToggle tokenId={c.tokenId} name={c.name} health={c.health} hidden={c.healthHidden} dispatch={dispatch} />}
        {c.kind === 'monster' && <FriendlyToggle name={c.name} friendly={c.friendly} onChange={(friendly) => dispatch({ type: 'setFriendly', combatantId: c.id, friendly })} />}
      </div>
      <div className="row wrap">
        {c.reactionUsed !== null && (
          <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />
        )}
        {c.legendary && <LegendaryCounter combatant={c} legendary={c.legendary} dispatch={dispatch} />}
        {c.lair && <UsedTick label="Used this round" name={c.name} used={c.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />}
        {c.groupId && (
          <button className="small" aria-label={`Take ${c.name} out of its Group`} title="Leave the Group: it keeps its initiative and goes right after the Group" onClick={() => dispatch({ type: 'leaveGroup', combatantId: c.id })}>
            Leave Group
          </button>
        )}
        <button className="small" aria-label={`Take ${c.name} out of combat`} title="Take out of combat" onClick={() => dispatch({ type: 'removeCombatant', combatantId: c.id })}>
          <XIcon size={12} /> Out of combat
        </button>
      </div>
      <div className="row wrap">
        <ConditionChips combatant={c} dispatch={dispatch} />
        <ConditionsBoxButton className="small" combatant={c} combat={combat} fiveEIcons={fiveEIcons} dispatch={dispatch}>
          + Condition…
        </ConditionsBoxButton>
      </div>
    </div>
  )
}

/** Why players cannot see a Token, or null when they can (once Sent). */
function tokenHiddenReason(token: TokenView): string | null {
  if (token.hiddenFromPlayers) return 'Hidden from players'
  if (!token.visibleToPlayers) return 'Under Fog: players see it once its Area is revealed'
  return null
}

/** A Token: HP (editable in and out of Combat), name, Token Label, colour and visibility, then its Stat Block. */
function TokenDetails({ model, token, inCombat, dispatch, fold }: { model: DmViewModel; token: TokenView; inCombat: boolean; dispatch: Dispatch; fold: Fold }) {
  const defaultColour = useContext(MapColoursContext)['map-token']
  const update = (changes: TokenChanges) => dispatch({ type: 'updateToken', tokenId: token.id, changes })
  const imageUrl = useTokenImageUrl(token.imageId)
  const reason = tokenHiddenReason(token)
  const movable = model.maps.length > 1
  return (
    <>
      <div className="row wrap hp-fields">
        <HpBox tokenId={token.id} name={token.name} dispatch={dispatch} />
        {!inCombat && <HealthToggle tokenId={token.id} name={token.name} health={token.health} hidden={token.healthHidden} dispatch={dispatch} />}
        <div className="row hp-fields">
          {(['current', 'max', 'temp'] as const).map((field) => (
            <HpField key={field} label={{ current: 'HP', max: 'Max', temp: 'Temp' }[field]} value={token.hp[field]} onCommit={(v) => dispatch({ type: 'setHp', tokenId: token.id, hp: { [field]: v } })} />
          ))}
        </div>
      </div>
      {/* Never in the fold: what a Token that is not in the fight needs first, and under it why players don't see the Token. */}
      {model.combat && !inCombat && (
        <div className="row">
          <button className="primary" onClick={() => dispatch({ type: 'addToCombat', tokenIds: [token.id] })} title="Roll its initiative and put it in the turn order">
            Add to combat
          </button>
        </div>
      )}
      <Folding fold={fold} what={`Name, colour, hide, delete${movable ? ', move' : ''}`}>
        <div className="token-fields">
          <label className="field">
            <span>Name</span>
            <TextField value={token.name} aria-label="Token name" onCommit={(name) => (name.trim() ? void update({ name }) : false)} />
          </label>
          <label className="field" title="The short name players see on the Token">
            <span>Token Label</span>
            <TextField
              value={token.label}
              aria-label="Token Label"
              maxLength={6}
              onCommit={(text) => {
                const label = text.trim()
                if (!label) return false
                if (label !== token.label) update({ label })
              }}
            />
          </label>
          <div className="row wrap">
            <label className="field">
              <span>Colour</span>
              <ColourField value={token.colour ?? defaultColour} onCommit={(colour) => update({ colour })} />
            </label>
            {token.colourPicked && <DefaultColourButton default="its Stat Block’s colour, else the Theme’s" onClick={() => update({ colour: null })} />}
          </div>
        </div>
        <div className="row">
          <button className="toggle" aria-pressed={token.hiddenFromPlayers} onClick={() => update({ hiddenFromPlayers: !token.hiddenFromPlayers })}>
            {token.hiddenFromPlayers ? <EyeSlashIcon size={14} /> : <EyeIcon size={14} />}
            Hidden from players
          </button>
        </div>
        <div className="row">
          <button className="danger" onClick={() => dispatch({ type: 'removeToken', tokenId: token.id })}>
            Delete Token
          </button>
          {movable && <MoveToMapButton model={model} tokenId={token.id} dispatch={dispatch} />}
        </div>
      </Folding>
      {reason && <p className="muted small">{reason}.</p>}
      <div className="token-stat-block">
        <SavesLine saves={sixSaves(token.statBlock)} />
        <StatBlockView statBlock={token.statBlock} imageUrl={imageUrl} casterTokenId={token.id} />
      </div>
    </>
  )
}

/** Whether the PDF of a PC's Character Sheet changed since the import; looked up when its Details open and after each import. */
function useSheetChange({ id, sheet }: PcView): SheetChange {
  const [change, setChange] = useState<SheetChange>('no-change-seen')
  const from = sheet && `${sheet.importedAt} ${sheet.pdfPath}`
  useEffect(() => {
    let current = true
    setChange('no-change-seen')
    if (from !== null) void api.characterSheetChanged(id).then((answer) => current && setChange(answer))
    return () => {
      current = false
    }
  }, [id, from])
  return change
}

/** A PC's Character Sheet (#277), with the buttons that import it and ticks for its prepared spells; players never see it. */
function PcCharacterSheet({ pc, dispatch, importSheet, onOpenSheet, sheetFolds }: { pc: PcView } & Pick<DetailsProps, 'dispatch' | 'importSheet' | 'onOpenSheet' | 'sheetFolds'>) {
  const { sheet } = pc
  const change = useSheetChange(pc)
  const changed = change === 'changed'
  const [busy, run] = useBusy()
  const { close, ...openSpell } = useOpenSpell(pc)
  const pick = () => run(() => importSheet(() => api.importCharacterSheet(pc.id)))
  if (!sheet) {
    return (
      <div className="pc-character-sheet">
        <button className="sheet-button" disabled={busy} onClick={pick} title="Read this PC's More Purple More Better character sheet (PDF) into its Character Sheet; players never see it">
          <FileArrowUpIcon size={14} /> {busy ? 'Reading the sheet…' : 'Import sheet…'}
        </button>
      </div>
    )
  }
  const file = pdfName(sheet)
  return (
    <div className="pc-character-sheet">
      {changed && (
        <p className="ended-notice" role="status">
          {file} changed since this import. Re-import to read it again.
        </p>
      )}
      <div className="row wrap">
        <button className="sheet-button" onClick={() => onOpenSheet(pc.id)} title="Show the whole Character Sheet in a window over the Map, to read; it stays open until you close it">
          <IdentificationCardIcon size={14} /> Open sheet
        </button>
        <button className={`sheet-button${changed ? ' primary' : ''}`} disabled={busy} onClick={() => run(() => importSheet(() => api.reimportCharacterSheet(pc.id)))} title="Read the PDF again, after a level up; it replaces this Character Sheet">
          <ArrowsClockwiseIcon size={14} /> {busy ? 'Reading the sheet…' : 'Re-import'}
        </button>
        <button disabled={busy} onClick={pick} title="Import another PDF for this PC, such as a new copy from the player; it replaces this Character Sheet">
          Other PDF…
        </button>
      </div>
      <p className="muted small sheet-source" title={sheet.pdfPath}>
        {file}
        {sheet.importedAt > 0 && `, imported ${new Date(sheet.importedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
        {sheet.sheetVersion && ` (sheet version ${sheet.sheetVersion})`}
      </p>
      {change === 'not-followed' && (
        <p className="muted small sheet-source" role="status">
          Changes to {file || 'this PDF'} can’t be checked: the app only looks at PDFs on this computer by itself. Re-import asks for the file.
        </p>
      )}
      <CharacterSheetView
        pcName={pc.name}
        sheet={sheet}
        tracking={pc.tracking}
        openSpell={{ ...openSpell, onEsc: close }}
        details={{ folds: sheetFolds, onPrepare: (spell, prepared) => void dispatch({ type: 'setSpellPrepared', pcId: pc.id, spell, prepared }) }}
      />
    </div>
  )
}

/** A PC: a name and its Turn Order Strip colour, kept in the Project between Combats. */
function PcDetails({ model, pc, inCombat, dispatch, fold }: { model: DmViewModel; pc: PcView; inCombat: boolean; dispatch: Dispatch; fold: Fold }) {
  const addPcToCombat = useAddPcToCombat(dispatch)
  return (
    <>
      {model.combat && !inCombat && (
        <div className="row">
          <button className="primary" onClick={() => addPcToCombat(pc.id)}>
            Add to combat
          </button>
        </div>
      )}
      <Folding fold={fold} what="Name, colour, remove">
        <div className="row pc-details">
          <PcColourMark pc={pc} dispatch={dispatch} />
          <label className="field">
            <span>Name</span>
            <PcName pc={pc} dispatch={dispatch} />
          </label>
          {pc.colour && (
            <button className="small" title="Back to the default PC colour on the Turn Order Strip" onClick={() => dispatch({ type: 'setPcColour', pcId: pc.id, colour: null })}>
              Default colour
            </button>
          )}
        </div>
        <div className="row">
          <button className="danger" title="Remove this PC from the Project" onClick={() => dispatch({ type: 'removePc', pcId: pc.id })}>
            Remove PC
          </button>
        </div>
      </Folding>
    </>
  )
}
