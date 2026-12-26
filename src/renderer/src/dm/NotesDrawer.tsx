import { ArrowLeftIcon, ArrowRightIcon, ArrowSquareOutIcon, DotsSixIcon, FloppyDiskIcon, PictureInPictureIcon, SidebarSimpleIcon, XIcon } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NotesPane } from '../../../shared/notesPane'
import { isImagePath } from '../../../core/noteLinks'
import { inTrash } from '../../../core/notePins'
import type { NoteEntry, NotesResponse } from '../../../shared/api'
import { api } from '../api'
import { leaveUnsaved, type Ask } from './dialogs'
import { EMPTY_HISTORY, back, currentNote, forward, moveInHistory, openInHistory, removeFromHistory, under, type NoteHistory } from './noteHistory'
import { NoteImage, NoteView } from './NoteView'
import { NotesTree } from './NotesTree'
import { useFloatingDrawer } from './useFloatingDrawer'
import { useHistoryInput } from './useHistoryInput'
import { useNoteFile } from './useNoteFile'
import { useLastNoteEditor } from './lastNoteEditor'
import type { NoteTarget } from './itemWindowList'

export interface NoteNavigation {
  history: NoteHistory
  /** Moves through the history, first asking the DM when the open Note has unsaved edits; false when they keep it. */
  navigate: (step: (h: NoteHistory) => NoteHistory) => Promise<boolean>
  /** Changes the history without asking, after a rename, move or delete. */
  replace: (step: (h: NoteHistory) => NoteHistory) => void
  /** The drawer gives the open Note's save while it has unsaved edits, null when it has none. */
  setUnsaved: (save: (() => Promise<boolean>) | null) => void
}

/**
 * The Notes drawer's open Note and back/forward list, held by the DM View so they outlive the drawer and anything
 * can open a Note. The one place the open Note is kept.
 */
export function useNoteNavigation(ask: Ask): NoteNavigation & { leave: () => Promise<boolean> } {
  const [history, setHistory] = useState(EMPTY_HISTORY)
  /** The open Note's save, while it has unsaved edits. */
  const unsaved = useRef<(() => Promise<boolean>) | null>(null)
  const leave = useCallback(async () => {
    if (unsaved.current && !(await leaveUnsaved(ask, 'This Note has edits you have not saved.', unsaved.current))) return false
    unsaved.current = null
    return true
  }, [ask])
  const navigate = useCallback(async (step: (h: NoteHistory) => NoteHistory) => {
    if (!(await leave())) return false
    setHistory(step)
    return true
  }, [leave])
  const setUnsaved = useCallback((save: (() => Promise<boolean>) | null) => void (unsaved.current = save), [])
  return { history, navigate, replace: setHistory, setUnsaved, leave }
}

/**
 * The Notes drawer (#272) over the Project's Notes folder: docked as a wide pane under the Dock (ADR-0038), or
 * popped out as a window floating over the Map (#299). The file tree (NotesTree, #308) sits in a column that folds
 * to a thin bar; the open Note is one live view (#298; links open in the drawer, with back and forward), with Open in
 * Obsidian.
 */
export function NotesDrawer({ folder, notes, ask, onClose, onError, onBeforeMove, onMoved, onChooseFolder, onImportNotion, filesAdded, onFilesAdded, width, pane, onPane, onSearch }: {
  /** The Project's Notes folder, to reload when the DM picks another. */
  folder: string | null
  notes: NoteNavigation
  ask: Ask
  onClose: () => void
  onError: (message: string) => void
  /** Saves the Item windows' unsaved Note edits before a move, or only those of `deleted` before that Note or folder is deleted; false when that failed. */
  onBeforeMove: (deleted?: string) => Promise<boolean>
  /** A Note or folder moved, or was deleted (`to` in `.trash`), so Note Pins follow it. */
  onMoved: (from: string, to: string) => void
  /** Picks another Notes folder, asking first about unsaved edits. */
  onChooseFolder: () => void
  /** Opens the import box, which the DM View holds: an import outlives the drawer. */
  onImportNotion: () => void
  /** The files last dropped or pasted into a Note, here or in an Item window, for the tree's Undo. */
  filesAdded: { paths: string[] } | null
  onFilesAdded: (paths: string[]) => void
  /** The docked width. */
  width: number
  /** Docked or floating, and where it floats. */
  pane: NotesPane
  /** The DM moved, resized, popped out or docked it; `save` once they let go, to keep it on this computer. */
  onPane: (pane: NotesPane, save?: boolean) => void
  /** Opens the search (Ctrl+Space). */
  onSearch: () => void
}) {
  const { history, navigate, replace, setUnsaved } = notes
  const current = currentNote(history)
  const [entries, setEntries] = useState<NoteEntry[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [vault, setVault] = useState(false)
  /** The heading a link asked for; a new object scrolls again. */
  const [heading, setHeading] = useState<NoteTarget | null>(null)
  const { text, setDraft, loaded, dirty, save, viewLoads, reload } = useNoteFile(current, folder, onError)
  useEffect(() => setUnsaved(dirty ? save : null), [dirty, save, setUnsaved])
  const onEditorFocus = useLastNoteEditor(save)
  // The tree may save twice in one action: the second time with nothing left to save.
  const saveNow = useRef(save)
  saveNow.current = save
  // An outside change reloads the view at its top.
  useEffect(() => setHeading(null), [viewLoads])

  const check = useCallback(<T,>(r: NotesResponse<T>): r is { ok: true; value: T } => {
    if (!r.ok) onError(r.error)
    return r.ok
  }, [onError])

  const refresh = useCallback(async () => {
    const r = await api.listNotes()
    setEntries(r.ok ? r.value : null)
    setListError(r.ok ? null : r.error)
    const v = await api.isObsidianVault()
    setVault(v.ok && v.value)
  }, [])
  useEffect(() => void refresh(), [refresh, folder])
  // A Notion import ends whenever it ends, with the drawer open or not.
  useEffect(() => api.onNotesListChanged(() => void refresh()), [refresh])

  const paths = useMemo(() => (entries ?? []).filter((e) => !e.folder).map((e) => e.path), [entries])
  /** Opens a Note, asking first about unsaved edits; false when the DM keeps the open one. */
  const open = (path: string) => navigate((h) => openInHistory(h, path))

  const [showTree, setShowTree] = useState(true)
  const box = useRef<HTMLElement>(null)
  const { floating, float, dockHint, header, popOut, dock } = useFloatingDrawer(box, pane, onPane)
  const historyInput = useHistoryInput(box, navigate)

  return (
    <>
      {dockHint && (
        <div className="notes-dock-hint" style={{ width }}>
          Drop to dock
        </div>
      )}
      <aside
        ref={box}
        className={`notes-drawer ${floating ? 'floating' : 'docked'}`}
        aria-label="Notes"
        style={floating && float ? { left: float.x, top: float.y, width: float.w, height: float.h } : { width }}
        {...historyInput}
      >
        <div className="notes-header" title={floating ? 'Drag to move. Drop on the right edge to dock' : 'Drag out over the Map to pop out'} {...header}>
          <DotsSixIcon size={16} className="muted" />
          <strong>Notes</strong>
          <span className="notes-header-fill" />
          {floating ? (
            <button className="small" title={'Dock to the right side\nOr drag this bar to the right edge'} onClick={dock}>
              <SidebarSimpleIcon mirrored size={14} /> Dock
            </button>
          ) : (
            <button className="small" title={'Pop out over the Map\nOr drag this bar out over the Map'} onClick={popOut}>
              <PictureInPictureIcon size={14} /> Pop out
            </button>
          )}
          <button className="icon" onClick={onClose} title="Close the Notes" aria-label="Close Notes">
            <XIcon size={16} />
          </button>
        </div>
        {!listError && (
          <NotesTree
            // A new folder starts a new Undo list: the old one's steps would act on the new folder's files.
            key={folder ?? ''}
            folder={folder}
            entries={entries}
            current={current}
            shown={showTree}
            onShow={setShowTree}
            onOpen={open}
            onSearch={onSearch}
            onChooseFolder={onChooseFolder}
            onImportNotion={onImportNotion}
            ask={ask}
            onError={onError}
            refresh={refresh}
            filesAdded={filesAdded}
            // A move reloads the open Note (it may move, or have its links rewritten), so save its edits first rather than drop them; the Item windows' likewise.
            beforeMove={async () => (await saveNow.current()) && onBeforeMove()}
            beforeDelete={async (path) => (!current || !under(current, path) || (await saveNow.current())) && onBeforeMove(path)}
            afterMove={(from, to) => {
              onMoved(from, to)
              replace((h) => (inTrash(to) ? removeFromHistory(h, from) : moveInHistory(h, from, to)))
              if (!inTrash(to)) reload()
            }}
          />
        )}
        <div className="notes-main">
          <div className="notes-toolbar">
            <button className="icon" aria-label="Back" disabled={history.at <= 0} title="Back (Alt+←, mouse Back)" onClick={() => void navigate(back)}>
              <ArrowLeftIcon size={16} />
            </button>
            <button className="icon" aria-label="Forward" disabled={history.at >= history.paths.length - 1} title="Forward (Alt+→, mouse Forward)" onClick={() => void navigate(forward)}>
              <ArrowRightIcon size={16} />
            </button>
            <span className="notes-crumb" title={current ?? undefined}>
              {current && current.replace(/\.md$/i, '').split('/').join(' / ')}
              {dirty && ' •'}
            </span>
            {current && (
              <>
                {vault && (
                  <button className="icon" aria-label="Open in Obsidian" title="Open in Obsidian" onClick={() => void api.openInObsidian(current).then(check)}>
                    <ArrowSquareOutIcon size={16} />
                  </button>
                )}
                {!isImagePath(current) && (
                  <button className="primary small" disabled={!dirty} onClick={() => void save()} title="Save (Ctrl+S)">
                    <FloppyDiskIcon size={14} /> Save
                  </button>
                )}
              </>
            )}
          </div>
          <div className="notes-body">
            {listError ? (
              <div className="notes-missing">
                <p>{folder ? listError : 'This Project has no Notes folder yet.'}</p>
                <button className="primary" onClick={onChooseFolder}>
                  Choose Notes folder
                </button>
              </div>
            ) : current ? (
              <section className="note-view" aria-label={`Note ${current}`} onFocus={onEditorFocus}>
                {isImagePath(current) ? (
                  <NoteImage path={current} />
                ) : (
                  text !== null &&
                  loaded === current && (
                    <NoteView
                      key={`${current} ${viewLoads}`}
                      path={current}
                      text={text}
                      paths={paths}
                      heading={heading}
                      onChange={setDraft}
                      onSave={() => void save()}
                      onFollowLink={(path, name) => void open(path).then((ok) => ok && setHeading(name ? { name } : null))}
                      onCreateNote={(path) => void api.createNote(path).then(async (r) => check(r) && (await refresh(), void open(path)))}
                      onFilesAdded={(added) => (void refresh(), onFilesAdded(added))}
                      onError={onError}
                    />
                  )
                )}
              </section>
            ) : (
              <p className="muted">Pick a Note from the tree.</p>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}
