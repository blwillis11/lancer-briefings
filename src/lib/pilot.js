import DOMPurify from "dompurify";

const list = value => (Array.isArray(value) ? value : []);

// Pilots added in COMP/CON from a share code can carry a reference mark in their name and callsign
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

// COMP/CON v3 embeds the full rules text of every item. Keep only what the site shows, plus the
// name, so homebrew content that is not in the bundled data still has one.
const slimItem = item =>
	item && {
		id: item.id,
		name: item.data?.name || item.name || "",
		flavorName: item.flavorName || "",
	};
const slimRanked = item => ({ id: item.id, rank: item.rank, name: item.data?.name || item.name || "" });
const slimSlot = slot => ({ size: slot.size, weapon: slimItem(slot.weapon) });
const slimMount = mount => ({
	mount_type: mount.mount_type,
	slots: list(mount.slots).map(slimSlot),
	extra: list(mount.extra).map(slimSlot),
});

function fromV3Mech(mech) {
	const { name, source, mechtype, description } = mech.frameData || {};
	return {
		id: mech.id,
		name: mech.name,
		frame: mech.frame,
		frameData: mech.frameData && { name, source, mechtype, description },
		cloud_portrait: mech.img?.cloud_portrait || "",
		portrait: mech.img?.portrait || "",
		active_loadout_index: mech.active_loadout_index || 0,
		loadouts: list(mech.loadouts).map(loadout => ({
			id: loadout.id,
			name: loadout.name,
			systems: list(loadout.systems).map(slimItem),
			mounts: list(loadout.mounts).map(slimMount),
		})),
	};
}

function fromV3(pilot) {
	const loadout = pilot.loadouts[pilot.active_index || 0] || pilot.loadouts[0] || {};
	return {
		id: pilot.id,
		callsign: pilot.callsign,
		name: pilot.name,
		player_name: pilot.player_name,
		background: pilot.background,
		level: pilot.level,
		status: pilot.status,
		history: pilot.history,
		text_appearance: pilot.text_appearance,
		mechSkills: pilot.mechSkills,
		skills: list(pilot.skills).map(slimRanked),
		talents: list(pilot.talents).map(slimRanked),
		licenses: list(pilot.licenses).map(license => ({
			id: license.id,
			rank: license.rank,
			name: [license.stub?.source, license.stub?.name].filter(Boolean).join(" "),
		})),
		reserves: list(pilot.reserves).map(({ data, ...reserve }) => ({ ...data, ...reserve })),
		clocks: pilot.bond?.clocks,
		bondId: pilot.bond?.id || "",
		cloud_portrait: pilot.img?.cloud_portrait || "",
		portrait: pilot.img?.portrait || "",
		lastModified: pilot.save?.lastModified,
		loadout: {
			name: loadout.name,
			armor: list(loadout.armor).map(slimItem),
			weapons: list(loadout.weapons).map(slimItem),
			gear: list(loadout.gear).map(slimItem),
		},
		mechs: list(pilot.mechs).map(fromV3Mech),
		state: { active_mech_id: pilot.favorite_mech || "" },
	};
}

// Reads the text of a COMP/CON export: a pilot, a pilot group, or a pilot in the legacy v2 format.
// Throws an Error with a message fit to show the user.
export function parsePilotExport(text) {
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("That is not a COMP/CON export. Load the exported JSON file, not a share code.");
	}
	if (data?.EXPORT_TYPE) data = data.data;
	const found = Array.isArray(data) ? data : data?.pilotData || [data];
	if (!found.length) throw new Error("There are no pilots in that export.");
	return found.map(pilot => {
		const isPilot =
			pilot?.id &&
			stripMark(pilot.callsign) &&
			Array.isArray(pilot.mechSkills) &&
			pilot.mechSkills.length === 4 &&
			Array.isArray(pilot.mechs);
		if (!isPilot) throw new Error("That file does not hold a COMP/CON pilot.");
		return normalizePilot(Array.isArray(pilot.loadouts) ? fromV3(pilot) : pilot);
	});
}

// The mech picked on the Campaign page, else the one marked active in COMP/CON, else the first
export function activeMech(pilot) {
	const byId = id => pilot.mechs.find(mech => mech.id === id);
	return byId(pilot.chosenMechId) || byId(pilot.state?.active_mech_id) || pilot.mechs[0];
}

// A linked pilot replaces the one it updates: same COMP/CON id, or same callsign
export function mergePilots(base, linked) {
	const merged = [...base];
	linked.forEach(pilot => {
		const index = merged.findIndex(x => x.id === pilot.id || callsignKey(x) === callsignKey(pilot));
		if (index === -1) merged.push(pilot);
		else merged[index] = { ...pilot, chosenMechId: pilot.chosenMechId || merged[index].chosenMechId };
	});
	return merged;
}

// Pilots refreshed from COMP/CON share links win unless a newer export was loaded by hand.
// A mech picked on the Campaign page is kept either way.
export function mergeSynced(pilots, synced) {
	const time = pilot => new Date(pilot.lastModified || 0).getTime() || 0;
	const samePilot = (a, b) => a.id === b.id || callsignKey(a) === callsignKey(b);
	const fresher = synced
		.map(pilot => ({ pilot, current: pilots.find(x => samePilot(x, pilot)) }))
		.filter(({ pilot, current }) => !current || time(pilot) >= time(current))
		.map(({ pilot, current }) => ({
			...pilot,
			chosenMechId: current?.chosenMechId || pilot.chosenMechId,
		}));
	return mergePilots(pilots, fresher);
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
