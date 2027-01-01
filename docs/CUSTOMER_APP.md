# Customer app: how to change it

One app in `apps/web/customer/` is shown in four places: the Telegram mini app, the Android app (both open `/app/`), and
the cakeout.uz home page on phones and computers (`/`). Change it once and all of them change.
The bakery app is built from the same parts (`apps/web/kit/`), see [BAKERY_APP.md](BAKERY_APP.md).

## Without a developer: Admin → App design
Open `/admin/`, section **App design**. The phone on the right shows every change before anyone else sees it.
- Main colour, corner roundness, font
- Home page sections: on/off and order
- Features on/off (search, favourites, ratings, choosing a day, and so on)
- A notice on the home page
- Any text, in Uzbek, Russian and English (Cyrillic Uzbek is made from the Uzbek text)

**Publish to everyone** makes it live. Open apps pick it up at the next start. **Go back to the last design** undoes the last publish.
Colours too light for white text are refused. None of this needs a new APK.

## In code
| To change | File |
|---|---|
| Defaults, what can be switched at all | `customer/config.ts` |
| Any text | `customer/texts.ts`, shared with the bakery app: `kit/texts.ts` |
| Colours, corners, font | `kit/theme.ts` |
| Sizes, spacing (both apps) | `kit/look.css` |
| Icons, map, sign-in, sheets (both apps) | `kit/` |
| Home sections | `customer/screens/Home.tsx` |
| Other screens | `customer/screens/` |
| Kinds of cake (round photos, catalog buttons) | `TYPES` in `customer/config.ts` |
| The map with all fridges | `customer/screens/Map.tsx` |
| Server side of the design settings | `apps/api/src/appconfig.ts` |

- New home section: write it in `SECTIONS` (`Home.tsx`) and add it to `HOME` (`config.ts`). It appears in Admin by itself.
- New feature switch: add it to `FEATURES` (`config.ts`) and check `on("name")` where it matters.
- Never rename the saved keys `co.token`, `co.user`, `co.cart`, `co.point`, `co.lang`, `co.favs`: customers' data is under them.

## The Android app
`apps/android/` is a small window onto `/app/`. It adds the icon, back button, links to other apps and a no-internet screen.
A new APK is needed only when the icon, name or this window itself changes. See `apps/android/README.md`.

## Sign-in outside Telegram
The app shows a number and opens the bot; the customer picks the same number there, and the app signs in (`src/applogin.ts`).
"Continue as a test customer" exists only on staging (`TEST_GUESTS=1` together with `TEST_SITE=1`). The sign-in through Telegram is hidden
there until a test bot is connected (`npm run test-bot`).

## The test site
Staging sets `TEST_PLAY=1` (`apps/api/wrangler.toml`), production never does. With it (`apps/api/src/testplay.ts`):
- every fridge refills each hour and at every deploy, so it is never empty;
- a paid order with things from the fridge is ready at once, a baked cake about 30 seconds after payment;
- cakes of the sample bakery Tort Studio wait for the person who has the bakery app open (see [BAKERY_APP.md](BAKERY_APP.md)).

25 more sample products and two sample bakers live in `apps/api/scripts/test-catalog.mjs`. `npm run deploy:staging` adds
the missing ones on staging only and never changes one that is there, so edits made on the test site stay. Photos are from Unsplash (free licence); look at each new photo before adding it.
