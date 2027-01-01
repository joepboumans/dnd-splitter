// Runs in the main process before the app does (withApp's `before`), as a test can only reach it once it has started. Keeps
// every Map image a window asks for in `globalThis.mapImageAsks`, and holds the app's fonts back until the first: the Map's
// drawing waits for those, so an image asked for meanwhile was asked for while the drawing started.
const { app, ipcMain, session } = require('electron')

/** After this long the fonts come anyway, so a window that asks for its images only then still starts. */
const HELD_MS = 4000

const asks = (globalThis.mapImageAsks = { imageIds: [], whileStarting: false })
let letGo
const released = new Promise((resolve) => (letGo = resolve))
app.whenReady().then(() => {
  setTimeout(letGo, HELD_MS)
  session.defaultSession.webRequest.onBeforeRequest((request, answer) => {
    if (!request.url.endsWith('.woff2')) return answer({})
    asks.fontsHeld = true
    void released.then(() => answer({}))
  })
  void released.then(() => (asks.released = true))
})

const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) =>
  handle(channel, (event, ...args) => {
    if (channel === 'map:image') {
      if (!asks.released && asks.fontsHeld) asks.whileStarting = true
      asks.imageIds.push(args[0])
      letGo()
    }
    return listener(event, ...args)
  })
