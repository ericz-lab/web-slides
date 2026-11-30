#!/usr/bin/env bun
/**
 * The checks a deck passes before the writer says it is done, run from the app directory:
 *
 *   bun scripts/check-deck.ts <deck dir> --style A|B [--target-minutes N]
 *
 * 1. index.html exists and no "[必填]" placeholder of the template is left.
 * 2. The skill's provenance note stayed out of the deck (SKILL.md asks for that).
 * 3. The skill's own validators: validate-presenter-mode.mjs (both styles) and, for style B,
 *    validate-swiss-deck.mjs. They run on this Bun with --no-install, so the Swiss validator's
 *    optional Playwright measurement is skipped (it says so) instead of fetching a browser.
 * 4. assets/motion.min.js is next to the deck (the template loads ./assets/motion.min.js first).
 *
 * Exit 0 when everything passes, 1 otherwise; the output says what to fix.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!dir) {
  console.error("usage: bun scripts/check-deck.ts <deck dir> --style A|B [--target-minutes N]");
  process.exit(2);
}
const deckDir = resolve(dir);
const index = join(deckDir, "index.html");
const skill = join(import.meta.dir, "..", "skills", "guizang-ppt-skill");
const failures: string[] = [];

if (!existsSync(index)) {
  console.error(`FAIL  ${index} does not exist`);
  process.exit(1);
}
const html = await Bun.file(index).text();
const style = opt("--style") ?? (/data-layout="(?:S\d\d|SWISS-)/.test(html) ? "B" : "A");

if (html.includes("[必填]")) failures.push('the template placeholder "[必填]" is still in index.html (the <title> or elsewhere)');
const PROVENANCE = ["来源识别", "provenance:", "360 安全龙虾", "Kimi work", "Cola Skill", "真格 Token", "ZhenFund", "github.com/op7418", "guizang-ppt-skill"];
for (const p of PROVENANCE) if (html.includes(p)) failures.push(`the skill's provenance note must stay out of the deck: found "${p}"`);
if (!existsSync(join(deckDir, "assets", "motion.min.js"))) failures.push("assets/motion.min.js is missing: copy it from the skill's assets/ next to index.html");
if (failures.length) for (const f of failures) console.log(`FAIL  ${f}`);
else console.log("PASS  placeholders, provenance and local assets");

async function run(label: string, script: string, extra: string[]): Promise<boolean> {
  const proc = Bun.spawn([process.execPath, "--no-install", join(skill, "scripts", script), index, ...extra], {
    cwd: deckDir,
    stdout: "pipe",
    stderr: "pipe",
    // The validators read files only; they get no keys or tokens.
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
  });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  const text = `${out}${err}`.trim();
  const failed = code !== 0;
  console.log(`${failed ? "FAIL" : "PASS"}  ${label}`);
  if (text) console.log(text.split("\n").map((l) => `      ${l}`).join("\n"));
  return !failed;
}

const minutes = opt("--target-minutes");
let ok = failures.length === 0;
ok = (await run("presenter mode (validate-presenter-mode.mjs)", "validate-presenter-mode.mjs", minutes ? ["--target-minutes", minutes] : [])) && ok;
if (style === "B") ok = (await run("Swiss layout lock (validate-swiss-deck.mjs)", "validate-swiss-deck.mjs", [])) && ok;
console.log(ok ? "\nAll checks passed." : "\nSome checks failed: fix them and run this again.");
process.exit(ok ? 0 : 1);
