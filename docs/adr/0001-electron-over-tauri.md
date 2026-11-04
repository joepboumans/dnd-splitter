# Electron over Tauri

DnD Splitter must render identically on Linux and Windows and drive a fullscreen window on a chosen second display. Tauri uses the OS web engine. On Linux that is WebKitGTK, which has known canvas and WebGL performance problems and rendering quirks. We chose Electron for its bundled Chromium. Its install size is larger, but that does not matter for a tool one group uses.
