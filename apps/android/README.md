# Fendora for Android

The app shows `https://fendoraworld.com` in its own window (an Android WebView),
not in Chrome. There is no second copy of the shop, checkout or rules, so a
website deploy updates the app too. Native screens can replace pages one by one.

- `LinkPolicy` decides what opens in the app. Only Fendora does, plus Paystack
  and bank pages between opening Paystack and returning to Fendora. Everything
  else goes to the phone's browser, dialler, email or WhatsApp.
- Paystack documents this setup:
  <https://paystack.com/docs/guides/using_the_paystack_checkout_in_a_mobile_webview/>.
  While paying, a bar shows the site's address and a Close button. The app never
  decides whether a payment succeeded; the Fendora checkout page asks the server.
- The app keeps its own sign-in, separate from Chrome's.
- Web requests carry `FendoraApp/<version>` in the user agent.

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
./gradlew :app:testReleaseUnitTest
./gradlew :app:assemblePilot   # app/build/outputs/apk/pilot/app-pilot.apk
```

If the test app crashes, it shows a page with the reason to screenshot. Only the
`pilot` build has this.

Never commit a keystore, its password or an APK. Without the variables the
pilot build uses the machine's debug key: it installs, but Fendora links will
not open in it. Raise `versionCode` for every build handed to a tester.

## Fendora links

Android opens `fendoraworld.com` links in the app because the site vouches for it
at `/.well-known/assetlinks.json`, generated from
`apps/web/src/lib/android-app.ts`. Android checks when the app is installed.
