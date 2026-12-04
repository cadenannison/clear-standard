# ios/: iPhone client

A native SwiftUI app for the clinic twin. It calls the orchestrator API directly and has four
tabs:

- **Twin:** type a question or pick a suggestion, watch the twin loading loop with the real
  progress steps and run counter, and read the Evidence Packet. Under each answer: thumbs up and
  down (kept on the device, sent nowhere), copy, share, and run again with cameras the other way.
  Camera sensors and the run count are in the toolbar menu.
- **Reports:** a sample list of scheduled reports. The list is mocked; opening a report runs
  its experiment on the twin, so the figures inside are real results.
- **Alerts:** a sample alert feed, plus "Send a test alert", which runs the OR-3 experiment and
  raises a notification with that result's headline. Tapping an alert opens the question.
- **Settings:** API address, defaults, and a link that opens the full web demo in a web view.

The animations are the rendered loops from `web/twin-animation` (copies in
`ClinicTwin/Media/`, see the README there).

## Question routing

Typed questions go through the web UI's own router. `ClinicTwin/Router/router.js` is generated
from `web/src/lib/router.ts` and runs in JavaScriptCore, so the phone and the browser accept and
refuse the same questions. After changing the web router:

```bash
node ios/scripts/sync-router.mjs          # regenerate (needs `npm install` in web/)
node ios/scripts/sync-router.mjs --check  # fail if the copy has drifted
```

The app icon is drawn by `swift scripts/make-icon.swift` (run from `ios/`): the four-square mark
from the web UI header.

## Run it in the simulator

Needs Xcode and XcodeGen (`brew install xcodegen`). Start the API first (`make dev-api`), then:

```bash
make ios        # generates ios/ClinicTwin.xcodeproj, builds, installs and launches on iPhone 17
```

The simulator shares the Mac's localhost, so the default API address (`http://127.0.0.1:8000`)
works as it is.

## Run it on a phone

Open `ios/ClinicTwin.xcodeproj` in Xcode, pick your team under Signing & Capabilities, plug the
phone in and press Run. Then set the API address in the app's Settings tab to one the phone can
reach: the Mac's address on the same Wi-Fi (start the API with `--host 0.0.0.0`), or the team's
shared endpoint. Getting the app onto someone else's phone needs their device connected to a Mac
with Xcode, or TestFlight through a paid Apple Developer account.

## Alerts and links

- **Test alert:** Alerts tab. A local notification, raised 5 seconds after the experiment runs.
- **Simulated remote push:** `xcrun simctl push booted dev.clinictwin.app ios/push/or3.apns`
  (allow notifications in the app first). The body text in that file is a sample, not a result.
- **Links and launch options:** `clinictwin://ask?scenario=or3_bottleneck`, or launch with
  `-ask or3_bottleneck`, open the app on a question. `-say "<text>"` sends typed text, and
  `-tab reports|alerts|settings` opens a tab.

Remote push to real phones is not set up. It needs an Apple Developer account with a push key and
a sender service; neither is in this repository.
