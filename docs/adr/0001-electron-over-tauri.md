# Electron over Tauri

DnD Splitter must render identically on Linux and Windows and drive a fullscreen window on a chosen second display. Tauri uses the OS web engine, which on Linux is WebKitGTK with known canvas/WebGL performance and rendering quirks, so we chose Electron for its bundled Chromium despite the larger install size, which does not matter for a tool used by one group.
