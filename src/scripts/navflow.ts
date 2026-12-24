/*
 * The bar answers a click at once. The paint moves from the link of the page you are on to
 * the one clicked, as it does between the media on the work page and the parts of the about
 * page: one pool of colour seen through every link's letters, its front running ahead and the
 * back following, with ripples along both that settle as it fills the new link. The underline
 * slides and the play and pause marks turn into each other at the same moment (Base.astro has
 * the styles, under .nav-moving).
 *
 * All of it starts on the bar you clicked, without waiting for the next page: that can take
 * half a second, while the page's parts leave. When the next page's bar takes over, its own
 * animations are moved on to the same moment, so nothing starts again.
 *
 * While the browser takes its pictures for the change of page the screen stands still, showing
 * the old bar as it was at that moment. The new bar waits at that same moment and carries on
 * when the screen moves again: otherwise the move would play out unseen behind the still
 * picture, and the bar would only be seen to jump.
 *
 * Only between pages under the bar, and only where the links are in a row: from the home page
 * they are on their way up into the bar, and on phones they are in the menu, which rolls up.
 */
import { carryLine } from './underline';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 37.49rem)');
const root = document.documentElement;
const pathOf = (url: URL) => url.pathname.replace(/\/$/, '') || '/';
const DURATION = 440;

const linkTo = (path: string) => document.querySelector<HTMLAnchorElement>(`.site-header .directory a[href="${CSS.escape(path)}"]`);

/** The paint's move from one link to another, picked up `elapsed` ms in. */
function flow(from: string, to: string, elapsed: number): Animation[] {
	if (elapsed >= DURATION) return [];
	const words = [...document.querySelectorAll<HTMLElement>('.site-header .directory [data-shift]')];
	const [a, b] = [from, to].map((path) => linkTo(path)?.querySelector<HTMLElement>('[data-shift]'));
	if (!a || !b || a === b) return [];
	const [start, end] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
	if (!start.width || !end.width) return [];
	const rightward = end.left > start.left;
	const moves = words.flatMap((word) => {
		const { left: at } = word.getBoundingClientRect();
		const edge = (name: string, x: number, y: number, leads: boolean) =>
			word.animate(
				{
					[name]: [x, y, y].map((v) => `${v - at}px`),
					offset: leads ? [0, 0.65, 1] : [0, 0.95, 1],
					easing: leads ? 'cubic-bezier(0.3, 0.5, 0.3, 1)' : 'cubic-bezier(0.55, 0, 0.3, 1)',
				},
				DURATION,
			);
		const size = parseFloat(getComputedStyle(word).fontSize);
		return [
			word.animate({ '--ripple': ['0px', `${size * 0.75}px`, '0px'], offset: [0, 0.3, 1], easing: 'ease-in-out' }, DURATION),
			word.animate({ '--flow': ['0px', `${size * 1.3}px`] }, { duration: DURATION, easing: 'ease-out' }),
			edge('--pink-from', start.left, end.left, !rightward),
			edge('--pink-to', start.right, end.right, rightward),
		];
	});
	moves.forEach((move) => (move.currentTime = elapsed));
	return moves;
}

/** Marks the link being left, whose play mark turns back into a pause. */
const leave = (path: string) =>
	document.querySelectorAll('.site-header .directory a').forEach((link) => link.toggleAttribute('data-left', link.getAttribute('href') === path));

// What the bar is showing a move between, and since when.
let moved: { from: string; to: string; at: number; stood?: number } | null = null;
let giveUp = 0;

document.addEventListener('astro:before-preparation', (event) => {
	if (calm.matches || phone.matches) return;
	const now = document.querySelector<HTMLAnchorElement>('.site-header .directory a[aria-current="page"]');
	const to = pathOf(event.to);
	const next = linkTo(to);
	if (!now || !next || now === next) return;
	const from = now.getAttribute('href')!;
	// Measured as the bar stands, then the bar is the next page's: the line slides and the marks turn.
	flow(from, to, 0);
	now.removeAttribute('aria-current');
	next.setAttribute('aria-current', 'page');
	leave(from);
	// Started afresh, if a second click came while the first was still playing.
	root.classList.remove('nav-moving');
	void root.offsetWidth;
	root.classList.add('nav-moving');
	// The line is the bar's own through this change, not a picture of it carried across (global.css).
	root.classList.add('line-slides');
	moved = { from, to, at: performance.now() };
	// A page that never comes: the bar goes back to the page it is on.
	clearTimeout(giveUp);
	giveUp = window.setTimeout(() => {
		if (!moved) return;
		moved = null;
		root.classList.remove('nav-moving', 'line-slides');
		const here = linkTo(pathOf(new URL(location.href)));
		document.querySelectorAll('.site-header .directory a').forEach((link) => {
			link.removeAttribute('data-left');
			if (link === here) link.setAttribute('aria-current', 'page');
			else link.removeAttribute('aria-current');
		});
	}, 8000);
});

// The next page is ready and the browser is about to take its pictures: the screen stands still from here.
document.addEventListener('astro:after-preparation', () => {
	if (moved) moved.stood = performance.now() - moved.at;
});

document.addEventListener('astro:before-swap', (event) => {
	const was = moved;
	moved = null;
	clearTimeout(giveUp);
	if (!was) return;
	// The swap replaces the root's classes.
	document.addEventListener('astro:after-swap', () => root.classList.add('line-slides'), { once: true });
	// Whether the change ran to its end or was cut short by the next click.
	const settle = () => !moved && root.classList.remove('line-slides');
	event.viewTransition.finished.then(settle, settle);
	/*
	 * The new page is in, with its bar's own animations just begun: they carry on from where
	 * the old bar's had got to. After every other listener has set the new page up.
	 */
	event.viewTransition.updateCallbackDone
		.then(() => {
			root.classList.remove('nav-moving');
			if (pathOf(new URL(location.href)) !== was.to) return;
			const elapsed = was.stood ?? performance.now() - was.at;
			leave(was.from);
			const marks = [...document.querySelectorAll('.site-header .directory .arrow, .site-header .directory .arrow *')].flatMap((part) =>
				part.getAnimations(),
			);
			marks.forEach((animation) => (animation.currentTime = elapsed));
			// Only the ones still under way wait. One that has already ended is left ended: paused and
			// played again it would start over, and the mark would be seen to turn a second time.
			const waiting = [...flow(was.from, was.to, elapsed), ...carryLine(was.from, was.to, elapsed), ...marks].filter((animation) => animation.playState !== 'finished');
			waiting.forEach((animation) => animation.pause());
			const carryOn = () => waiting.forEach((animation) => animation.playState === 'paused' && animation.play());
			event.viewTransition.ready.then(carryOn, carryOn);
		})
		.catch(() => {});
});

export {};
