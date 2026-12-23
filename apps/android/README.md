# Fendora for Android

A Trusted Web Activity: the app opens `https://fendoraworld.com` full screen in
the phone's own browser engine (Chrome, or another supporting browser). There
is no second copy of the shop, checkout or rules, so a website deploy updates
the app too. Paystack and bank card checks run in the real browser, never in an
embedded WebView.

| Build | App id | Use |
| --- | --- | --- |
| `pilot` | `com.fendoraworld.app.test` | "Fendora Test", installed directly on testers' phones |
| `release` | `com.fendoraworld.app` | Future Play Store app; unsigned until Play signing is set up |

The test app opens the **live** site. Orders and payments made in it are real.

## Build

Needs JDK 17+ and the Android SDK (platform 36), with `ANDROID_HOME` set.

```bash
export FENDORA_ANDROID_KEYSTORE=/path/to/fendora-test.jks
export FENDORA_ANDROID_KEYSTORE_PASSWORD=...
export FENDORA_ANDROID_KEY_ALIAS=fendora-test
./gradlew :app:assemblePilot   # app/build/outputs/apk/pilot/app-pilot.apk
```

If the test app crashes or the phone's browser does not take over within 10
seconds, it shows a page with the reason to screenshot. Only the `pilot` build
has this.

Never commit a keystore, its password or an APK. Without the variables the
pilot build uses the machine's debug key: it installs, but the site will not
recognise it. Raise `versionCode` for every build handed to a tester.

## Full screen and links

The site vouches for the app at `/.well-known/assetlinks.json`, generated from
`apps/web/src/lib/android-app.ts`. Until that is deployed, or if the app is
signed with a key not listed there, the app works but shows an address bar.
Android checks at install time for links, so reinstall after the first deploy.
