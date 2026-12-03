#!/usr/bin/env bash
# Installs the app from a disk image the way a user would (copy it out of the mounted image), checks
# its code signature, launches it and waits for its window to load the built renderer. A live process
# is not enough: a main-process crash shows an error dialog and keeps the process alive, so this reads
# the open pages over the remote debugging port instead. CI runs it on macOS for every pull request.
#
# Usage: bash scripts/smoke-test-mac-app.sh path/to/TableTop-Timeline-mac-arm64.dmg
set -euo pipefail

dmg="$1"
work="$(mktemp -d)"
mnt="$work/image"
port=9222

app_pid=""
# shellcheck disable=SC2317  # runs via the EXIT trap
cleanup() {
  if [[ -n "$app_pid" ]]; then kill "$app_pid" 2>/dev/null || true; fi
  if [[ -f "$work/app.log" ]]; then cat "$work/app.log"; fi
  if [[ -d "$mnt" ]]; then hdiutil detach -force "$mnt" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mnt" >/dev/null
found="$(find "$mnt" -maxdepth 1 -name '*.app' | head -n 1)"
[[ -n "$found" ]] || { echo "No .app found in $dmg"; exit 1; }
name="$(basename "$found")"
cp -R "$mnt/$name" "$work/"
# Detaching right after the copy can report "resource busy"; retry once after a short wait.
hdiutil detach "$mnt" >/dev/null || { sleep 2; hdiutil detach -force "$mnt" >/dev/null; }

app="$work/$name"
plist="$app/Contents/Info.plist"
codesign --verify --deep --strict --verbose=2 "$app"
# codesign writes to stderr; "|| true" keeps a grep with no matches from failing the script.
codesign --display --verbose=2 "$app" 2>&1 | grep -E '^(Identifier|Signature|CodeDirectory)' || true
echo "Minimum macOS: $(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$plist")"

exe="$app/Contents/MacOS/$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")"
"$exe" --user-data-dir="$work/user-data" --remote-debugging-port="$port" >"$work/app.log" 2>&1 &
app_pid=$!

# A packaged app loads file://.../dist/index.html; a failed load shows a chrome-error:// page instead.
for _ in $(seq 1 60); do
  kill -0 "$app_pid" 2>/dev/null || { echo "The app exited during launch"; exit 1; }
  pages="$(curl -fsS "http://127.0.0.1:$port/json/list" 2>/dev/null || true)"
  if [[ "$pages" == *dist/index.html* ]]; then
    sleep 5
    kill -0 "$app_pid" 2>/dev/null || { echo "The app exited after loading"; exit 1; }
    echo "The app launched and loaded its window"
    exit 0
  fi
  sleep 1
done
echo "No window loaded within 60 seconds"
exit 1
