<template>
	<div class="pilot-modal">
		<div class="pilot-header-container">
			<div class="section-header clipped-medium-backward-bio">
				<img src="/icons/pilot.svg" />
				<h1>{{ pilot.name }} [{{ pilot.callsign }}]</h1>
			</div>
			<div class="rhombus-back">&nbsp;</div>
		</div>
		<div class="pilot markdown">
			<div v-html="getHistory()"/>
		</div>
	</div>
	<div class="pilot-modal portrait">
		<div class="pilot-header-container">
			<div class="section-header clipped-medium-backward-pilot">
				<img src="/icons/portrait.svg" />
				<h1>Pilot Artwork</h1>
			</div>
			<div class="rhombus-back">&nbsp;</div>
		</div>
		<div class="pilot">
			<img :src="pilotPortrait" class="portrait" @error="usePlaceholder($event, '/icons/pilot.svg')" />
		</div>
	</div>
</template>

<script>
import { VueMarkdownIt } from '@f3ve/vue-markdown-it';
import { mechPortrait, pilotBiography, pilotPortrait, usePlaceholder } from '@/lib/pilot';

export default {
	components: {
		VueMarkdownIt,
	},
	inheritAttrs: false,
	props: {
		pilot: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			markdownHtml: true,
		};
	},
	computed: {
    pilotPortrait() {
      return pilotPortrait(this.pilot)
    },
    mechPortrait() {
      return mechPortrait(this.pilot)
    },
	},
	methods: {
		usePlaceholder,
		getHistory() {
			return pilotBiography(this.pilot);
		},
	},
};
</script>