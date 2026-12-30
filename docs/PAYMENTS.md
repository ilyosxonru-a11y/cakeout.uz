# Payments

Money is taken through **Telegram Payments**, with Click, Payme or Uzum as the provider. The customer pays inside the
bot; CakeOut never sees card data.

| Mode | Set by | What happens at checkout |
|---|---|---|
| Demo | `DEMO_PAYMENTS = "1"` | Our own page; "Pay" approves at once. No money moves. **Anyone can get an order for free.** |
| Real | `DEMO_PAYMENTS = "0"` + a token | The bot sends an invoice; only methods with a token are offered |

There is one switch, on the server. The website asks the server which methods work and where to pay.

## Going live

1. ✋ Get a merchant account with the provider.
2. ✋ @BotFather → `/mybots` → CakeOutUzBot → Payments → choose the provider → copy the token.
3. ✋ Save it. Paste it only into this prompt, never into chat or code:
   ```bash
   cd apps/api && npx wrangler secret put PAYMENT_TOKEN_CLICK
   ```
   (`PAYMENT_TOKEN_PAYME`, `PAYMENT_TOKEN_UZUM` for the others.)
4. In `apps/api/wrangler.toml`, top `[vars]`: `DEMO_PAYMENTS = "0"`. Release.
5. Check `/health/deep` → `demoPayments: false`, and `/payments/methods` lists only what is connected.
6. One real order for the smallest amount: pay, load, collect, refund.

With demo off, the pickup code appears only once the order is **loaded into the fridge**. `e2e-live` tests this mode.

## What protects a payment

- The amount comes from the database, never from the browser. Before charging, Telegram asks us and we check the
  payer, amount, currency and the 30-minute hold.
- Each charge is stored once (`payments`, unique provider + reference). A repeated message is logged as `duplicate`.
- Fees are fixed on the order when it's paid: CakeOut + fridge owner + the bakery gets the rest (`order_splits`).
- Refunds add negative rows, so balances stay right even after a payout.

## Direct Click / Payme / Uzum (without Telegram)

Not built. It needs each provider's official documentation and a test merchant. It would be a new adapter in
`apps/api/src/providers.ts` plus a callback route that verifies the provider's signature and calls `onPaid`.
