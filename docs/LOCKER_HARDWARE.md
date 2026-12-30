# Connecting a real fridge

The server side is built and tested with a simulator. No real device has been connected yet: everything below about
hardware is a requirement, not something we have tried.

## What to buy (requirements)

- Fridge holding 2–6 °C by itself, **without needing internet**
- One electronic lock per compartment that **stays locked without power**, with a mechanical key for emergencies
- A door sensor per compartment (open / closed)
- A temperature sensor inside, a QR reader and preferably a keypad for the 6-digit code
- A controller that can make HTTPS calls with JSON and drive the locks (a small Linux board is enough)
- Backup power for the controller; mobile internet as a spare

If the supplier's controller speaks only its own protocol (such as MQTT), a small bridge is needed. Get its
documentation before paying.

## Protocol

Admin → Door readers → add one per fridge. The id and key are shown once. Every call sends both headers:

```
x-device-id: dev_…
x-locker-key: …
```

| When | Call | Answer |
|---|---|---|
| QR scanned or code typed | `POST /locker/scan` `{ "pointId", "code" }` | `{ "open": true, "compartmentId", "cell", "commandId", "items" }` or `{ "open": false, "reason" }` |
| Every 1–2 seconds | `GET /locker/commands?pointId=…` | list of `{ "id", "compartment_id", "command": "open", "reason" }` |
| After trying a command | `POST /locker/commands/<id>/ack` `{ "pointId", "ok": true }` | `ok: false` alerts staff |
| A door opens or closes | `POST /locker/events` `{ "pointId", "type": "door_opened" \| "door_closed", "compartmentId" }` | |
| Every 5 minutes | `POST /locker/events` `{ "pointId", "type": "temperature", "value": 4.2 }` | |
| Every minute if quiet | `POST /locker/events` `{ "pointId", "type": "heartbeat" }` | |
| A lock fails | `POST /locker/events` `{ "pointId", "type": "lock_fault", "compartmentId" }` | alerts staff |

Rules for the device:
- **Open only from the command list**, not from the scan answer, or the door opens twice.
- Commands older than 60 seconds disappear. Never store one to run later.
- `door_closed` is what marks an order loaded or collected. Send it once, when the door is really closed; if the
  internet is down, keep it and send it when back.
- QR text looks like `CO2.<order>.<token>`; send it unchanged.
- Refusal reasons: `invalid_qr`, `expired`, `already_collected`, `wrong_refrigerator`, `not_paid`, `not_ready`,
  `not_loaded`, `refunded`, `too_many_attempts`, `too_many_attempts_today`.
- Keep the key in protected storage. A stolen key opens only that fridge; disable it in Admin → Door readers.

## Acceptance test (on the real fridge)

- [ ] Every compartment: open by command, the right door opens, sensor reports open and closed
- [ ] Load an order → customer gets the message → collect with QR → order *collected*
- [ ] The same with the 6-digit code; the same code again is refused
- [ ] Another fridge's code is refused
- [ ] Hold a door shut → failed open alert arrives
- [ ] Leave a door open 6 minutes → alert at the next hourly check
- [ ] Warm the sensor above 6 °C → alert
- [ ] Unplug the internet 15 minutes → offline alert at the next hourly check; cooling goes on; reconnect works
- [ ] Unplug the power → doors stay locked, the mechanical key works
- [ ] Emergency open from the admin page

Temperature and lock faults alert at once. Offline readers and open doors are checked **once an hour** (free plan
limit); a paid Cloudflare plan allows checking every few minutes. Recommended before a real launch.
