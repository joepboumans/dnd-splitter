# Native Linux runs the app through XWayland

The app is played on an Ubuntu laptop, and Ubuntu's desktop is Wayland. Under Wayland an app cannot choose which monitor a window goes to, so the app could not put the Player Screen Fullscreen on the Player Display the DM picked. On native Linux the app runs Electron through XWayland, the X11 compatibility layer, where window placement works.

## Consequences

- WSL is a testing setup only and stays on Wayland, because WSLg's X11 path crashes Electron's GPU process. There the DM drags the Windowed Player Screen to a monitor by hand, and picking a monitor does not always work.
- If Electron or the compositor later lets Wayland apps target an output, this can be revisited.
