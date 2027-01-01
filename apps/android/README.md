# CakeOut for Android

Two apps from one shell: the customer app (`app.conf`, opens `/app/`) and CakeOut Hamkor for bakeries (`hamkor.conf`, opens
`/partner/`). Each shows its live page, so changes to screens reach phones without a new APK.

| Command (from the project root) | Result |
|---|---|
| `npm run apk` | `out/cakeout-test-….apk`: "CakeOut Test", opens staging, installs next to the real app |
| `npm run apk hamkor` | `out/cakeout-hamkor-test-….apk`: "CakeOut Hamkor Test", the bakery app |
| `npm run apk release`, `npm run apk hamkor release` | the real apps, open cakeout.uz |
| `APP_URL=http://localhost:3000/partner/ npm run apk hamkor` | a test app that opens this computer (`adb reverse tcp:3000 tcp:3000` and `tcp:8787 tcp:8787`) |
| `node apps/android/drive.mjs <device>` | Places a whole test order inside the installed customer test app |
| `node apps/android/drive-hamkor.mjs <device>` | Accepts an order and loads a fridge inside the installed bakery test app |

Needs Android Studio (its Java and SDK); nothing else is downloaded.

- **New version:** raise `VERSION_NAME` and `VERSION_CODE` in the app's `.conf`. Sign-in, basket and unfinished work stay when people
  install over the old one.
- **Icon and start screen:** `res/` has the customer app's; files of the same name in `res-hamkor/` replace them in the bakery app
  (`drawable/mark.xml` = the sign, `mark_bg` = the colour behind it).
- **What the shell adds:** back button, other apps for outside links, the phone's camera and gallery for photos, the camera for
  scanning a fridge's code (bakery app only), bars in the colour of the open screen (`useBarColor`), a screen without internet.
- **Release key:** created once with `npm run apk release -- --new-key`, in `keys/` (never on GitHub). Both apps use it. Back it up:
  without it, installed apps can't be updated.
- **Google Play** wants an `.aab` file and a newer `targetSdkVersion` than 34. Install that platform in Android Studio, raise it in
  `AndroidManifest.xml`, and test the screen edges again: from 35 on, apps draw under the status bar.
