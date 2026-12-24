#!/bin/bash
# Build JalSuraksha and install it on a USB-connected iPhone with a free Apple ID.
# Needs Xcode, signed in under Xcode > Settings > Accounts. Free signing lasts
# 7 days: run this again to renew it.
#
# Push entitlements are left out because free accounts cannot use them, so this
# build has no lock-screen siren. Xcode reads them from the project even when the
# setting is blanked on the command line, so this builds a temporary copy of the
# project without them. The real project is not changed.
#
# Optional: TEAM_ID=XXXXXXXXXX (several teams), BUNDLE_ID=... (ID already taken).
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

xcodebuild -version >/dev/null 2>&1 || die "Xcode is not ready. Open Xcode once, then try again."
[ -d node_modules/@capacitor/ios ] || die "Dependencies are missing. Run: npm ci"

TEAM_ID="${TEAM_ID:-}"
if [ -z "$TEAM_ID" ]; then
  teams=$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null \
    | sed -nE 's/.*teamID = "?([A-Z0-9]{10})"?;.*/\1/p' | sort -u || true)
  [ -n "$teams" ] || die "No Apple ID found in Xcode. Add it in Xcode > Settings > Accounts, then run this again."
  [ "$(printf '%s\n' "$teams" | wc -l)" -eq 1 ] \
    || die "Several teams found: $(echo $teams). Run again with TEAM_ID=<one of them> in front."
  TEAM_ID=$teams
fi

say "Looking for your iPhone"
tmp=$(mktemp -d)
FREE_PROJECT=ios/App/App-free-signing.xcodeproj
trap 'rm -rf "$tmp" "$FREE_PROJECT"' EXIT
xcrun devicectl list devices --json-output "$tmp/devices.json" >/dev/null \
  || die "Xcode could not list devices. Open Xcode, let it finish setting up, then try again."
UDID=$(node -e '
  const { result } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const found = (result.devices ?? []).filter((d) =>
    d.hardwareProperties?.deviceType === "iPhone" &&
    d.hardwareProperties?.reality !== "virtual" &&
    d.connectionProperties?.transportType === "wired");
  if (found.length === 1) console.log(found[0].hardwareProperties.udid);
  else console.error(`Found ${found.length} iPhones connected by cable.`);
' "$tmp/devices.json")
[ -n "$UDID" ] || die "Connect exactly one iPhone by cable, unlock it and tap Trust This Computer."

say "Preparing the iOS project"
npx cap sync ios
rm -rf "$FREE_PROJECT"
cp -R ios/App/App.xcodeproj "$FREE_PROJECT"
sed '/CODE_SIGN_ENTITLEMENTS = /d' ios/App/App.xcodeproj/project.pbxproj >"$FREE_PROJECT/project.pbxproj"
# The scheme names the project it builds: point it at the copy.
SCHEME=xcshareddata/xcschemes/App.xcscheme
sed 's/container:App\.xcodeproj/container:App-free-signing.xcodeproj/' "ios/App/App.xcodeproj/$SCHEME" >"$FREE_PROJECT/$SCHEME"

say "Building and signing (the first build takes several minutes)"
DD="$HOME/Library/Developer/Xcode/DerivedData/JalSuraksha-install"
LOG="$HOME/Library/Logs/jalsuraksha-iphone-build.log"
args=(-project "$FREE_PROJECT" -scheme App -configuration Release
  -destination "id=$UDID" -derivedDataPath "$DD"
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration
  "DEVELOPMENT_TEAM=$TEAM_ID" CODE_SIGN_STYLE=Automatic)
[ -z "${BUNDLE_ID:-}" ] || args+=("PRODUCT_BUNDLE_IDENTIFIER=$BUNDLE_ID")
if ! xcodebuild "${args[@]}" build >"$LOG" 2>&1; then
  grep -E 'error:' "$LOG" | sort -u | head -15 >&2 || tail -20 "$LOG" >&2
  die "The build failed. Full log: $LOG"
fi

say "Installing on the iPhone (keep it unlocked)"
xcrun devicectl device install app --device "$UDID" "$DD/Build/Products/Release-iphoneos/App.app" \
  || die "The install failed. Check that Developer Mode is on and the iPhone is unlocked."

say "Installed. If it will not open: Settings > General > VPN & Device Management > trust your Apple ID."
