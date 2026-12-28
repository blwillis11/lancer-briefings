// Refreshes src/assets/campaign/synced-pilots.json from COMP/CON share links.
//
//   node scripts/refresh-pilots.mjs <links file>
//
// The links file holds one COMP/CON share link or 12-character code per line. Lines starting with #
// are ignored. Keep it out of the repository, which is public. Needs Playwright with Chromium.
//
// Each pilot is added to an empty COMP/CON roster from its share code and exported from there, the
// way a person would do it. A pilot that can't be refreshed keeps its last copy, and the script
// then exits with code 1.
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { callsignKey, parsePilotExport } from "../src/lib/pilot.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const OUTPUT = new URL("../src/assets/campaign/synced-pilots.json", import.meta.url);

function parseLink(line) {
	const [, code, mechId] =
		line.match(/^(?:https:\/\/compcon\.app\/link\/pilot\/)?([A-Z0-9]{12})(?:\/[a-z]+(?:\/([0-9a-f-]{36}))?)?\/?$/) || [];
	if (!code) throw new Error("not a COMP/CON pilot link or share code");
	return { code, mechId };
}

async function exportPilot(browser, { code, mechId }) {
	const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
	try {
		const page = await context.newPage();
		page.setDefaultTimeout(20000);
		// COMP/CON builds some of its buttons from clickable cards
		const press = label =>
			page.locator("button, .v-card--link").filter({ hasText: label }).last().click();
		await page.goto("https://compcon.app/pilot_management", { waitUntil: "domcontentloaded" });
		await press(/^\s*import\s*$/i);
		await press(/^\s*add from share code\s*$/i);

		const dialog = page.locator(".v-overlay--active").filter({ hasText: /item share code/i }).last();
		const boxes = dialog.locator("input");
		await boxes.nth(11).waitFor();
		for (let i = 0; i < code.length; i++) await boxes.nth(i).fill(code[i]);
		await press(/^\s*find item\s*$/i);
		await press(/^\s*add as local copy\s*$/i);
		await page.getByText(/\(1 pilot\)/i).waitFor();
		await page.keyboard.press("Escape");

		// The group export, because the roster holds only this pilot
		const download = page.waitForEvent("download");
		await press(/^\s*export\s*$/i);
		const pilots = parsePilotExport(await readFile(await (await download).path(), "utf8"));
		if (pilots.length !== 1) throw new Error(`expected one pilot, got ${pilots.length}`);
		const [pilot] = pilots;
		// A link to one of the pilot's mechs says which mech to show
		if (pilot.mechs.some(mech => mech.id === mechId)) pilot.chosenMechId = mechId;
		return pilot;
	} finally {
		await context.close();
	}
}

// COMP/CON stamps a local copy with the time it was added, so that alone is not a change
const content = pilot => JSON.stringify({ ...pilot, lastModified: null });

const linksFile = process.argv[2];
if (!linksFile) {
	console.error("Usage: node scripts/refresh-pilots.mjs <links file>");
	process.exit(2);
}
const lines = (await readFile(linksFile, "utf8"))
	.split("\n")
	.map(line => line.trim())
	.filter(line => line && !line.startsWith("#"));
const synced = JSON.parse(await readFile(OUTPUT, "utf8"));
let changed = false;
let failed = false;

const browser = await chromium.launch();
for (const [index, line] of lines.entries()) {
	try {
		const pilot = JSON.parse(JSON.stringify(await exportPilot(browser, parseLink(line))));
		const at = synced.findIndex(x => x.id === pilot.id || callsignKey(x) === callsignKey(pilot));
		if (at !== -1 && content(synced[at]) === content(pilot)) {
			console.log(`${pilot.callsign}: no changes`);
			continue;
		}
		const from = at === -1 ? "new" : `was LL${synced[at].level}`;
		synced.splice(at === -1 ? synced.length : at, 1, pilot);
		changed = true;
		console.log(`${pilot.callsign}: updated, LL${pilot.level} (${from})`);
	} catch (error) {
		failed = true;
		console.error(`Link ${index + 1}: failed, ${error.message.split("\n")[0]}`);
	}
}
await browser.close();
if (changed) await writeFile(OUTPUT, JSON.stringify(synced, null, 2) + "\n");
process.exitCode = failed ? 1 : 0;
