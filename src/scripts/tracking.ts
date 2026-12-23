/*
 * Worn-tape tracking lines over the home video. A canvas on top of the footage redraws
 * thin slices of the current picture pulled sideways, with white dropouts across them:
 *  - a ragged strip along the bottom edge, always there, as on a real VHS tape
 *  - a torn band that rolls up the screen every few seconds
 * The name and links sit above the canvas, so they are never disturbed.
 */
const LINES = 360; // drawn at about the tape's own resolution, then scaled up
const FRAME = 1000 / 24;
const ROLL = 2600; // how long a band takes to cross the screen
const REST = [4500, 9000]; // the calm between bands, shortest and longest
const FIRST = 900; // the first band comes soon after the page opens

const between = (a: number, b: number) => a + Math.random() * (b - a);

function track(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const fit = () => {
		canvas.height = LINES;
		canvas.width = Math.max(1, Math.round((LINES * video.clientWidth) / (video.clientHeight || 1)));
	};
	const resize = new ResizeObserver(fit);
	resize.observe(video);
	fit();

	/** Redraws one slice of the picture moved sideways, cropped the way object-fit: cover does. */
	const slice = (y: number, height: number, shift: number) => {
		const { width: w, height: h } = canvas;
		const { videoWidth: vw, videoHeight: vh } = video;
		const scale = Math.max(w / vw, h / vh);
		const left = (vw - w / scale) / 2;
		const top = (vh - h / scale) / 2;
		ctx.drawImage(video, left, top + y / scale, w / scale, height / scale, shift, y, w, height);
	};

	/** White flecks and dashes where the tape has lost its coating. */
	const dropouts = (y: number, height: number, count: number, strength: number) => {
		for (let i = 0; i < count; i++) {
			const length = Math.random() ** 3 * canvas.width * 0.35 + 3;
			ctx.fillStyle = `rgb(255 255 255 / ${between(0.2, 0.9) * strength})`;
			ctx.fillRect(between(-length, canvas.width), Math.round(y + Math.random() * height), length, 1);
		}
	};

	const tear = (top: number, height: number, pull: number, flecks: number, hasPicture: boolean) => {
		const lean = between(0.6, 1);
		let wander = 0;
		for (let y = 0; y < height; y += 2) {
			// Snaps sideways near the top of the band, then drags unevenly back to straight.
			const t = (y + 1) / height;
			const strength = t < 0.18 ? t / 0.18 : ((1 - t) / 0.82) ** 1.6;
			wander = wander * 0.7 + between(-5, 5);
			if (hasPicture) slice(top + y, 2, strength * pull * lean + wander * Math.min(1, strength * 2));
		}
		dropouts(top + height * 0.15, height * 0.7, flecks, 1);
	};

	let last = 0;
	let next = performance.now() + FIRST;
	const draw = (now: number) => {
		if (!canvas.isConnected) return resize.disconnect();
		requestAnimationFrame(draw);
		if (now - last < FRAME) return;
		// Back from another browser tab: do not start halfway through a band.
		if (now - last > 1000 && now > next) next = now + FIRST;
		last = now;

		const { width: w, height: h } = canvas;
		const hasPicture = video.readyState >= 2;
		ctx.clearRect(0, 0, w, h);
		// Paused: a clean still, with nothing moving over it.
		if (video.paused) return;

		// The bottom edge, pulled further the lower it gets.
		const edge = 9;
		for (let y = 0; y < edge; y++) if (hasPicture) slice(h - edge + y, 1, (y / edge) * w * 0.07 + between(-4, 4));
		dropouts(h - 5, 5, 7, 0.8);

		const rolled = (now - next) / ROLL;
		if (rolled < 0) return;
		if (rolled >= 1) {
			next = now + between(REST[0], REST[1]);
			return;
		}
		const band = h * 0.13;
		const top = h - rolled * (h + band);
		tear(top, band, w * 0.06, 26, hasPicture);
		// A thinner echo trailing below it.
		tear(top + band * 1.5, band * 0.25, w * -0.025, 5, hasPicture);
	};
	requestAnimationFrame(draw);
}

document.addEventListener('astro:page-load', () => {
	const video = document.querySelector<HTMLVideoElement>('.hero video');
	const canvas = document.querySelector<HTMLCanvasElement>('[data-tracking]');
	if (!video || !canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	track(video, canvas);
});

/*
 * Leaving the home page: the static (these lines and the film grain) goes at once, as when a tape
 * is stopped, so none of it shows while the page changes or is caught in the picture of the old
 * page that the transition moves. It goes as soon as a link to another page is pressed, a little
 * before the click, and comes back if the press does not end in a page change.
 */
const hero = () => document.querySelector<HTMLElement>('.hero:has([data-tracking])');
let leaving = false;
const quiet = (on: boolean) => hero()?.toggleAttribute('data-quiet', on);
const away = (target: EventTarget | null) => {
	const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href]') : null;
	return !!link && link.origin === location.origin && link.pathname !== location.pathname && !link.target;
};
document.addEventListener('pointerdown', (event) => {
	// With a modifier key the link opens in another tab, and this page stays as it is.
	const elsewhere = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
	if (!event.isPrimary || event.button !== 0 || elsewhere || !away(event.target)) return;
	quiet(true);
	// A press dragged off the link, or held and let go elsewhere, starts no page change.
	const back = () => setTimeout(() => leaving || quiet(false), 400);
	document.addEventListener('pointerup', back, { once: true });
	document.addEventListener('pointercancel', back, { once: true });
});
document.addEventListener('astro:before-preparation', (event) => {
	if (!hero()) return;
	leaving = true;
	quiet(true);
	// Wait for one frame drawn without it before the old page is pictured.
	const shown = new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
	const load = event.loader;
	event.loader = () => Promise.all([load(), shown]).then(() => {});
});
document.addEventListener('astro:page-load', () => {
	leaving = false;
});
