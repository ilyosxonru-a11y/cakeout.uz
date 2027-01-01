# Pilot launch guide (Tashkent)

One pickup location, 2–3 bakeries, real customers. Everything marked **✋** needs a person, equipment or an account;
the software side of every step is built and tested.

## 1. What still blocks a real launch

| # | Needed | Who | Then |
|---|---|---|---|
| 1 | ✋ Approval to release phases 2–11 (production still runs the 1 December version) | Owner | `npm run release -- --confirm=<commit>` on `main` (`docs/DEPLOYMENT.md`) |
| 2 | ✋ Merchant account and Telegram payment token (Click, Payme or Uzum) | Owner | `docs/PAYMENTS.md`: save the token, switch demo payments off, one small real payment |
| 3 | ✋ Fridge with electronic compartment locks, QR reader, door and temperature sensors | Owner + supplier | `docs/LOCKER_HARDWARE.md`: requirements, protocol, acceptance test |
| 4 | ✋ Location: power, internet, hours, a contract with the fridge owner | Owner | Admin → Pilot setup → Add fridge; Owners → contract, invite |
| 5 | ✋ 2–3 bakeries with payout accounts | Owner | section 3 |
| 6 | ✋ At least one operator who can reach the fridge in 30 minutes during opening hours | Owner | Admin → People & access → Locker operator |
| 7 | ✋ Decisions in section 6 (refund rules) and where weekly backups are kept (`docs/BACKUP.md`) | Owner | — |

Regulatory questions are outside this document and have not been checked.

Add fridge owners and their payout details on the live site only **after** item 1.

## 2. Launch checklist

**One week before**
- [ ] Release approved and done; `/health/deep` says `ok: true`
- [ ] Real fridge added with exact map position, hours, number of cells; temperature range set
- [ ] Reader added (Admin → Door readers), key entered into the device, "last seen" updates
- [ ] Acceptance test from `docs/LOCKER_HARDWARE.md` passed on the real fridge
- [ ] Bakeries approved, products approved with photos, weights and shelf life
- [ ] Payment token set, demo payments **off**, one real order paid, collected and refunded

**The day before**
- [ ] Admin → Pilot setup: every readiness item green; sample catalog hidden
- [ ] Fridge at 2–6 °C for at least 12 hours; stock loaded, best-before dates right
- [ ] Three full test orders by people who have never used it, watching without helping
- [ ] Operators have the phone numbers in section 7 and know the emergency open

**Launch day**
- [ ] Operator at the fridge for the first pickups
- [ ] Admin page open: Orders, Pilot results, Running low
- [ ] Start with a small invited group; announce in the channel only when the first 10 pickups went well

## 3. Bringing in a bakery

1. The baker opens @CakeOutUzBot → `/partner` (or the CakeOut Hamkor app) and applies (name, phone, regions).
2. Admin approves (Admin → applications).
3. The baker connects a payout account (bank, or Click/Payme wallet). Nothing is listed before this.
4. The baker uploads documents (Profile → Documents); admin reviews them.
5. The baker submits each product: 1–5 photos, description, ingredients, allergens, weight, portions, how it's sold,
   shelf life. **Nothing is sold, baked for CakeOut or loaded before CakeOut approves it.**
6. The baker invites staff (Profile → Staff). Staff see orders and fridges, never money.
7. The baker sets how many of each cake can be baked a day (Menu) and the days off (Profile).
8. Do one order together from start to finish before real customers.

Agree with each baker: the daily time for bringing products, the last order time for next-day cakes, who answers the
phone, and that "Reject" is pressed at once if something can't be made.

## 4. Loading the fridge

**The usual way: the baker, door by door.** Print the fridge's sticker once (Admin → Pilot → fridges → Stiker) and put it on the
fridge. Then in CakeOut Hamkor: Map → the fridge → Load → scan the sticker → choose what was brought → one door after another opens.
Cakes for orders make those orders ready; cakes for sale can be bought and collected at once. See [BAKERY_APP.md](BAKERY_APP.md).

**If CakeOut's own staff loads paid orders:**
1. Operator page (`/operator/`) → choose the fridge → "Orders to load".
2. Check the packed order against the order number.
3. Press **Load**: a compartment opens and its number is shown.
4. Put the order in, close the door. The order becomes *ready* and the customer gets the compartment and code.
5. Loaded the wrong one? Don't leave it: admin → emergency open, take it out, load again.

Every visit: temperature on the page and by hand, take out expired items (marked in both apps), wipe up,
check that every door is closed.

## 5. What customers are told

The help page (`/help/`, linked in the footer, four languages) has the five steps and six common problems. For a sign on
the fridge:

> 1. Telegramdagi QR kodni o'quvchiga ko'rsating — yoki 6 xonali kodni kiriting.
> 2. Yacheykangiz ochiladi. Buyurtmani oling.
> 3. Eshikni yoping. Rahmat!
>
> Ochilmadimi? cakeout.uz/help

## 6. Cancellations and refunds

**What the system does now**

| Situation | What happens |
|---|---|
| Not paid within 30 minutes | Cancelled, items back on sale |
| Customer cancels before paying | Allowed on the payment page |
| Bakery rejects its part | Customer told, bakery's share cancelled, order appears in Admin → Refunds |
| Admin refunds (whole order or single items) | Balances corrected exactly, customer and bakery told, items optionally back on sale |
| Fully refunded | Code stops working; operator asked to empty the compartment |
| Not collected in 72 hours | Reminder at 12 hours left; then staff are alerted to call, re-issue the code or refund |

With real payments the admin **first returns the money in the Click / Payme / Uzum cabinet**, then confirms here.

**✋ For the owner to decide** (suggestions, not yet promised to anyone):

| Question | Suggestion |
|---|---|
| Cancel after payment? | Full refund until the baker presses *Accept*; after that only if the item can still be sold |
| Damaged or wrong item | Full refund of that item with a photo, within 24 hours of pickup |
| Not collected | No refund for made-to-order cakes; ready items refunded if they could be resold |
| How fast is money sent back | Same working day in the cabinet; the bank's own time is on top |
| Who may refund | Two named people |

## 7. Emergencies

| What | First | Then |
|---|---|---|
| Door won't open for a customer | Ask for the order number; Operator page → is it *Has an order*? | Admin → emergency open (reason is recorded); if the lock is broken, take the compartment out of service |
| Door left open | Alert after 5 minutes; operator goes | "Confirm collected" with a reason if the customer has it |
| Too warm | Alert once; check in person within 30 minutes | Over 6 °C for more than 2 hours: set stock to 0, take everything out, refund waiting orders |
| Reader offline (alert after 10 min) | Check power and internet at the fridge | Cooling keeps working without internet; open waiting orders by hand |
| Wrong-code lockout | 10 wrong codes: 5 minutes. 40 in a day: until tomorrow | Help the real customer with emergency open; look at who is trying |
| Site or API down | `/health/deep`, then `docs/DEPLOYMENT.md` → Recovery | Tell customers in the channel; codes already sent need the API to open doors |
| Someone says they got sick | Stop sales of that product (partner app → hide), keep a sample | Find every order with it: Admin → Orders; call those customers |
| A key or phone is lost | Admin → Door readers → Disable, or remove the role | Add a new reader key |

✋ Fill in: operator on duty ____ · backup operator ____ · fridge service ____ · location contact ____

## 8. Every day

| Morning | During the day | Evening |
|---|---|---|
| Temperature and connection of the fridge | New orders accepted within 30 minutes? | Uncollected orders: call |
| Expired items out, stock counts right | Orders to load: none waiting over an hour | Refund queue empty |
| Orders due today | Running-low list → tell bakers | Pilot results: anything "needs attention"? |

Weekly: payouts (Admin → Balances), finance CSV, database export, one hour reading what customers wrote.

## 9. Is the pilot working?

Admin → **Pilot results** shows these for any period. Targets are starting points to agree on, not measured norms.

| Measure | Target | If it's missed |
|---|---|---|
| Created orders that were paid | ≥ 70% | Watch people pay; is a method missing? |
| Orders collected | ≥ 95% | Location, hours, reminders |
| Customers who ordered again (4 weeks) | ≥ 25% | Product and price, not software |
| Orders with a refund | ≤ 5% | Read the reasons in Admin → Refunds |
| Rejected by suppliers | ≤ 3% | Stock counts, last order time |
| Temperature readings in range | ≥ 99% | Fridge service |

Before adding a second fridge: four weeks running, all six on target for the last two, no open safety problem, and
someone other than the owner has run it alone for a week.
