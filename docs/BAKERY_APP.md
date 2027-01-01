# Bakery app (CakeOut Hamkor): how it works and how to change it

One app in `apps/web/baker/`, shown at `/partner/`: as the Telegram mini app, as the Android app and in a browser.

## What a baker does in it
| Screen | What for |
|---|---|
| Today | new orders with **accept** and **decline**, what to bake for tomorrow added up, what is on the way or must come out of a fridge |
| Orders | every order with its photo, number, fridge and day |
| Map (button in the middle) | the fridges that wait for cakes, free doors, the way there, **Load** |
| Menu | on/off, price, daily limit, stock; **New cake**: photo, short form, see it as customers will |
| Money | sales of the week, both 1% fees, what is paid out next (owner only) |
| Profile (photo on Today) | closed today, days off, last order hour, staff, documents, payout account, language |

Staff see Today, Map and Orders, without prices. Before the first screen: sign-in → application → approval → payout account.

## Loading a fridge, door by door
1. Scan the sticker on the fridge, or type its 6 digits. This proves the baker stands in front of it.
2. Choose the orders and the cakes for sale that were brought.
3. One door opens at a time: put the cake in, close it, next one.

One door holds one cake, one portion or one bag, so a fridge with 24 doors offers at most 24 ready items. Everything else is baked for
the next day. A cake put in for sale can be paid and collected at once; a cake for an order makes the order *ready* and the customer
gets the code. Doors that waiting orders need are never given to cakes for sale. What passed its best-before is no longer
sold and shows up as "take out".

The sticker: Admin → Pilot → fridges → **Stiker** prints it. "New code" there makes the old sticker useless.
A fridge whose reader reports closed doors (`locker_devices`) needs no "I closed it" from the baker.

## Rules on the server
| Rule | Where |
|---|---|
| Ready by 10:00 of the day the customer chose | `orders.due_date` |
| Daily limit per cake, days off, last order hour, closed: the customer app offers only days that work | `src/checkout.ts` |
| Nobody accepts an order: the bakery is reminded after 30 minutes, CakeOut is told after that; at night it waits until morning | `warnUnanswered` in `src/bakery.ts` |
| Wrong fridge codes are counted and blocked | `wrongCode` in `src/bakery.ts` |
| Everything about doors: loading, holding for an order, giving out, taking out | `src/doors.ts`, table `door_items` |

Stock that was entered as a number, and orders loaded by CakeOut's own staff on `/operator/`, keep working as before.

## In code
| To change | File |
|---|---|
| Any text (uz, ru, en; Cyrillic is made from uz) | `baker/texts.ts`, shared ones in `kit/texts.ts` |
| Tabs at the bottom, which screens exist | `baker/BakerApp.tsx` |
| A screen | `baker/screens/` |
| How orders are grouped, what counts as late, totals for baking | `baker/work.ts` |
| Who sees what, loading, every answer of the server | `baker/state.tsx` |
| Looks only this app has | `baker/baker.css` |
| Looks, icons, map, sign-in, scanner, sheets of both apps | `apps/web/kit/` |
| What the server sends and allows | `apps/api/src/bakery.ts` |

Colour, corners and font come from Admin → App design, the same as in the customer app. An unfinished new cake is kept under
`co.cake` in the phone; don't rename that key.

## The Android app
`npm run apk hamkor`, see `apps/android/README.md`. New orders are announced by the Telegram bot; messages from the Android app itself
need a free Firebase project and are not built yet.

## The test site
"Open the sample bakery" makes every tester an owner of the made-up bakery Tort Studio (`src/testbakery.ts`): made-up customers
order, collect, rate and buy from its doors while the app is open, a new cake is approved after 20 seconds, and the fridge's code is
filled in by a button. Order a Tort Studio cake in the customer app and it waits in the bakery app. When nobody has the bakery app open
for 15 minutes, its orders are baked by themselves again. Nothing of this exists on the live site (`TEST_PLAY`, `TEST_SITE`).

## The test bot
`npm run test-bot` connects staging to a bot of its own, so both apps can be tried inside Telegram:
1. In Telegram open @BotFather, send `/newbot`, choose a name and a free username that ends in "bot".
2. Run the command and paste the token when it asks. It is not shown, and it goes straight to Cloudflare; never into a file or a chat.

The script refuses the live bot and a bot that already works for something else, and deploys staging with the new name.
It changes `BOT_USERNAME` and `TEST_BOT_ID` under `[env.staging.vars]` in `apps/api/wrangler.toml`; commit that. The test site uses a bot
only if its token belongs to that number (`hasBot` in `src/env.ts`): any other token stored there, even the live bot's, sends nothing and
signs nobody in. Until a bot is connected, the test apps offer only the test customer and the sample bakery, and a helper's invitation
opens the bakery app directly.
