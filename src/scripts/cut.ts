/*
 * A change of page can be cut short. While one is playing the page is covered by the browser's
 * pictures of it, so clicks never reach the bar's links. This finds what in the bar was clicked,
 * by where its picture is at that moment (the links travel between the hero and the bar):
 *  - another page: what is on the move fades out quickly, the page is let go of the change, and
 *    the next page's change starts from the bar alone (the page under it stays out of sight, so
 *    nothing of it shows again on the way out);
 *  - the page already on its way, or a button (menu, paint): the change hurries to its
 *    end, then the button is pressed.
 */
import { navigate } from 'astro:transitions/client';

const root = document.documentElement;
type Change = { finished: Promise<unknown>; skipTransition(): void };
let current: Change | null = null;
let cutting = false;
// Where the last click asked to go. Clicks while a change is being cut are not lost: the last one wins.
let next: string | null = null;

document.addEventListener('astro:before-swap', (event) => {
	const change = event.viewTransition;
	current = change;
	change.finished.finally(() => {
		if (current === change) current = null;
	});
});
// The swap brings the new page's own classes, but in case it does not.
document.addEventListener('astro:after-swap', () => root.classList.remove('cut'));

const FADE = 160; // ms
const HURRY = 8; // times as fast
/** The bar's parts, which stay where they are when the page under them is cut. */
const BAR = /^(site-header|wordmark|nav-|paint-dot|play-|chosen-line)/;

const changing = () =>
	document.getAnimations().filter((a) => ((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition'));

/** Where a travelling part's picture is right now, or nothing if it is not travelling. */
function pictureOf(name: string) {
	const style = getComputedStyle(root, `::view-transition-group(${name})`);
	if (!style.transform || style.transform === 'none') return null;
	const m = new DOMMatrix(style.transform);
	return new DOMRect(m.e, m.f, parseFloat(style.width), parseFloat(style.height));
}

/** What in the bar is under the point: the link or button, as it shows mid-change. */
function hit(x: number, y: number) {
	const parts = [...document.querySelectorAll<HTMLElement>('.site-header :is(a[href], button)')];
	const PAD = 10;
	for (const el of parts) {
		const words = el.querySelector<HTMLElement>('[data-shift]');
		const name = el.matches('.wordmark') ? 'wordmark' : words ? `nav-${words.dataset.shift}` : null;
		const box = (name && pictureOf(name)) || el.getBoundingClientRect();
		if (!box.width) continue;
		if (x >= box.left - PAD && x <= box.right + PAD && y >= box.top - PAD && y <= box.bottom + PAD) return el;
	}
	return null;
}

/** Plays the rest of the change quickly, then does what was asked. */
function hurry(then: () => void) {
	const change = current;
	if (!change) return then();
	changing().forEach((a) => {
		a.playbackRate = HURRY;
		if (a.playState === 'paused') a.play();
	});
	change.finished.catch(() => {}).finally(then);
}

async function cut(href: string) {
	const change = current;
	if (!change) return;
	next = href;
	if (cutting) return;
	cutting = true;
	// Between the home page and the others the bar itself is on the move, so it fades too.
	const all = root.classList.contains('hero-shift');
	const names = new Set(
		changing()
			.map((a) => (a.effect as KeyframeEffect).pseudoElement!.match(/\((.+)\)$/)?.[1])
			.filter((name): name is string => !!name && (all || !BAR.test(name))),
	);
	const fades = [...names].map((name) =>
		root.animate({ opacity: [1, 0] }, { pseudoElement: `::view-transition-group(${name})`, duration: FADE, easing: 'ease-in', fill: 'forwards' }),
	);
	await new Promise((done) => setTimeout(done, FADE));
	root.classList.add('cut');
	change.skipTransition();
	await change.finished.catch(() => {});
	// Held at nothing, they would hold the next change's parts of the same names at nothing too.
	fades.forEach((fade) => fade.cancel());
	cutting = false;
	const to = next ?? href;
	next = null;
	// Back to the page the cut change had already reached: it only has to show again.
	if (new URL(to).pathname === location.pathname) return root.classList.remove('cut');
	navigate(to);
}

window.addEventListener(
	'click',
	(event) => {
		if (event.button !== 0 || event.target !== root) return;
		const el = hit(event.clientX, event.clientY);
		if (!el) return;
		event.preventDefault();
		event.stopPropagation();
		/*
		 * The pictures are up but the next page is not in yet (it is still being fetched, or the
		 * browser is still taking its pictures): nothing is playing to cut, so the click simply
		 * goes where it says, in place of the change that was about to start.
		 */
		if (!current) {
			if (!(el instanceof HTMLAnchorElement)) return el.click();
			if (new URL(el.href).pathname !== location.pathname || !cutting) navigate(el.href);
			return;
		}
		if (el instanceof HTMLAnchorElement) {
			const to = new URL(el.href);
			// Mid-cut, the click only changes where the cut ends up.
			if (cutting) return void cut(to.href);
			// Already on its way there: just get there sooner.
			if (to.pathname === location.pathname) return hurry(() => {});
			return void cut(to.href);
		}
		hurry(() => el.click());
	},
	{ capture: true },
);
