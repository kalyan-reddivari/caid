// Real recordings shown on the public site. Put the files in public/media/ and set their paths here.
// Leave a slot empty ('') to keep the animated illustration that shows in its place.
//
//   src     MP4 (H.264) video, plays muted and looped like a GIF
//   webm    optional WebM version of the same video (smaller; tried first)
//   gif     animated GIF, used only when there is no video
//   poster  still image shown before the video loads (JPG/PNG/WebP)
//   ratio   width / height of the recording, e.g. '16 / 9' or '4 / 3'

const MEDIA = {
  // How we build: "Watch a feature go from spec to staging"
  deliveryDemo: {
    src: '/media/delivery-demo.mp4', // rendered with Remotion from video/src/SpecToStaging.jsx
    webm: '/media/delivery-demo.webm',
    gif: '',
    poster: '/media/delivery-demo-poster.jpg',
    ratio: '16 / 9',
    caption: 'A feature going from spec to staging with our AI-driven lifecycle.',
  },

  // Home: one request, start to finish (Remotion, video/src/AgentRequest.jsx)
  agentRequest: {
    src: '/media/agent-request.mp4',
    webm: '/media/agent-request.webm',
    gif: '',
    poster: '/media/agent-request-poster.jpg',
    ratio: '16 / 9',
    caption: 'A refund asked for in Slack: the agent reads Salesforce and SAP as the person asking, the finance lead approves the exact amount, and a signed record is kept.',
  },

  // Products: Tradewire in 18 seconds (Remotion, video/src/TradewireFlow.jsx)
  tradewireFlow: {
    src: '/media/tradewire-flow.mp4',
    webm: '/media/tradewire-flow.webm',
    gif: '',
    poster: '/media/tradewire-flow-poster.jpg',
    ratio: '16 / 9',
    caption: 'Two companies sign one agreement, an agent opens an incident at its provider, both sides check it, and both keep one signed record.',
  },

  // AI Academy: "Inside a lab"
  academyLab: {
    src: '', // e.g. '/media/academy-lab.mp4'
    webm: '',
    gif: '',
    poster: '',
    ratio: '16 / 9',
    caption: 'A trainee working through a spec-driven lab with a coach and an AI pair.',
  },

  // Home: "Meet the team" (the section only appears once a file is set)
  teamIntro: {
    src: '', // e.g. '/media/team-intro.mp4'
    webm: '',
    gif: '',
    poster: '',
    ratio: '16 / 9',
    caption: 'Meet the people who build with CAID.',
  },
};

export default MEDIA;

// Product demo videos (about 2 minutes, with sound), keyed by the product id in src/content/products.js.
// Each shows with player controls under that product's drawing on the Products page; the drawing stays.
// To add one: put the MP4 (H.264 + AAC, faststart) and a poster JPG in public/media/ and add an entry here.
// A product with no entry (or an empty src) shows no video.
export const PRODUCT_DEMOS = {
  'agentcraft-studio': {
    src: '/media/agentcraft-demo.mp4',
    poster: '/media/agentcraft-demo-poster.jpg',
    ratio: '16 / 10',
    length: '2 min',
    caption: 'Agentcraft Studio demo: designing, running and testing an agent workflow.',
  },
  // Short tours cut from the CAID overview video (Dec 2026). Swap in full 2–3 min demos when ready.
  underwrit: {
    src: '/media/underwrit-demo.mp4',
    poster: '/media/underwrit-demo-poster.jpg',
    ratio: '16 / 9',
    length: '45 sec',
    caption: 'Underwrit tour: a risky agent action held for two approvers, policy per environment, and an evidence pack that verifies offline.',
  },
  orbitward: {
    src: '/media/orbitward-demo.mp4',
    poster: '/media/orbitward-demo-poster.jpg',
    ratio: '16 / 9',
    length: '55 sec',
    caption: 'Orbitward tour: an agent diagnoses an outage and drafts the fix, nothing runs until a person approves, and every workflow lands in a signed mission log.',
  },
  dryva: {
    src: '/media/dryva-demo.mp4',
    poster: '/media/dryva-demo-poster.jpg',
    ratio: '16 / 9',
    length: '3 min',
    caption: 'Dryva demo: a simulated dry run of a workflow, so you can see what it would do before it touches real systems.',
  },
};

export const demoFor = (id) => (PRODUCT_DEMOS[id]?.src ? PRODUCT_DEMOS[id] : null);

export const hasMedia = (slot) => !!(slot.src || slot.webm || slot.gif);
