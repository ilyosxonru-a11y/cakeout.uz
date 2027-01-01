// Works as the sample bakery inside the installed TEST app on a connected emulator or phone (staging only): accepts an order and
// loads a fridge door by door.
//   node apps/android/drive-hamkor.mjs [device] [folder for pictures]
import { connect } from "./phone.mjs";

const { js, has, press, until, shot, fresh } = await connect("uz.cakeout.hamkor.test");
await fresh("/partner/");
await press("Namuna qandolatxonani ochish");
await until("today's work", `!!document.querySelector(".ca-tabs")&&!document.querySelector(".ba-bone")`);
await shot("a");
if (await has("Qabul qilish")) await press("Qabul qilish");
await press("Xarita", `document.querySelector(".ca-tabs")`);
await until("the fridge that needs most is chosen", `!!document.querySelector(".ca-spot .acts")`);
await shot("b");
await js(`document.querySelector(".ca-spot .acts button:last-child").click()`);
await press("Namuna: kod o'qildi");
await until("what was brought", `!!document.querySelector(".ca-bar .ca-btn")`);
await js(`(()=>{const o=document.querySelector(".ba-pick[aria-pressed=false]");if(o)o.click();else if(!document.querySelector(".ba-pick"))document.querySelector('.ba-sell [aria-label="+1"]')?.click()})()`);
await shot("c");
await press("eshikni ochish");
let doors = 0;
for (; doors < 30; doors++) {
  await until("a door opens, or all are done", `!!document.querySelector(".ba-load.end")||/^[A-Z]\\d+$/.test(document.querySelector(".ba-load .door:not(.wait)")?.textContent??"")`);
  if (await js(`!!document.querySelector(".ba-load.end")`)) break;
  if (!doors) await shot("d");
  await js(`window.was=document.querySelector(".ba-load .door").textContent,document.querySelector(".ba-load > .ca-btn.white").click()`);
  await until("it is closed", `!document.querySelector(".ba-load .door")||document.querySelector(".ba-load .door").textContent!==window.was`);
}
if (!doors || !(await has("Hammasi joyida"))) throw new Error("No door was loaded");
await shot("e");
console.log(`The sample bakery loaded ${doors} doors`);
process.exit(0);
