import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { bursting } from './burst';

gsap.registerPlugin(SplitText);

let ctx: gsap.Context | undefined;

function heroIntro() {
	const hero = document.querySelector('.hero');
	// Arrived from another page: the name travels in from the top bar instead.
	if (!hero || document.documentElement.classList.contains('from-inside')) return;

	// The name arrives letter by letter in hard steps, like a tape finding its picture.
	const split = SplitText.create('.hero .name', { type: 'chars', aria: 'none' });
	gsap.set('.hero .name', { autoAlpha: 1 });

	gsap
		.timeline({ defaults: { ease: 'steps(3)' } })
		.fromTo('.hero .osd', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0.2)
		.from(split.chars, { autoAlpha: 0, y: 28, duration: 0.35, stagger: 0.06 }, 0.45)
		.fromTo('.hero .role', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, '>-0.05')
		.set('.hero .directory', { autoAlpha: 1 }, '<')
		.from('.hero .directory li', { autoAlpha: 0, x: -12, duration: 0.25, stagger: 0.07 }, '<');
}

document.addEventListener('astro:page-load', () => {
	ctx = gsap.context(() => {
		gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
			heroIntro();
		});
	});
});

// Clear animations before the client router swaps pages.
document.addEventListener('astro:before-swap', () => {
	ctx?.revert();
	ctx = undefined;
});

/*
 * The first frames of a page change are slow ones: the browser paints the new page's
 * picture, then its pictures as they come in. Every part of the change waits at its
 * start until frames are quick again, so nothing lurches forward on a slow one, and
 * then all set off together.
 */
const HOLD = { least: 4, most: 14, calm: 3 }; // frames
const changing = () =>
	document.getAnimations().filter((a) => ((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition'));
document.addEventListener('astro:before-swap', (event) => {
	event.viewTransition.ready
		.then(() => {
			// Anything added while waiting (other scripts add their own parts) waits at its start too.
			const stop = () =>
				changing().forEach((a) => {
					if (a.playState !== 'running') return;
					a.pause();
					a.currentTime = 0;
				});
			stop();
			// Quick is near the screen's own pace, whatever its refresh rate.
			let [frames, quick, last, pace] = [0, 0, performance.now(), Infinity];
			const wait = (now: number) => {
				stop();
				const gap = now - last;
				last = now;
				if (frames) pace = Math.min(pace, gap);
				quick = frames && gap < pace * 1.5 ? quick + 1 : 0;
				if (++frames < HOLD.most && (frames < HOLD.least || quick < HOLD.calm)) return void requestAnimationFrame(wait);
				changing().forEach((a) => a.playState === 'paused' && a.play());
			};
			requestAnimationFrame(wait);
		})
		.catch(() => {});
});

// Home hero <-> inner pages: mark the navigation so global.css can time the move
// of the name and directory between the hero and the top bar.
const isHome = (url: URL) => url.pathname.replace(/\/$/, '') === '';
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
let shift: { toHome: boolean; paused: boolean; done: Promise<unknown> } | undefined;

// Leaving home: drop the name's glow before the browser takes its picture of the page.
document.addEventListener('astro:before-preparation', (event) => {
	if (isHome(event.from) && !isHome(event.to)) document.documentElement.classList.add('flat-name');
});

document.addEventListener('astro:before-swap', (event) => {
	shift =
		isHome(event.from) !== isHome(event.to)
			? {
					toHome: isHome(event.to),
					// Left with the footage paused: its two bars travel to the bar before turning into the triangle.
					paused: Boolean(document.querySelector('.hero[data-paused]')),
					done: event.viewTransition.finished,
				}
			: undefined;
});

/*
 * On phones, between home and the other pages, the old page goes by itself: it starts to fade at
 * the tap, while the next page loads, rather than waiting for the browser's pictures of both. Only
 * the name and the dot are left for the change to carry, on timings of their own (.left-first in
 * global.css). Not while the menu is open, which has its own way out.
 */
const LEAVE = 200; // ms
const phone = window.matchMedia('(max-width: 37.49rem)');
let leftFirst = false;
let goodbye: Animation[] = [];
const stay = () => {
	goodbye.forEach((animation) => animation.cancel());
	goodbye = [];
};
document.addEventListener('astro:before-preparation', (event) => {
	leftFirst =
		phone.matches &&
		!still.matches &&
		isHome(event.from) !== isHome(event.to) &&
		event.navigationType !== 'traverse' &&
		!document.querySelector('.site-header[data-open]');
	if (!leftFirst) return stay();
	// Already out of sight when the change before this one was cut short (cut.ts).
	const duration = document.documentElement.classList.contains('cut') ? 0 : LEAVE;
	const fade = (selector: string, to: Keyframe) =>
		document.querySelectorAll(selector).forEach((element) =>
			goodbye.push(element.animate(to, { duration, easing: 'ease-out', fill: 'forwards' })),
		);
	if (isHome(event.from)) {
		// Each part that has a picture of its own in the change must itself be faded, not what it sits in.
		fade('.hero :is(video, .play, .play-arrow, .counter, .role, [data-shift])', { opacity: 0 });
		// The words alone: the red dot beside them stays, to become the paint dot.
		fade('.hero .rec', { color: 'transparent', textShadow: 'none' });
	} else fade('.frame, .bubbles, .lens, .contact-lens, .menu-toggle', { opacity: 0 });
	// By the clock, not the fades' own ends, which wait for a frame and so hold a slow phone up.
	const gone = new Promise((done) => setTimeout(done, duration));
	const load = event.loader;
	event.loader = () => Promise.all([load(), gone]).then(() => {});
});

/*
 * Choosing a page from the open phone menu: the menu rolls up over the new page. Its
 * height is needed because the browser's picture of the bar includes the menu below it.
 */
document.addEventListener('astro:before-swap', (event) => {
	const menu = document.querySelector<HTMLElement>('.site-header[data-open] .directory');
	if (!menu) return;
	const height = menu.offsetHeight;
	const root = document.documentElement;
	document.addEventListener(
		'astro:after-swap',
		() => {
			root.style.setProperty('--menu-height', `${height}px`);
			root.classList.add('menu-shut');
		},
		{ once: true },
	);
	event.viewTransition.finished.finally(() => {
		root.classList.remove('menu-shut');
		root.style.removeProperty('--menu-height');
	});
});

/*
 * Between the inner pages (work <-> about), the pages trade places part by part: each part
 * slides off through the edge of the screen nearest to it, and each part of the next page
 * slides in through its own nearest edge. global.css names the parts while .page-shift is on.
 * The classes go on before the browser's picture of the old page, and again after the swap,
 * which replaces the root's classes.
 */
const pathOf = (url: URL) => url.pathname.replace(/\/$/, '');
/** A change between two pages under the bar, which stays where it is. */
const inner = (from: URL, to: URL) => !isHome(from) && !isHome(to) && pathOf(from) !== pathOf(to);
// To and from the contact page the parts burst off and spring back by themselves (burst.ts): only the bar is this change's.
const between = (from: URL, to: URL) => inner(from, to) && !bursting(from, to);
const pageShift = (from: URL, to: URL, arrived = false) => {
	const root = document.documentElement;
	root.classList.add('page-shift');
	root.classList.toggle('burst', bursting(from, to));
	// The link of the page being left: its mark turns back into a pause (Base.astro).
	if (arrived) document.querySelector(`.site-header .directory a[href="${pathOf(from)}"]`)?.setAttribute('data-left', '');
	// Only the new page plays its bar's marks turning into each other; the old one holds still.
	root.classList.toggle('page-arrived', arrived);
	root.classList.toggle('to-about', pathOf(to) === '/about');
	root.classList.toggle('to-work', pathOf(to) === '/work');
};
const endPageShift = () =>
	document.documentElement.classList.remove('page-shift', 'page-arrived', 'to-about', 'to-work', 'burst');

/** The parts that move, by the names global.css gives them. In order of leaving. */
const PARTS: [string, string][] = [
	['.reel .strip', 'shift-strip'],
	['.reel .grid', 'shift-grid'],
	['.reel .viewer:not(.viewer-outline)', 'shift-viewer'],
	['.reel .media', 'shift-media'],
	['.about .text', 'shift-text'],
	['.about .tab-row', 'shift-tabs'],
	['.about .portrait', 'shift-portrait'],
	// The chosen name, where it stands over the text as its heading (about.astro names it there).
	['.about .word[aria-selected="true"]', 'shift-heading'],
];
// around: what its way off is judged by, where that is more than the part itself.
type Part = { name: string; box: DOMRect; around?: DOMRect };
/** Where each part on the page is now, if it is showing. */
const measure = (shown = false): Part[] =>
	PARTS.flatMap(([selector, name]) => {
		const element = document.querySelector<HTMLElement>(selector);
		let box = element?.getBoundingClientRect();
		// Only a part while it is named as one: beside her, the chosen name is one of the row.
		if (element && name === 'shift-heading' && getComputedStyle(element).viewTransitionName !== name) return [];
		// The names lie outside their row's own box: the row has to go far enough to take every
		// one of them off the screen. Not the heading, which leaves by itself.
		// They still leave by the edge all three of them together are nearest, whichever is the heading.
		let around: DOMRect | undefined;
		if (box && name === 'shift-tabs') {
			const row = box;
			const over = (names: Element[]) => {
				const all = [row, ...names.map((child) => child.getBoundingClientRect())];
				const [left, top] = [Math.min(...all.map((b) => b.left)), Math.min(...all.map((b) => b.top))];
				return new DOMRect(left, top, Math.max(...all.map((b) => b.right)) - left, Math.max(...all.map((b) => b.bottom)) - top);
			};
			const names = [...element!.children];
			around = over(names);
			box = over(names.filter((child) => getComputedStyle(child).viewTransitionName === 'none'));
		}
		return element && box?.width && element.checkVisibility({ opacityProperty: shown }) ? [{ name, box, around }] : [];
	});
/** How far a part must move to be all the way off the screen, through the edge nearest its middle. */
const away = ({ box, around = box }: Part) => {
	const [width, height] = [innerWidth, innerHeight];
	// Judged by the part of it on the screen: a long grid runs far below.
	const x = (Math.max(around.left, 0) + Math.min(around.right, width)) / 2;
	const y = (Math.max(around.top, 0) + Math.min(around.bottom, height)) / 2;
	const edges = [
		// Gaps as shares of the screen's width or height, so a tall phone screen still counts
		// its top as near.
		{ gap: x / width, move: [-box.right, 0] },
		{ gap: (width - x) / width, move: [width - box.left, 0] },
		{ gap: y / height, move: [0, -box.bottom] },
		{ gap: (height - y) / height, move: [0, height - box.top] },
	];
	const [dx, dy] = edges.reduce((a, b) => (b.gap < a.gap ? b : a)).move;
	return `${dx}px ${dy}px`;
};
/**
 * Each part with the one it follows and its turn in the order. The heading over the text is part
 * of the text in all but name: it goes the way the text goes, at the same moment.
 */
const led = (parts: Part[]) => {
	const text = parts.find((part) => part.name === 'shift-text');
	const rest = parts.filter((part) => part.name !== 'shift-heading');
	return parts.map((part) => {
		const guide = part.name === 'shift-heading' && text ? text : part;
		return { part, guide, turn: Math.max(0, rest.indexOf(guide)) };
	});
};

document.addEventListener('astro:before-preparation', (event) => {
	if (inner(event.from, event.to)) pageShift(event.from, event.to);
	else endPageShift();
});
document.addEventListener('astro:before-swap', (event) => {
	if (!inner(event.from, event.to)) return endPageShift();
	if (bursting(event.from, event.to)) {
		document.addEventListener('astro:after-swap', () => pageShift(event.from, event.to, true), { once: true });
		event.viewTransition.finished.finally(endPageShift);
		return;
	}
	const leaving = measure(true);
	let arriving: Part[] = [];
	const sliding: Animation[] = [];
	document.addEventListener(
		'astro:after-swap',
		() => {
			pageShift(event.from, event.to, true);
			arriving = measure();
		},
		{ once: true },
	);
	event.viewTransition.ready
		.then(() => {
			if (still.matches) return;
			const root = document.documentElement;
			const play = (pseudo: string, keyframes: Keyframe[] | PropertyIndexedKeyframes, timing: KeyframeAnimationOptions) =>
				sliding.push(root.animate(keyframes, { pseudoElement: `::view-transition-${pseudo}`, fill: 'both', ...timing }));

			// The old page goes first, all of it. Her portrait fades away quickly; the rest slides off.
			let cleared = 0;
			led(leaving).forEach(({ part, guide, turn }) => {
				const portrait = part.name === 'shift-portrait';
				const delay = turn * 50;
				const duration = portrait ? 200 : 420;
				cleared = Math.max(cleared, delay + duration);
				if (portrait) play(`old(${part.name})`, { opacity: [1, 0] }, { duration, delay, easing: 'ease-in' });
				else
					play(`old(${part.name})`, { translate: ['0px 0px', away(guide)] }, {
						duration,
						delay,
						easing: 'cubic-bezier(0.55, 0, 0.8, 0.4)',
					});
			});
			play('old(page-content)', { opacity: [1, 0] }, { duration: Math.min(cleared, 250), easing: 'ease-in' });
			const landing = cleared;
			// What fades in starts a little before the last part is quite gone: it begins faint, so
			// nothing shows over anything, and the screen is not left empty between the pages.
			const fading = Math.max(0, cleared - 140);

			// Only then the new page, so nothing passes over anything else. Her portrait does not
			// slide in: it fades in where it stands. The rest come in the other way round from how
			// the old page left: the last to leave, the first to arrive.
			play('new(page-content)', { opacity: [0, 1] }, { duration: 300, delay: fading, easing: 'ease-out' });
			led(arriving.reverse()).forEach(({ part, guide, turn }) => {
				if (part.name === 'shift-portrait')
					return play(`new(${part.name})`, { opacity: [0, 1] }, { duration: 700, delay: fading, easing: 'ease-out' });
				play(`new(${part.name})`, { translate: [away(guide), '0px 0px'] }, {
					duration: 600,
					delay: landing + turn * 60,
					easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
				});
			});
		})
		.catch(() => {});
	event.viewTransition.finished.finally(() => {
		endPageShift();
		sliding.forEach((animation) => animation.cancel());
	});
});

document.addEventListener('astro:after-swap', () => {
	const root = document.documentElement;
	root.classList.remove('hero-shift', 'from-inside', 'flat-name', 'from-paused', 'calm-hero', 'left-first');
	stay();
	if (!shift) return;
	// With motion turned down, the name and links do not fly between the hero and the bar:
	// the old page fades out and the new one fades in, like any other change of page.
	if (still.matches) {
		root.classList.add('calm-hero');
		shift.done.finally(() => root.classList.remove('calm-hero'));
		return;
	}
	root.classList.add('hero-shift');
	if (shift.toHome) root.classList.add('from-inside', 'flat-name');
	// from-inside stays until the next navigation so the hero is not hidden again.
	if (shift.paused) root.classList.add('from-paused');
	if (leftFirst) root.classList.add('left-first');
	shift.done.finally(() => root.classList.remove('hero-shift', 'flat-name', 'from-paused', 'left-first'));
});
