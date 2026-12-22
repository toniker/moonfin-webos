
const STANDARD_KEYS = {
	UP: 38,
	DOWN: 40,
	LEFT: 37,
	RIGHT: 39,
	ENTER: 13,
	ESCAPE: 27,
	BACKSPACE: 8,
	SPACE: 32,
	NUM_0: 48,
	NUM_1: 49,
	NUM_2: 50,
	NUM_3: 51,
	NUM_4: 52,
	NUM_5: 53,
	NUM_6: 54,
	NUM_7: 55,
	NUM_8: 56,
	NUM_9: 57,
};

const WEBOS_KEYS = {
	BACK: 461,
	PLAY: 415,
	PAUSE: 19,
	STOP: 413,
	REWIND: 412,
	FAST_FORWARD: 417,
	CHANNEL_UP: 33,
	CHANNEL_DOWN: 34,
	POINTER_HIDE: 1537,
	// shortcut: LG doesn't document a subtitle key, so this is the OIPF code its back, color and
	// transport keys already follow. Confirm on a remote with a CC button.
	CAPTION: 460,
};

export const KEYS = {
	...STANDARD_KEYS,
	...WEBOS_KEYS,
};

// Fast forward and rewind, and the track and page keys a remote may carry, page a list. 1 is a
// page forward, -1 a page back and 0 any other key.
const PAGE_FORWARD_KEYS = [KEYS.FAST_FORWARD || 417, 34];
const PAGE_BACK_KEYS = [KEYS.REWIND || 412, 33];
export const pageDirection = (keyCode) => {
	if (PAGE_FORWARD_KEYS.indexOf(keyCode) >= 0) return 1;
	if (PAGE_BACK_KEYS.indexOf(keyCode) >= 0) return -1;
	return 0;
};

export const isBackKey = (e) => {
	const code = e.keyCode || e.which;
	return code === KEYS.BACK || code === 27 || code === 8;
};

export const remoteShortcut = (e) => {
	if (e.key === 'Subtitle' || e.key === 'ClosedCaptionToggle') return 'subtitle';
	const code = e.keyCode || e.which;
	if (!code) return null;
	if (code === KEYS.CAPTION) return 'subtitle';
	if (code === KEYS.MTS) return 'audio';
	return null;
};

// A slow TV can take longer to draw a move than the remote takes to repeat a held arrow. Older engines
// stamp events when they're handled, so a repeat's wait can't be read off the event. A repeat that
// arrives before the last move has been drawn is dropped, so focus keeps pace with the key and stops
// when it's let go. A separate press always goes through.
const MAX_DRAW_WAIT_MS = 1000;
export const paceArrowKeys = (target = window) => {
	let held = null;
	let drawing = false;
	let acceptedAt = 0;
	// A message posted from the next frame's callback is handled once that frame has been drawn.
	const channel = new MessageChannel();
	channel.port1.onmessage = () => {
		drawing = false;
	};
	target.addEventListener('keydown', (e) => {
		const code = e.keyCode;
		if (code !== KEYS.UP && code !== KEYS.DOWN && code !== KEYS.LEFT && code !== KEYS.RIGHT) return;
		const repeat = e.repeat || held === code;
		held = code;
		// A page that stops drawing, hidden behind another app for one, can't hold the arrows forever.
		if (repeat && drawing && Date.now() - acceptedAt < MAX_DRAW_WAIT_MS) {
			e.preventDefault();
			e.stopImmediatePropagation();
			return;
		}
		drawing = true;
		acceptedAt = Date.now();
		window.requestAnimationFrame(() => channel.port2.postMessage(null));
	}, true);
	target.addEventListener('keyup', (e) => {
		if (e.keyCode === held) held = null;
	}, true);
};
