# CakeOut for Android

| Command (from the project root) | Result |
|---|---|
| `npm run apk` | `out/cakeout-test-….apk`: "CakeOut Test", opens staging, installs next to the real app |
| `npm run apk release` | `out/cakeout-release-….apk`: the real app, opens cakeout.uz |
| `node apps/android/drive.mjs <device>` | Places a whole test order inside the installed test app |

Needs Android Studio (its Java and SDK); nothing else is downloaded.

- **New version:** raise `VERSION_NAME` and `VERSION_CODE` in `app.conf`. Customers' basket and sign-in stay when they install over the old one.
- **Release key:** created once with `npm run apk release -- --new-key`, in `keys/` (never on GitHub). Back it up:
  without it, installed apps can't be updated.
- **Google Play** wants an `.aab` file and a newer `targetSdkVersion` than 34. Install that platform in Android Studio, raise it in
  `AndroidManifest.xml`, and test the screen edges again: from 35 on, apps draw under the status bar.
