# react-native-mwa-reference

Example of a React Native app that hosts EGYM micro web apps (MWAs) in Ionic Portals and exposes native mobile features to them. It does what [ios-mwa-reference](https://github.com/egym/ios-mwa-reference) and [android-mwa-reference](https://github.com/egym/android-mwa-reference) do, in a plain React Native CLI app with TypeScript and the new architecture, without Expo.

This branch is a proof of concept: the app takes Portals, Capacitor and the Capacitor plugins from the EGYM MWA SDK `@egym-private/mwa-sdk`, which it installs with the navigation plugin `@egym-private/capacitor-mwa-navigation` from EGYM's private npm registry on JFrog. See "EGYM MWA SDK packages" below.

## What the app does

- The home screen has four buttons: "Workouts MWA", "Bioage MWA", "NFC MWA" and "Reference MWA".
- Each button calls `EgymMwa.open` from `@egym-private/mwa-sdk/react-native` for one Appflow app: Workouts `851e0894`, Bioage `068a3720` or NFC `dcbe378a` on the channel `reference`, or the web reference MWA `9d727e58` on the channel `develop`, with a sample initial context. See `src/mwas.ts` and `src/MwaHome.tsx`.
- The web reference MWA demos the EGYM plugins. Its page "Test MWA Navigation" opens NFC through the `EgymMwaNavigation` plugin with one tap (egym/mwa-reference#45; until that is deployed to `develop`, the page is not there).
- The package shows the MWA in its own native full-screen screen, with its `EgymMwaNavigation` plugin and the nine Capacitor plugins that EGYM MWAs need. It closes the screen when the MWA sends `dismiss`, and on Android back. The app writes no code for this.
- With a local `bma-login.json`, the app first logs in as a BMA user, for EGYM testing. See "Log in as a BMA user" below.
- Above the buttons, a profile picker chooses who Workouts and Bioage run as: the sample context, or an ext-1 or production test member from a local profile file. See "RMWA mode" below.

## Versions

- React Native 0.87.1.
- `@ionic/portals-react-native` 0.10.0-beta.0, pinned exactly. It is the newest release of the SDK and the first one that uses Portals 0.13.1 or later on Android, which needs no Portals key. The `latest` release, 0.9.1, uses `io.ionic:portals:0.13.0-rn.1` on Android, which still asks for a key. The beta is built on React Native 0.87.1. Move to the stable release when it ships.
- Ionic Portals 0.13.2 on iOS (CocoaPods) and 0.13.1 on Android, as the SDK asks.
- `@egym-private/mwa-sdk` 0.2 and `@egym-private/capacitor-mwa-navigation` 0.3. Capacitor 8, Live Updates 0.5 and the Capacitor plugins come from `@egym-private/mwa-sdk`.

No Portals key is needed. npm needs a JFrog token for the two EGYM packages, see "Build from a fresh clone". No key, token or password is stored in this repo.

## Build from a fresh clone

You need:

- Node 22.13 or newer. React Native 0.87 supports Node 22.13 and later 22 releases, 24.3 and later 24 releases, and 26 or newer.
- A read-only token for EGYM's private npm registry on JFrog. EGYM gives it to partners. An EGYM developer uses their own JFrog token.
- For iOS: Xcode with an iOS Simulator, and Ruby with Bundler for CocoaPods.
- For Android: JDK 21 and the Android SDK, both from Android Studio. Set `JAVA_HOME`, on macOS `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`, and `ANDROID_HOME`, on macOS usually `export ANDROID_HOME="$HOME/Library/Android/sdk"`. The first build downloads the NDK and the SDK parts it needs.

Steps:

1. Set `EGYM_NPM_TOKEN` to the JFrog token in the shell. The `.npmrc` file points the `@egym-private` scope at EGYM's registry and reads the token from that variable, so never put the token in a committed file. Then install the npm packages:
   ```bash
   npm ci
   ```
   An `E401` or `E404` error for an `@egym-private` package means that `EGYM_NPM_TOKEN` is missing or not valid.
2. For iOS, install the pods:
   ```bash
   bundle install
   cd ios && bundle exec pod install && cd ..
   ```
3. Start Metro, which serves the JavaScript of debug builds:
   ```bash
   npm start
   ```
4. In a second terminal, build and run the app on a booted iOS Simulator or a running Android emulator:
   ```bash
   npm run ios
   npm run android
   ```

Run `npm ci` again after any change to `package.json` or `package-lock.json`, and `bundle exec pod install` for iOS, because Xcode and Gradle build the plugin code inside `node_modules`. If `pod install` cannot find a pod version, run `bundle exec pod install --repo-update`.

Before each open the package syncs the MWA's live update, as the BMA apps do, so the first open on a fresh install shows no empty or error page: a loading view with a close button shows until the newest build is on the device. An open during a running download waits for that download. The sync waits at most 30 seconds; after that, or when it fails, the package shows the build already on the device, and with none it shows "Try again" and "Close". On iOS, the first tap on the back arrow of an MWA can do nothing; tap it again.

## Log in as a BMA user (optional, EGYM internal)

By default the app opens the MWAs with the sample context and no login. For EGYM testing, it can first log in as a member of a BMA (Galaxy) brand and then open Workouts and NFC as that member, the way the BMA apps do:

1. Copy the example file in the repo root:
   ```bash
   cp bma-login.example.json bma-login.json
   ```
2. Set its three keys to the values of an EGYM test environment:
   - `galaxyURL`: the Galaxy host of the member's brand.
   - `mwaApiURL`: the mwa-api host of the same environment. Workouts and NFC send every request there.
   - `liveUpdateChannel`: the Appflow channel that Workouts and NFC load from.
3. Restart Metro (`npm start`) and run the app. It starts with "Auth as BMA user". Log in with the member's email and password.

After the login, Workouts and NFC open on the channel from the file with `clientId` `egym`, the MWA token as `authToken`, the mwa-api host as `url`, the member's home gym as `gymLocation`, the email, `language` `en-US`, `preferences` `{}` and `linking` `{ status: 'linked', egymEmail }`. The context leaves out `emailJWT`, because the key alone turns on the MWA's consent guard, and `mwaProtocolVersion`, because this app does not handle `trackEvent`. Bioage keeps the sample context and the channel `reference`.

How it works:

- `src/bmaLogin/config.ts` reads the file with a `require` inside `try`. Metro treats such a require as optional: it bundles the file when it exists and builds without it when it does not, and the app then starts as described above. Metro looks for the file when it starts, so restart Metro after you add or delete the file. A release build takes the file that exists when it is built. A file with an empty key stops the app with a message that names the key.
- The login makes the two Galaxy calls of the BMA apps: the member login `POST /np/exerciser/login`, then `GET /np/micro-web-app/v1.0/exercisers/{uuid}/tokens/FLS` with the session of the login (`src/bmaLogin/galaxy.ts`).
- The app keeps Galaxy's session cookies in memory and sends them with each token call itself. The platform cookie store cannot keep them: on Android, each Capacitor Portal clears the session cookies of the WebView cookie store when it starts, and React Native's `fetch` uses the same store.
- When an MWA asks for a new token (type `authToken` on the topic `subscription`), the app gets one from Galaxy and publishes it on the topic `authToken`. The package relays the request from its screen to the app and the answer back. The next open starts with the new token. When Galaxy answers with 401 or 403, the session has ended: the app calls `EgymMwa.close()`, so every package screen closes, and goes back to the login.
- The token goes out through `PortalsStringPublisher`, a small native module of this app (`PortalsStringPublisher.kt`, `PortalsStringPublisher.swift`). The SDK's `publish` wraps every value as `{ message: value }`, but the MWAs read the `authToken` topic as a plain string.

The password goes only to Galaxy and is never stored or logged; iOS may offer to save it, as for any login form. The token and the session cookies stay in memory, so a new app start shows the login again. Never commit `bma-login.json`, a user, a password or a host name. To go back to the sample context, delete the file and restart Metro.

## RMWA mode (optional, EGYM internal)

By default, Workouts and Bioage open with the sample context. In the RMWA mode they open as a real member of a partner brand on ext-1, the way a partner app that passes a `memberId` opens them. The member comes from a local profile file with a short-lived signed token. This repo is public, so the key, the token and the member IDs never go into git. Production test members work the same way; see "Production profiles" below.

1. Get the ext-1 signing key once. In egym/mwa-api, run:
   ```bash
   ./scripts/setup-member-id-test-key.sh
   ```
   It saves the key at `~/.egym/member-id-jwt/egym-member-id-ext-1.key`. The key stays there.
2. Write a profile in this repo:
   ```bash
   scripts/rmwa-profile.sh --profile ext-1-rmwabrand --client-id rmwabrand --gym-location 999 --member-id <member id> --email <member email> --channel rmwadevelop
   ```
   The script signs a token for the member and writes `rmwa-profiles/ext-1-rmwabrand.rmwa-profile.json`. `--email` is the member's email: the MWAs need it next to the token to sign the member in. `--channel` is the live update channel of the MWAs; it is `reference` when you leave it out. Run `scripts/rmwa-profile.sh --help` for all options.
3. Reload the app: press `r` in the Metro terminal. If you just made the `rmwa-profiles` folder, restart Metro first (`npm start`). A release build takes the files that exist when it is built.
4. On the start screen, under "Profile", pick the profile. "Sample context" is the default.

Workouts and Bioage then open on the profile's channel with `clientId`, `gymLocation`, `email` and `memberId` from the file, plus `url`, `language` `en-US` and `measurementSystem` `METRIC`. `url` is the mwa-api host of the profile's environment: `https://mwa-api.ext-1.test.co.egym.coffee` for `ext-1`, `https://mwa-api.int.api.egym.com` for `production`. NFC and the reference MWA keep the sample context.

Tokens expire:

- A token lasts 1 hour by default and at most 24 hours (`--ttl 8h`, for example). The screen shows when the selected token expires.
- After that, the app does not open Workouts or Bioage with that profile. Run `scripts/rmwa-profile.sh --refresh`, which signs a new token for every profile file with the key of its environment, and reload the app.

### Production profiles

A production profile opens the MWAs as a production test member. It reaches real production services, so use only the listed test members.

1. Get the production signing key once. In egym/mwa-api, run:
   ```bash
   ./scripts/setup-member-id-test-key.sh --production
   ```
   It saves the key at `~/.egym/member-id-jwt/egym-member-id-prod.key`. `--key` or `$EGYM_MEMBER_ID_KEY` override this path.
2. Find the test members in egym/mwa-api (private), in `deployment/helm-chart/values-prod-co-prod.yaml` under `general.vars.passwordlessJwt.egymKey.members`. For each entry, the client ID is its `issuer`, the gym location is its `partnerLocationId` and the member ID is its `memberId`.
3. Write the profile. The production channel of a partner is `<client id>production`. Any address works as the email, for example one at `example.com`:
   ```bash
   scripts/rmwa-profile.sh --environment production --profile production-<client id> --client-id <client id> --gym-location <partner location id> --member-id <member id> --email <placeholder email> --channel <client id>production
   ```
   The script prints a warning, because the token works on production.
4. Reload the app and pick the profile. Its detail line starts with `production:`.

The accounts of these test members link without the emailed code: no email is sent, and any code works.

Production accepts this key only after egym/mwa-api#980 is merged and released to production. Until then, the sign-in fails on production.

The app lists a file that it cannot use, with the reason: a version other than 1, an environment other than `ext-1` or `production`, a missing, blank or unknown field, or a `memberId` that is not a token with an expiry. It never falls back to another member.

The file format, the same in the iOS and Android reference apps. `environment` is `ext-1` or `production`:

```json
{
  "version": 1,
  "profileId": "ext-1-rmwabrand",
  "environment": "ext-1",
  "channel": "rmwadevelop",
  "context": {
    "clientId": "rmwabrand",
    "gymLocation": "999",
    "email": "<member email>",
    "memberId": "<signed member id token>"
  }
}
```

Rules:

- Never commit a profile file, a token, a key, a member ID, a location ID or a member email. Git ignores `rmwa-profiles/` and every `*.rmwa-profile.json` file.
- A build made while profile files exist carries their tokens. Do not share it.
- With `bma-login.json`, the app shows the BMA login as before and no profile picker. Delete the file to use the RMWA mode.

How it works: `src/rmwa/profileFiles.ts` reads the folder with Metro's `require.context`, which `metro.config.js` turns on. Without the folder the list is empty, and the app builds and runs as before. `src/rmwa/profiles.ts` checks each file and reads the token's `exp` without checking the signature; the backend checks it. `scripts/rmwa-profile.test.sh` tests the script with throwaway keys.

To run an MWA from a local dev server instead of a channel: `EgymMwa.open` takes a channel, not a URL, so use Ionic Portals dev mode in a debug build. The SDK names the Portal of an opened MWA `egym-mwa-host-<appId>` on iOS and Android, for example `egym-mwa-host-851e0894` for Workouts. With the Portals CLI:

```bash
portals serve ios --application <path to the built .app> --dev-server http://localhost:<port> --portal-name egym-mwa-host-851e0894
portals serve android --application <path to the .apk> --dev-server http://10.0.2.2:<port> --portal-name egym-mwa-host-851e0894
```

This app does not have code for it, and it has not been tried with this app yet.

## Capacitor plugins

The package screen registers the package's own plugin list. A Capacitor plugin that the EGYM MWAs need goes into the package, not into this app.

Android takes Capacitor core only from `@capacitor/android` in `node_modules`, and `android/app/build.gradle` excludes the copy that Portals brings from Maven, so the app holds one Capacitor core.

## Android: system bars and the keyboard

The package screen is its own activity. It pads the system bars and the keyboard itself and sets the Capacitor config of its Portal, so this app needs no Portal config.

## EGYM MWA SDK packages

`@egym-private/mwa-sdk` carries Capacitor 8, Ionic Portals 0.13, Live Updates 0.5, nine Capacitor plugins (Preferences, App, Haptics, Keyboard, Status Bar, Browser, Device, community SQLite and the EGYM NFC wallet plugin) and two ways to open an MWA full screen: the open call `EgymMwa.open`, which this app uses, and the plugin `EgymMwaNavigation` of `@egym-private/capacitor-mwa-navigation`, with which an MWA can open another MWA (today only NFC, `dcbe378a`). The package closes both on `dismiss`, so the host writes no live update or `dismiss` code. Both packages come from egym/lib-mwa-sdk, and the SDK README there has the install guide for hosts.

What this branch changes in the host:

- `package.json` lists both packages, as the install guide says, in place of the app's own `@capacitor/core`, Preferences, SQLite and NFC wallet entries. `.npmrc` points the `@egym-private` scope at JFrog.
- `src/MwaHome.tsx` calls `EgymMwa.open` from `@egym-private/mwa-sdk/react-native`, a module that imports nothing from `@capacitor/core`. The app shows no `PortalView` of its own.
- iOS: React Native autolinking adds the SDK's pod `EgymMwaSdk` with its default subspec `Core`. The `Podfile` adds the subspec `ReactNative`, which holds the native module behind `EgymMwa.open`, and the navigation plugin, SQLite and the NFC wallet plugin from `node_modules`, because CocoaPods trunk has none of them. It gives SQLCipher and CapacitorKeyboard module maps, which the package's Swift pods need when pods build as static libraries, and raises the deployment target of the SQLCipher and ZIPFoundation pods from 12.0 to 15.0, which Xcode 27 needs.
- Android: `settings.gradle` includes the Gradle modules of both packages, SQLite and the NFC wallet plugin from `node_modules`. `app/build.gradle` depends on `:egym-mwa-sdk`. React Native autolinking finds the SDK's native module through its `react-native.config.cjs` and adds `EgymMwaReactNativePackage` to the app's package list.

Host lines that stay with the package:

- `.npmrc`, with the `@egym-private` registry and the `EGYM_NPM_TOKEN` line.
- iOS: the `ReactNative` subspec line, the three `:path` pods, the two `:modular_headers` pods and the deployment target fix in the `Podfile`, and the existing dynamic framework setting for Capacitor.
- Android: the `include` and `projectDir` lines, because only the app's `settings.gradle` can add Gradle projects; `@capacitor/android` and the `:capacitor-android` project, because the SQLite module depends on it; the exclude of the Capacitor core from Maven, because the Portals that the SDK brings from Maven would add a second core.

The NFC MWA calls the wallet plugin as `CapacitorNFCPassWallet`: on its home screen it asks `isWalletAvailable` and shows "Add to Google Wallet" or "Add to Apple Wallet" only when the answer is true. When that button shows, the plugin works in this app.

The Workouts and NFC builds on the channel `reference` predate the MWAs' CSS safe area fallback and pad a fixed 40px, so with the package they show 40px more at the top and 20px more at the bottom. Newer builds pad once.

## Try the navigation plugin without a login

Call `open` from the Workouts WebView. On Android, open Workouts, connect Chrome DevTools to its WebView (`chrome://inspect`) and run:

```js
const context = JSON.parse(AndroidInitialContext.initialContext()).value;
Capacitor.Plugins.EgymMwaNavigation.open({
  appId: 'dcbe378a',
  channel: 'reference',
  startingRoute: '/nfc/home',
  initialContext: { ...context, startingRoute: '/nfc/home' },
}).then(console.log, console.error);
```

On iOS, use the Simulator's WebKit inspector (Safari, Develop menu) on the Workouts WebView of a debug build, and pass `{ ...window.portalInitialContext.value, startingRoute: '/nfc/home' }` as `initialContext`.

NFC opens full screen. Its back arrow resolves the call with `closedBy: 'dismiss'`, and Android back with `closedBy: 'back'`. A second call while NFC is up rejects with `BUSY`, and a call for another app id rejects with `NOT_ALLOWED`.

## Notes

- Checks: `npm run lint`, `npx tsc --noEmit`, `npm test` and `scripts/rmwa-profile.test.sh`. Jest does not bundle the app, so also run `npx react-native bundle --platform android --dev true --entry-file index.js --bundle-output /tmp/app.bundle.js` after a change to the package or to `metro.config.js`.
