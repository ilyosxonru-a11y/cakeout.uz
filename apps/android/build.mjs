// Builds the APK with the Android SDK's own tools (no Gradle, nothing to download).
//   npm run apk            → test app "CakeOut Test", opens the staging site, installs next to the real one
//   npm run apk release    → the real app, opens cakeout.uz (needs the release key, see README.md)
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "out"), tmp = join(out, "tmp"), keys = join(here, "keys");
const kind = process.argv[2] === "release" ? "release" : "test";
const conf = Object.fromEntries(readFileSync(join(here, "app.conf"), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/=(.*)/).slice(0, 2)));
const sdk = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");
const newest = (d) => join(sdk, d, readdirSync(join(sdk, d)).filter((n) => /\d/.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).pop());
const tools = newest("build-tools"), android = join(newest("platforms"), "android.jar");
const jdk = process.env.JAVA_HOME ?? "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
const env = { ...process.env, JAVA_HOME: jdk, PATH: `${join(jdk, "bin")}:${process.env.PATH}` };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"], env, ...opts });
const files = (d, ext) => readdirSync(d, { recursive: true }).map(String).filter((f) => f.endsWith(ext)).map((f) => join(d, f));

// Every update must be signed with the same key, or phones refuse it. Keys never go to GitHub.
const store = join(keys, `${kind}.keystore`), pass = join(keys, `${kind}.pass`);
if (!existsSync(store)) {
  if (kind === "release" && process.argv[3] !== "--new-key") {
    console.error("There is no release key yet. Create it once with: npm run apk release -- --new-key\nThen back up apps/android/keys/ somewhere safe: without it the installed app can never be updated.");
    process.exit(1);
  }
  mkdirSync(keys, { recursive: true });
  writeFileSync(pass, randomBytes(24).toString("hex"), { mode: 0o600 });
  run(join(jdk, "bin/keytool"), ["-genkeypair", "-keystore", store, "-storetype", "PKCS12", "-alias", "cakeout", "-keyalg", "RSA", "-keysize", "3072", "-validity", "12000", "-dname", "CN=CakeOut", "-storepass:file", pass]);
}

rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, "gen"), { recursive: true });
mkdirSync(join(tmp, "classes"));
const values = { ID: conf.ID + (kind === "test" ? ".test" : ""), CODE: conf.VERSION_CODE, NAME: conf.VERSION_NAME + (kind === "test" ? "-test" : ""), LABEL: kind === "test" ? "CakeOut Test" : "CakeOut", URL: process.env.APP_URL ?? conf[kind === "test" ? "TEST_URL" : "RELEASE_URL"] };
writeFileSync(join(tmp, "AndroidManifest.xml"), readFileSync(join(here, "AndroidManifest.xml"), "utf8").replace(/@([A-Z]+)@/g, (_, k) => values[k]));
run(join(tools, "aapt2"), ["compile", "--dir", join(here, "res"), "-o", join(tmp, "res.zip")]);
run(join(tools, "aapt2"), ["link", "-o", join(tmp, "app.zip"), "-I", android, "--manifest", join(tmp, "AndroidManifest.xml"), "--java", join(tmp, "gen"), "--custom-package", "uz.cakeout.app", join(tmp, "res.zip")]);
run(join(jdk, "bin/javac"), ["-source", "11", "-target", "11", "-Xlint:-options", "-nowarn", "-classpath", android, "-d", join(tmp, "classes"), ...files(join(here, "src"), ".java"), ...files(join(tmp, "gen"), ".java")]);
run(join(tools, "d8"), ["--release", "--min-api", "24", "--lib", android, "--output", tmp, ...files(join(tmp, "classes"), ".class")]);
run("zip", ["-qj", join(tmp, "app.zip"), join(tmp, "classes.dex")]);
const apk = join(out, `cakeout-${kind}-${conf.VERSION_NAME}.apk`);
run(join(tools, "zipalign"), ["-f", "4", join(tmp, "app.zip"), join(tmp, "aligned.apk")]);
run(join(tools, "apksigner"), ["sign", "--ks", store, "--ks-pass", `file:${pass}`, "--out", apk, join(tmp, "aligned.apk")]);
run(join(tools, "apksigner"), ["verify", "--min-sdk-version", "24", apk]);
rmSync(tmp, { recursive: true });
rmSync(`${apk}.idsig`, { force: true });
console.log(`✓ ${apk}\n  ${values.LABEL} ${values.NAME} (${values.CODE}) → ${values.URL}`);
