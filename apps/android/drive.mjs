// Places a complete test order inside the installed TEST app on a connected emulator or phone (staging only, no real money).
//   node apps/android/drive.mjs [device] [folder for pictures]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const [device = "emulator-5554", shots] = process.argv.slice(2), P = "uz.cakeout.app.test";
const adb = (...a) => execFileSync(join(process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk"), "platform-tools/adb"), ["-s", device, ...a], { maxBuffer: 5e7 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = () => adb("shell", "am", "start", "-W", "-n", `${P}/uz.cakeout.app.MainActivity`);
open();
await wait(2500);
adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${adb("shell", "pidof", P).toString().trim()}`);
const page = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let n = 0;
const js = (expression) => new Promise((ok, no) => {
  const id = ++n;
  const got = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; ws.removeEventListener("message", got); m.result.exceptionDetails ? no(new Error(m.result.exceptionDetails.exception?.description)) : ok(m.result.result.value); };
  ws.addEventListener("message", got);
  ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
});
/** Waits for a button with this text, then presses it. */
const press = async (text, within = "document") => {
  for (let i = 0; i < 40; i++) {
    if (await js(`(()=>{const b=[...(${within}?.querySelectorAll("button,a")??[])].filter(x=>(x.textContent+" "+(x.getAttribute("aria-label")??"")).includes(${JSON.stringify(text)})&&!x.disabled).pop();if(b)b.click();return !!b})()`)) return console.log(`✓ ${text}`);
    await wait(250);
  }
  throw new Error(`No button "${text}" at ${await js("location.href")}`);
};
const until = async (what, code) => { for (let i = 0; i < 60; i++) { if (await js(code)) return console.log(`✓ ${what}`); await wait(250); } throw new Error(`Not seen: ${what}, at ${await js("location.href")}`); };
const shot = async (name) => { if (shots) { await wait(700); writeFileSync(join(shots, `${name}.png`), adb("exec-out", "screencap", "-p")); } };

console.log(`App: ${(await js("navigator.userAgent")).match(/CakeOutApp\S*/)?.[0]}`);
await js(`localStorage.removeItem("co.token"),localStorage.removeItem("co.user"),localStorage.removeItem("co.cart"),localStorage.setItem("co.lang",'"uz"'),location.replace("/app/")`);
await wait(2500);
await until("home shows cakes", `document.querySelectorAll(".ca-feat .open").length>0`);
await shot("a");
await press("Xarita", `document.querySelector(".ca-tabs")`);
await until("the map shows every fridge with more than 10 kinds", `(()=>{const n=[...document.querySelectorAll(".ca-pin b")].map(x=>Number(x.textContent));return n.length>=8&&n.every(x=>x>10)})()`);
await shot("map");
await press("Samarqand", `document.querySelector(".ca-map")`);
await js(`document.querySelector('[data-id="smk-registan"] .ca-btn').click()`);
await until("the chosen fridge is remembered", `localStorage.getItem("co.point")==='"smk-registan"'`);
await until("that fridge is open", `document.querySelectorAll(".ca-feat .open").length>0`);
await js(`document.querySelector(".ca-feat .open").click()`);
await press("Savatga ·");
await press("Savat", `document.querySelector(".ca-tabs")`);
await shot("b");
if (!(await js(`JSON.parse(localStorage.getItem("co.point"))`))) { await press("Muzlatkichni tanlang"); await press("Chilonzor metro", `document.querySelector(".ca-sheet")`); }
await press("Telegram orqali kirish");
await press("Telegram orqali kirish", `document.querySelector(".ca-sheet .box")`);
await press("Telegramni ochish");
await wait(2500);
const front = adb("shell", "dumpsys", "activity", "activities").toString().match(/topResumedActivity=.* (\S+\/\S+)/)?.[1];
if (front?.startsWith(P)) throw new Error("Telegram link did not leave the app");
console.log(`✓ the Telegram link opens outside the app (${front})`);
open();
await press("Sinov mijozi");
await press("To'lash ·");
await until("test payment", `location.search.includes("sheet=pay")`);
await press("To'lash ·", `document.querySelector(".ca-sheet")`);
await press("QR kodni ochish");
await shot("c");
await press("eshikni ochish");
await until("the door is open", `document.body.innerText.includes("ochildi")`);
await shot("d");
await press("eshikni yopish");
await press("5 / 5");
await until("thanks for the rating", `document.body.innerText.includes("Rahmat")`);
await shot("e");
await js(`location.replace("/app/?s=orders")`);
await wait(2500);
await shot("f");
console.log("The test order went through from cake to rating");
process.exit(0);
