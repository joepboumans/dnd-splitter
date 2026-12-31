#!/bin/sh
# Starts the packaged app on Linux. Packaging gives this script the executable's name and Electron `.bin` behind it
# (after-pack.mjs). On a native Wayland desktop it has Electron go through XWayland (ADR 0007). Electron picks its display
# backend before any app code runs, and an AppImage can't start itself again: app.relaunch starts a helper from inside the
# AppImage's mount, which is gone once the app has closed (#501).
#
# The rule for the switches is electronDisplaySetup's in electronDisplay.mjs, written once more in shell: change both.
# after-pack.test.ts compares the switches.

# In a subshell, so that Electron gets the DM's own environment.
needs_xwayland() (
  [ -n "$DISPLAY" ] || exit 1
  [ -n "$WAYLAND_DISPLAY" ] || [ "$XDG_SESSION_TYPE" = wayland ] || exit 1

  # WSL stays on Wayland. DND_SPLITTER_PROC_VERSION is for the tests, which also run there.
  [ -z "$WSL_DISTRO_NAME" ] || exit 1
  kernel=
  { read -r kernel < "${DND_SPLITTER_PROC_VERSION:-/proc/version}"; } 2> /dev/null
  case $kernel in *[Mm][Ii][Cc][Rr][Oo][Ss][Oo][Ff][Tt]*) exit 1 ;; esac

  # The DM's own choice holds. Electron reads no switches behind `--`.
  for arg; do
    case $arg in
      --) break ;;
      --ozone-platform=*) exit 1 ;;
    esac
  done
  exit 0
)

if needs_xwayland "$@"; then
  set -- --ozone-platform=x11 "$@"
fi
exec "$(readlink -f "$0").bin" "$@"
