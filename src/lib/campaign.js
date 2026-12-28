import { reactive, watch } from "vue";
import published from "@/assets/campaign/campaign.json";
import { normalizePilot } from "@/lib/pilot";

const STORAGE_KEY = "lancer-campaign-draft";

export const MISSION_STATUSES = {
	start: "Current briefing",
	success: "Success",
	"partial-success": "Partial success",
	failure: "Failure",
};

const copy = value => JSON.parse(JSON.stringify(value));
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Throws an Error with a message fit to show the user when the data is not a campaign
export function readCampaign(data) {
	const lists = ["pilots", "clocks", "log"];
	const valid =
		isObject(data) &&
		data.version === 1 &&
		isObject(data.missionStatus) &&
		lists.every(key => Array.isArray(data[key]) && data[key].every(isObject)) &&
		data.pilots.every(pilot => pilot.id && pilot.callsign && Array.isArray(pilot.mechSkills));
	if (!valid) throw new Error("That is not a campaign file saved from this page.");

	const clean = copy(data);
	return {
		version: 1,
		updatedAt: clean.updatedAt || null,
		pilots: clean.pilots.map(normalizePilot),
		missionStatus: Object.fromEntries(
			Object.entries(clean.missionStatus).filter(([, status]) => status in MISSION_STATUSES)
		),
		clocks: clean.clocks.map(clock => {
			const max = Math.min(12, Math.max(2, Number(clock.max) || 4));
			return {
				id: clock.id || newId(),
				name: String(clock.name || "Clock"),
				description: String(clock.description || ""),
				max,
				value: Math.min(max, Math.max(0, Number(clock.value) || 0)),
			};
		}),
		log: clean.log.map(entry => ({
			id: entry.id || newId(),
			title: String(entry.title || "Session"),
			date: String(entry.date || ""),
			mission: String(entry.mission || ""),
			notes: String(entry.notes || ""),
		})),
	};
}

function readDraft() {
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY);
		return stored ? readCampaign(JSON.parse(stored)) : null;
	} catch {
		return null;
	}
}

const draft = readDraft();

export const campaign = reactive(draft || readCampaign(published));
export const campaignState = reactive({ hasDraft: Boolean(draft), saveFailed: false });

// True when this browser holds edits that are older than the version on the site
export const publishedIsNewer = () =>
	campaignState.hasDraft && Boolean(published.updatedAt) && published.updatedAt > (campaign.updatedAt || "");

function save() {
	campaign.updatedAt = new Date().toISOString();
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(campaign));
		campaignState.saveFailed = false;
	} catch {
		campaignState.saveFailed = true;
	}
	campaignState.hasDraft = true;
}

let replacing = false;
watch(
	() => [campaign.pilots, campaign.missionStatus, campaign.clocks, campaign.log],
	() => {
		if (!replacing) save();
	},
	{ deep: true, flush: "sync" }
);

function replaceWith(data) {
	replacing = true;
	Object.assign(campaign, data);
	replacing = false;
}

export function loadCampaign(text) {
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("That is not a campaign file saved from this page.");
	}
	const loaded = readCampaign(data);
	replaceWith(loaded);
	save();
}

export function discardDraft() {
	window.localStorage.removeItem(STORAGE_KEY);
	replaceWith(readCampaign(published));
	campaignState.hasDraft = false;
	campaignState.saveFailed = false;
}
