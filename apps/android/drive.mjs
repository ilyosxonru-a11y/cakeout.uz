// Places a complete test order inside the installed TEST app on a connected emulator or phone (staging only, no real money).
//   node apps/android/drive.mjs [device] [folder for pictures]
import { connect } from "./phone.mjs";

const P = "uz.cakeout.app.test", { js, press, until, shot, wait, open, front, fresh } = await connect(P);
await fresh("/app/");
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
await until("ways to sign in", `!!document.querySelector(".ca-sheet")?.innerText.includes("Sinov mijozi")`);
if (await js(`document.querySelector(".ca-sheet").innerText.includes("Telegram orqali kirish")`)) { // staging has its own bot
  await press("Telegram orqali kirish", `document.querySelector(".ca-sheet .box")`);
  await press("Telegramni ochish");
  await wait(2500);
  if (front()?.startsWith(P)) throw new Error("Telegram link did not leave the app");
  console.log(`✓ the Telegram link opens outside the app (${front()})`);
  open();
}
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
