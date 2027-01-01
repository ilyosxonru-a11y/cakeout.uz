import { afterEach, describe, expect, it, vi } from "vitest";
import { connectBot, handleUpdate } from "../src/bot";
import type { Env } from "../src/env";
import { inviteLink } from "../src/staff";
import { nameIn, plainName, sendMessage } from "../src/telegram";

const TEST_SITE = { TEST_SITE: "1", TEST_BOT_ID: "1" }; // a test site whose own bot is connected
/** Telegram's side: answers getMe with `username` and keeps what was sent. */
function telegram(username: string) {
  const sent: { method: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    const method = url.split("/").pop()!;
    sent.push({ method, body: JSON.parse(init.body) });
    return { json: async () => ({ ok: true, result: method === "getMe" ? { username } : true }) };
  });
  return sent;
}
const env = (over: Partial<Env>) => ({ SITE_ORIGIN: "https://site.test", BOT_USERNAME: "TestBot", BOT_TOKEN: "1:x", WEBHOOK_SECRET: "w", SESSION_SECRET: "s", ...over }) as Env;
afterEach(() => { vi.unstubAllGlobals(); });

describe("connecting the bot", () => {
  it("refuses a token of another bot and changes nothing there", async () => {
    const sent = telegram("CakeOutUzBot");
    expect(await connectBot(env(TEST_SITE), "https://api.test/tg/webhook")).toMatchObject({ ok: false, error: "wrong_bot", bot: "CakeOutUzBot" });
    expect(sent.map((s) => s.method)).toEqual(["getMe"]);
  });
  it("connects the test bot: webhook, commands and the menu button of the app", async () => {
    const sent = telegram("testbot"); // Telegram usernames ignore upper and lower case
    expect(await connectBot(env(TEST_SITE), "https://api.test/tg/webhook")).toMatchObject({ ok: true, bot: "testbot" });
    expect(sent.find((s) => s.method === "setWebhook")?.body).toMatchObject({ url: "https://api.test/tg/webhook", secret_token: "w" });
    expect(sent.find((s) => s.method === "setChatMenuButton")?.body).toMatchObject({ menu_button: { web_app: { url: "https://site.test/app/" } } });
  });
  it("never uses a token on the test site that test-bot didn't put there", async () => {
    const sent = telegram("TestBot");
    for (const over of [{ TEST_SITE: "1" }, { TEST_SITE: "1", TEST_BOT_ID: "" }, { TEST_SITE: "1", TEST_BOT_ID: "12" }, { ...TEST_SITE, BOT_TOKEN: "11:x" }, { ...TEST_SITE, BOT_TOKEN: "" }, { ...TEST_SITE, TG_DRY_RUN: "1" }]) {
      await sendMessage(env(over), 5, "hi");
      await connectBot(env(over), "https://api.test/tg/webhook");
    }
    expect(sent).toEqual([]);
    await sendMessage(env(TEST_SITE), 5, "hi");
    await sendMessage(env({}), 5, "hi"); // the live site needs no number
    expect(sent.map((s) => s.method)).toEqual(["sendMessage", "sendMessage"]);
  });
  it("sends invited helpers to the bot, or to the bakery app while there is none", () => {
    expect(inviteLink(env({}), "ab")).toBe("https://t.me/TestBot?start=staff_ab");
    expect(inviteLink(env({ TEST_SITE: "1" }), "ab")).toBe("https://site.test/partner/?staff=ab");
  });
  it("leaves the live bot's menu button alone", async () => {
    const sent = telegram("TestBot");
    await connectBot(env({}), "https://api.test/tg/webhook");
    expect(sent.map((s) => s.method)).toEqual(["getMe", "setWebhook", "setMyCommands", "setMyCommands"]);
  });
});

describe("the welcome message", () => {
  const db = { prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) } as unknown as D1Database;
  const buttons = async (over: Partial<Env>) => {
    const sent = telegram("TestBot");
    await handleUpdate(env({ DB: db, ...over }), { message: { chat: { id: 5, type: "private" }, from: { id: 5, first_name: "A" }, text: "/start" } });
    return (sent[0].body.reply_markup as { inline_keyboard: { web_app: { url: string } }[][] }).inline_keyboard.flat().map((b) => b.web_app.url);
  };
  it("opens the shop; the test bot offers the bakery app too", async () => {
    expect(await buttons({})).toEqual(["https://site.test/app/"]);
    expect(await buttons(TEST_SITE)).toEqual(["https://site.test/app/", "https://site.test/partner/"]);
  });
});

describe("names in messages", () => {
  it("shows a name given in one language only, and escapes it", () => {
    expect(plainName('{"uz":"Asal & non","ru":"","en":""}', "ru", "x")).toBe("Asal & non");
    expect(nameIn('{"uz":"Asal & non","ru":""}', "ru")).toBe("Asal &amp; non");
    expect(nameIn('{"uz":"Tort","ru":"Торт"}', "ru")).toBe("Торт");
    expect(nameIn(null, "uz", "napoleon")).toBe("napoleon");
  });
});
