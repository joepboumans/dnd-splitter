# Native Linux runs the app through XWayland

The app is played on an Ubuntu laptop, and Ubuntu's desktop is Wayland. Under Wayland an app cannot choose which monitor a window goes to, so the Player Screen could not be put Fullscreen on the Player Display the DM picked. On native Linux the app therefore runs Electron through XWayland (the X11 compatibility layer), where window placement works.

## Consequences

- WSL is a testing setup only and stays on Wayland, because WSLg's X11 path crashes Electron's GPU process. There the DM drags the Windowed Player Screen to a monitor by hand; picking a monitor is best effort.
- If Electron or the compositor later lets Wayland apps target an output, this can be revisited.
