import DOMPurify from "dompurify";

const LEGACY_HINT =
	"In COMP/CON, export the pilot with the v2 legacy option and load that file instead.";

const list = value => (Array.isArray(value) ? value : []);

// Pilots added in COMP/CON from a share code carry a reference mark in their name and callsign
const stripMark = value => String(value || "").replace(/※/g, "").trim();

export const callsignKey = pilot => stripMark(pilot.callsign).toUpperCase();

export function normalizePilot(raw) {
	const pilot = JSON.parse(JSON.stringify(raw));
	const loadout = pilot.loadout || {};
	return {
		...pilot,
		name: stripMark(pilot.name) || stripMark(pilot.callsign),
		callsign: stripMark(pilot.callsign),
		level: Number(pilot.level) || 0,
		history: pilot.history || "",
		text_appearance: pilot.text_appearance || "",
		mechs: list(pilot.mechs),
		skills: list(pilot.skills),
		talents: list(pilot.talents),
		licenses: list(pilot.licenses),
		reserves: list(pilot.reserves),
		clocks: list(pilot.clocks),
		loadout: {
			...loadout,
			armor: list(loadout.armor),
			weapons: list(loadout.weapons),
			gear: list(loadout.gear),
		},
	};
}

// Reads the text of a COMP/CON pilot export. Throws an Error with a message fit to show the user.
export function parsePilotExport(text) {
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("That is not a COMP/CON export. Load the exported JSON, not a share code.");
	}
	const found = Array.isArray(data) ? data : [data];
	if (!found.length) throw new Error("There are no pilots in that export.");
	return found.map(pilot => {
		const isPilot =
			pilot &&
			typeof pilot === "object" &&
			pilot.id &&
			stripMark(pilot.callsign) &&
			Array.isArray(pilot.mechSkills) &&
			pilot.mechSkills.length === 4 &&
			Array.isArray(pilot.mechs);
		if (!isPilot) throw new Error(`That file is not in the pilot format this site reads. ${LEGACY_HINT}`);
		return normalizePilot(pilot);
	});
}

// A linked pilot replaces the one it updates: same COMP/CON id, or same callsign
export function mergePilots(base, linked) {
	const merged = [...base];
	linked.forEach(pilot => {
		const index = merged.findIndex(x => x.id === pilot.id || callsignKey(x) === callsignKey(pilot));
		if (index === -1) merged.push(pilot);
		else merged[index] = pilot;
	});
	return merged;
}

export function pilotPortrait(pilot) {
	return pilot.cloud_portrait || pilot.portrait || `/pilots/${callsignKey(pilot)}.webp`;
}

export function mechPortrait(pilot, mech) {
	return mech?.cloud_portrait || mech?.portrait || `/mechs/${callsignKey(pilot)}.webp`;
}

// Biographies are rich text written in COMP/CON, so they are cleaned before being shown as HTML
export function pilotBiography(pilot) {
	let response = "";
	if (pilot.text_appearance) response += `<h2>APPEARANCE</h2> ${pilot.text_appearance}`;
	if (pilot.history) response += `<h2>HISTORY</h2> ${pilot.history}`;
	return DOMPurify.sanitize(response || "<h2> [ERR: REDACTED] </h2>");
}

export function usePlaceholder(event, src) {
	if (event.target.getAttribute("src") !== src) event.target.src = src;
}
