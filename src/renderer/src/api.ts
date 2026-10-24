import type { DndSplitterApi } from '../../shared/api'

declare global {
  interface Window {
    dndSplitter: DndSplitterApi
  }
}

export const api = window.dndSplitter
