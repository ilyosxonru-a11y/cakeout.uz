// Opens an installed TEST app on a connected phone or emulator and works in its page. Used by drive.mjs and drive-hamkor.mjs.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Arguments of both scripts: [device] [folder for pictures]. */
export async function connect(app, [device = "emulator-5554", shots] = process.argv.slice(2)) {
  const adb = (...a) => execFileSync(join(process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk"), "platform-tools/adb"), ["-s", device, ...a], { maxBuffer: 5e7, timeout: 30000 });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = () => adb("shell", "am", "start", "-W", "-n", `${app}/uz.cakeout.app.MainActivity`);
  open();
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    await wait(500);
    try {
      adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${adb("shell", "pidof", app).toString().trim()}`);
      page = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((t) => t.type === "page");
    } catch { /* still starting */ }
  }
  if (!page) throw new Error(`${app} doesn't open on ${device}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0;
  const js = (expression) => new Promise((ok, no) => {
    const id = ++n;
    const got = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; ws.removeEventListener("message", got); if (m.error) return no(new Error(m.error.message)); m.result.exceptionDetails ? no(new Error(m.result.exceptionDetails.exception?.description)) : ok(m.result.result.value); };
    ws.addEventListener("message", got);
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  const loaded = async () => { for (let i = 0; i < 80 && !(await js(`location.href!=="about:blank"&&document.readyState==="complete"`).catch(() => false)); i++) await wait(250); };
  await loaded();
  const has = (text) => js(`document.body.innerText.includes(${JSON.stringify(text)})`);
  /** Waits for a button with this text, then presses it. */
  const press = async (text, within = "document") => {
    for (let i = 0; i < 60; i++) {
      if (await js(`(()=>{const b=[...(${within}?.querySelectorAll("button,a")??[])].filter(x=>(x.textContent+" "+(x.getAttribute("aria-label")??"")).includes(${JSON.stringify(text)})&&!x.disabled).pop();if(b)b.click();return !!b})()`)) return console.log(`✓ ${text}`);
      await wait(250);
    }
    throw new Error(`No button "${text}" at ${await js("location.href")}`);
  };
  const until = async (what, code) => { for (let i = 0; i < 80; i++) { if (await js(code)) return console.log(`✓ ${what}`); await wait(250); } throw new Error(`Not seen: ${what}, at ${await js("location.href")}`); };
  const shot = async (name) => { if (shots) { await wait(700); writeFileSync(join(shots, `${name}.png`), adb("exec-out", "screencap", "-p")); } };
  /** The app on screen now, e.g. Telegram after a link. */
  const front = () => adb("shell", "dumpsys", "activity", "activities").toString().match(/topResumedActivity=.* (\S+\/\S+)/)?.[1];
  /** Starts again as somebody new, in Uzbek. */
  const fresh = async (path) => { await js(`for(const k of ["co.token","co.user","co.cart","co.cake"])localStorage.removeItem(k);localStorage.setItem("co.lang",'"uz"');location.replace(${JSON.stringify(path)})`); await wait(1500); await loaded(); };
  console.log(`App: ${(await js("navigator.userAgent")).match(/CakeOutApp\S*/)?.[0]}`);
  return { adb, wait, open, js, has, press, until, shot, front, fresh };
}
