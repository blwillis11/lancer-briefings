<template>
	<div id="campaign" class="campaign">
		<div class="panel toolbar">
			<div class="toolbar-status">
				<strong>{{ state.hasDraft ? "Edited in this browser" : "Showing the published campaign" }}</strong>
				<span v-if="state.saveFailed" class="error">
					This browser could not save your changes. Save the campaign file before you leave.
				</span>
				<span v-else-if="newerPublished">
					The site has a newer campaign than your copy. Discard your edits to see it.
				</span>
				<span v-else-if="state.hasDraft">
					Your group sees these changes once campaign.json is replaced in the repository.
				</span>
			</div>
			<button type="button" @click="download">Save campaign file</button>
			<label class="button">
				Load campaign file
				<input type="file" accept=".json,application/json" @change="loadFile" />
			</label>
			<button v-if="state.hasDraft && !confirmDiscard" type="button" @click="confirmDiscard = true">
				Discard my edits
			</button>
			<template v-if="confirmDiscard">
				<button type="button" class="danger" @click="discard">Discard for good</button>
				<button type="button" @click="confirmDiscard = false">Keep them</button>
			</template>
			<p v-if="fileError" class="error" role="alert">{{ fileError }}</p>
		</div>

		<section class="panel-section">
			<div class="section-header clipped-medium-backward">
				<img src="/icons/pilot.svg" alt="" />
				<h1>Pilots</h1>
			</div>
			<div class="panel">
				<p class="hint">
					In COMP/CON's pilot roster, open a pilot's options and choose Export Pilot, then load the file
					here. You can also export a whole group. Loading a pilot again updates it.
				</p>
				<label class="button">
					Load pilot files
					<input type="file" accept=".json,application/json" multiple @change="linkFiles" />
				</label>
				<form class="stack" @submit.prevent="linkText">
					<label>
						Or paste the export
						<textarea v-model="pasted" rows="2"></textarea>
					</label>
					<button type="submit" :disabled="!pasted.trim()">Add pasted pilot</button>
				</form>
				<p v-if="pilotMessage" role="status">{{ pilotMessage }}</p>
				<p v-for="error in pilotErrors" :key="error" class="error" role="alert">{{ error }}</p>
				<ul class="rows">
					<li v-for="pilot in pilots" :key="pilot.id" class="wrap">
						<div class="grow">
							<strong>{{ pilot.callsign }}</strong>
							<span>{{ pilot.name }}<template v-if="pilot.player_name"> / {{ pilot.player_name }}</template></span>
						</div>
						<select
							v-if="isLinked(pilot) && pilot.mechs.length > 1"
							:aria-label="`Active mech for ${pilot.callsign}`"
							:value="activeMech(pilot).id"
							@change="chooseMech(pilot, $event.target.value)">
							<option v-for="mech in pilot.mechs" :key="mech.id" :value="mech.id">{{ mech.name }}</option>
						</select>
						<span>LL {{ pilot.level }}</span>
						<button v-if="isLinked(pilot)" type="button" :aria-label="`Remove ${pilot.callsign}`" @click="unlink(pilot)">
							Remove
						</button>
					</li>
				</ul>
			</div>
		</section>

		<section class="panel-section">
			<div class="section-header clipped-medium-backward">
				<img src="/icons/campaign.svg" alt="" />
				<h1>Progress</h1>
			</div>
			<div class="panel">
				<h2>Missions</h2>
				<ul class="rows">
					<li v-for="mission in missions" :key="mission.slug">
						<div class="grow">
							<strong>{{ mission.name }}</strong>
							<span>Mission {{ mission.slug }}</span>
						</div>
						<select
							:aria-label="`Result of ${mission.name}`"
							:value="mission.status"
							@change="campaign.missionStatus[mission.slug] = $event.target.value">
							<option v-for="(label, status) in statuses" :key="status" :value="status">{{ label }}</option>
						</select>
					</li>
				</ul>
				<h2>Clocks</h2>
				<ul class="rows">
					<li v-for="clock in campaign.clocks" :key="clock.id" class="wrap">
						<div class="grow">
							<strong>{{ clock.name }}</strong>
							<span>{{ clock.value }} of {{ clock.max }}</span>
						</div>
						<button type="button" :aria-label="`Untick ${clock.name}`" :disabled="clock.value === 0" @click="clock.value--">−</button>
						<button type="button" :aria-label="`Tick ${clock.name}`" :disabled="clock.value === clock.max" @click="clock.value++">+</button>
						<button type="button" :aria-label="`Remove ${clock.name}`" @click="remove('clocks', clock)">Remove</button>
						<div class="segments" aria-hidden="true">
							<i v-for="n in clock.max" :key="n" :class="{ filled: n <= clock.value }"></i>
						</div>
					</li>
				</ul>
				<form class="stack" @submit.prevent="addClock">
					<label>New clock <input v-model="clockDraft.name" required maxlength="80" /></label>
					<label>What it tracks <input v-model="clockDraft.description" maxlength="200" /></label>
					<label>
						Segments
						<select v-model.number="clockDraft.max">
							<option v-for="n in [4, 6, 8, 10, 12]" :key="n" :value="n">{{ n }}</option>
						</select>
					</label>
					<button type="submit">Add clock</button>
				</form>
			</div>
		</section>

		<section class="panel-section">
			<div class="section-header clipped-medium-backward">
				<img src="/icons/events.svg" alt="" />
				<h1>Session log</h1>
			</div>
			<div class="panel">
				<form class="stack" @submit.prevent="addEntry">
					<label>Title <input v-model="entryDraft.title" required maxlength="120" /></label>
					<div class="pair">
						<label>Date <input v-model="entryDraft.date" type="date" /></label>
						<label>
							Mission
							<select v-model="entryDraft.mission">
								<option value="">None</option>
								<option v-for="mission in missions" :key="mission.slug" :value="mission.slug">{{ mission.name }}</option>
							</select>
						</label>
					</div>
					<label>What happened <textarea v-model="entryDraft.notes" rows="4"></textarea></label>
					<button type="submit">Add session</button>
				</form>
				<article v-for="entry in sessions" :key="entry.id" class="entry">
					<div class="entry-head">
						<h2>{{ entry.title }}</h2>
						<button type="button" :aria-label="`Remove ${entry.title}`" @click="remove('log', entry)">Remove</button>
					</div>
					<p class="hint">{{ [entry.date, missionName(entry.mission)].filter(Boolean).join(" / ") }}</p>
					<p class="notes">{{ entry.notes }}</p>
				</article>
			</div>
		</section>
	</div>
</template>

<script>
import {
	campaign,
	campaignState,
	discardDraft,
	loadCampaign,
	MISSION_STATUSES,
	newId,
	publishedIsNewer,
} from "@/lib/campaign";
import { activeMech, mergePilots, parsePilotExport } from "@/lib/pilot";

const today = () => {
	const now = new Date();
	return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const emptyClock = () => ({ name: "", description: "", max: 6 });
const emptyEntry = () => ({ title: "", date: today(), mission: "", notes: "" });

export default {
	inheritAttrs: false,
	props: {
		missions: { type: Array, required: true },
		pilots: { type: Array, required: true },
	},
	data() {
		return {
			campaign,
			state: campaignState,
			statuses: MISSION_STATUSES,
			pasted: "",
			pilotMessage: "",
			pilotErrors: [],
			fileError: "",
			confirmDiscard: false,
			clockDraft: emptyClock(),
			entryDraft: emptyEntry(),
		};
	},
	computed: {
		newerPublished: () => publishedIsNewer(),
		sessions() {
			return [...this.campaign.log].reverse().sort((a, b) => b.date.localeCompare(a.date));
		},
	},
	methods: {
		activeMech,
		chooseMech(pilot, id) {
			this.campaign.pilots.find(x => x.id === pilot.id).chosenMechId = id;
		},
		link(text) {
			const added = parsePilotExport(text);
			this.campaign.pilots = mergePilots(this.campaign.pilots, added);
			return added.map(pilot => pilot.callsign);
		},
		showLinked(names, errors) {
			this.pilotMessage = names.length ? `Loaded ${names.join(", ")}.` : "";
			this.pilotErrors = errors;
		},
		async linkFiles(event) {
			const files = [...event.target.files];
			event.target.value = "";
			const names = [];
			const errors = [];
			for (const file of files) {
				try {
					names.push(...this.link(await file.text()));
				} catch (error) {
					errors.push(`${file.name}: ${error.message}`);
				}
			}
			this.showLinked(names, errors);
		},
		linkText() {
			try {
				this.showLinked(this.link(this.pasted), []);
				this.pasted = "";
			} catch (error) {
				this.showLinked([], [error.message]);
			}
		},
		isLinked(pilot) {
			return this.campaign.pilots.some(x => x.id === pilot.id);
		},
		unlink(pilot) {
			this.remove("pilots", pilot);
			this.showLinked([], []);
		},
		remove(key, item) {
			this.campaign[key] = this.campaign[key].filter(x => x.id !== item.id);
		},
		addClock() {
			this.campaign.clocks.push({ id: newId(), value: 0, ...this.clockDraft });
			this.clockDraft = emptyClock();
		},
		addEntry() {
			this.campaign.log.push({ id: newId(), ...this.entryDraft });
			this.entryDraft = emptyEntry();
		},
		missionName(slug) {
			return this.missions.find(x => x.slug === slug)?.name || "";
		},
		download() {
			const blob = new Blob([JSON.stringify(this.campaign, null, 2) + "\n"], { type: "application/json" });
			const link = document.createElement("a");
			link.href = URL.createObjectURL(blob);
			link.download = "campaign.json";
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 1000);
		},
		async loadFile(event) {
			const [file] = event.target.files;
			event.target.value = "";
			if (!file) return;
			try {
				loadCampaign(await file.text());
				this.fileError = "";
			} catch (error) {
				this.fileError = error.message;
			}
		},
		discard() {
			discardDraft();
			this.confirmDiscard = false;
		},
	},
};
</script>

<style scoped>
.campaign {
	box-sizing: border-box;
	width: calc(100vw - 90px);
	height: calc(100vh - 95px);
	overflow: auto;
	padding: 24px 30px;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 24px 30px;
	align-content: start;
	color: var(--text-markdown-p);
	font-family: "Titillium Web", sans-serif;
	font-size: 16px;
}

@media (min-width: 900px) {
	.campaign {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (min-width: 1280px) {
	.campaign {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}

.campaign .section-header {
	color: var(--text-headers);
}

.campaign * {
	box-sizing: border-box;
}

.panel {
	padding: 16px;
	background: #161c1df2;
	border: 1px solid var(--primary-color);
}

.panel-section {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.toolbar {
	grid-column: 1 / -1;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
}

.toolbar-status {
	flex: 1 1 320px;
}

.toolbar-status span,
.rows .grow span {
	display: block;
	font-size: 14px;
	color: var(--text-markdown-h1);
}

.toolbar p {
	flex-basis: 100%;
}

.panel h2 {
	font-family: "Big Shoulders Display", sans-serif;
	font-size: 20px;
	font-weight: 800;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	margin: 0;
}

.rows + h2 {
	margin-top: 24px;
}

.panel p {
	margin: 0 0 12px;
}

.hint {
	color: var(--text-markdown-h1);
	font-size: 14px;
}

.campaign .error {
	color: #ff9d8f;
}

.rows {
	list-style: none;
	margin: 0;
	padding: 0;
}

.rows li {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 0;
	border-bottom: 1px solid var(--location-separator);
}

.rows li.wrap {
	flex-wrap: wrap;
}

.grow {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}

.segments {
	flex-basis: 100%;
	display: flex;
	gap: 3px;
}

.segments i {
	flex: 1;
	height: 10px;
	background: var(--location-separator);
}

.segments i.filled {
	background: var(--primary-color);
}

.stack {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 10px;
	margin: 16px 0;
}

.stack label {
	width: 100%;
	font-size: 14px;
}

.pair {
	display: flex;
	gap: 10px;
	width: 100%;
}

.pair label {
	flex: 1;
	min-width: 0;
}

.stack input,
.stack textarea,
.campaign select {
	display: block;
	width: 100%;
	padding: 8px;
	color: white;
	color-scheme: dark;
	background: #0b0f10;
	border: 1px solid #7d8788;
	font: inherit;
	font-size: 16px;
}

.campaign .rows select {
	width: auto;
}

.stack textarea {
	resize: vertical;
}

.campaign button,
.campaign .button {
	display: inline-block;
	min-height: 36px;
	padding: 6px 12px;
	color: white;
	background: transparent;
	border: 1px solid var(--primary-color);
	font: inherit;
	font-size: 14px;
	cursor: pointer;
}

.campaign button:hover:not(:disabled),
.campaign .button:hover {
	background: var(--highlight-active);
}

.campaign button:disabled {
	opacity: 0.45;
	cursor: default;
}

.campaign button.danger {
	background: var(--mission-failure);
	border-color: var(--mission-failure);
}

.button input {
	position: absolute;
	width: 1px;
	height: 1px;
	opacity: 0;
}

.campaign :is(button, input, select, textarea):focus-visible,
.button:focus-within {
	outline: 2px solid white;
	outline-offset: 2px;
}

.entry {
	padding: 14px 0;
	border-top: 1px solid var(--location-separator);
}

.entry-head {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 12px;
}

.notes {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
</style>
