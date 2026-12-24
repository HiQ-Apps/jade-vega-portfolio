/*
 * To and from the contact page, the pages burst apart. Going there, each part of the page slides
 * off through the edge of the screen nearest its middle, and the contact details surface on the
 * empty screen. Coming back, the details leave the same way, each line through the nearest edge
 * of their space (under the bar, never over it), and the page's parts spring home, overshooting
 * a touch and settling.
 *
 * The parts themselves move, before the page changes and after it, so the change in between only
 * swaps one empty screen for another (motion.ts and global.css keep it out of the way). Between
 * the home page and the contact page the name and links travel instead, as for any other page.
 */
const PARTS = [
	'.reel .strip',
	'.reel .grid',
	'.reel .viewer:not(.viewer-outline)',
	'.about .text',
	'.about .photo',
	'.about .tab-row',
	'.lost .screen',
	'.lost .osd',
	'.lost .note',
	'.site-footer',
];
const OUT = 420;
const STAGGER = 50;
// Parts sent one way on purpose go one after another, a burst rather than a block.
const BURST = 40;
const HOME = 520;
// The new page's first frames are slow ones: its parts set off just after them.
const ARRIVE = 90;

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const pathOf = (url: URL) => url.pathname.replace(/\/$/, '');
const isContact = (url: URL) => pathOf(url) === '/contact';
/** A change between the contact page and another page that is not home. */
export const bursting = (from: URL, to: URL) =>
	!!pathOf(from) && !!pathOf(to) && pathOf(from) !== pathOf(to) && (isContact(from) || isContact(to));

/**
 * How far a part must move to be all the way out of an area (the screen, unless given),
 * through the area's edge nearest the part's middle.
 */
const away = (box: DOMRect, area = new DOMRect(0, 0, innerWidth, innerHeight), forced?: number) => {
	const { left, top, width, height } = area;
	const x = (Math.max(box.left, left) + Math.min(box.right, left + width)) / 2 - left;
	const y = (Math.max(box.top, top) + Math.min(box.bottom, top + height)) / 2 - top;
	const edges = [
		{ gap: x / width, move: [left - box.right, 0] },
		{ gap: (width - x) / width, move: [left + width - box.left, 0] },
		{ gap: y / height, move: [0, top - box.bottom] },
		{ gap: (height - y) / height, move: [0, top + height - box.top] },
	];
	const nearest = forced === undefined ? edges.reduce((a, b) => (b.gap < a.gap ? b : a)) : edges[forced];
	return { move: nearest.move, edge: edges.indexOf(nearest) };
};
/*
 * The ways out for several parts. Parts leaving through the same edge move as one block,
 * all as far as the farthest of them has to go: moving each only as far as it needs, the
 * ones behind would catch up with the ones ahead and run into them.
 */
const waysOut = (boxes: DOMRect[], area?: DOMRect, forced: (number | undefined)[] = []) => {
	const ways = boxes.map((box, i) => away(box, area, forced[i]));
	const far = (edge: number, axis: number) =>
		ways.filter((way) => way.edge === edge).reduce((most, way) => (Math.abs(way.move[axis]) > Math.abs(most) ? way.move[axis] : most), 0);
	return ways.map(({ edge }) => ({ edge, x: far(edge, 0), y: far(edge, 1) }));
};

// The parts on screen now, outermost only, so nothing is moved twice.
const onScreen = () => {
	const found = PARTS.flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)]).filter((part) => {
		const box = part.getBoundingClientRect();
		return box.width && box.bottom > 0 && box.top < innerHeight && part.checkVisibility();
	});
	// A page can ask for a part to go as its pieces instead (--apart: 1), each on its own.
	const pieces = (part: HTMLElement): HTMLElement[] =>
		getComputedStyle(part).getPropertyValue('--apart').trim() === '1'
			? [...part.children]
					.filter((child): child is HTMLElement => child instanceof HTMLElement && !!child.getBoundingClientRect().width && child.checkVisibility())
					.flatMap(pieces)
			: [part];
	return found.filter((part) => !found.some((other) => other !== part && other.contains(part))).flatMap(pieces);
};
// The way a page asks a part to leave (--leave: up, down, left or right), if it does.
const EDGES = ['left', 'right', 'up', 'down'];
const asked = (part: HTMLElement) => {
	const edge = EDGES.indexOf(getComputedStyle(part).getPropertyValue('--leave').trim());
	return edge < 0 ? undefined : edge;
};

/**
 * Where each part goes, and in what order. Parts leaving through the same edge go together, so
 * none passes through another (turn). Within a way asked for, the part nearest that edge goes
 * first and the rest follow, then left to right along a row (rank): all go the same distance at
 * the same pace, so a part only ever follows one already ahead of it.
 */
const plan = (parts: HTMLElement[]) => {
	const boxes = parts.map((part) => part.getBoundingClientRect());
	const forced = parts.map(asked);
	const ways = waysOut(boxes, undefined, forced);
	const edges = [...new Set(ways.map((way) => way.edge))];
	const lead = (i: number) => {
		const box = boxes[i];
		const ahead = [box.left, -box.right, box.top, -box.bottom][forced[i]!];
		return [Math.round(ahead), box.left];
	};
	return parts.map((part, i) => {
		let rank = 0;
		if (forced[i] !== undefined) {
			const [mine, x] = lead(i);
			rank = parts.filter((_, j) => {
				if (j === i || forced[j] !== forced[i]) return false;
				const [theirs, tx] = lead(j);
				return theirs < mine || (theirs === mine && (tx < x || (tx === x && j < i)));
			}).length;
		}
		return { part, x: ways[i].x, y: ways[i].y, turn: edges.indexOf(ways[i].edge), rank, sent: forced[i] !== undefined };
	});
};

const LEAVING = 'cubic-bezier(0.55, 0, 0.8, 0.4)';
const done = (animations: Animation[]) => Promise.all(animations.map((animation) => animation.finished)).catch(() => {});

/** The page's parts leave the screen. While they are off the side, the page must not grow sideways to hold them. */
const stepAside = () => {
	const moves = plan(onScreen());
	root.classList.add('stepped-aside');
	return done(
		moves.map(({ part, x, y, turn, rank }) =>
			part.animate(
				calm.matches ? { opacity: [1, 0] } : { translate: ['0px 0px', `${x}px ${y}px`], opacity: [1, 1, 0], offset: [0, 0.85, 1] },
				{
					duration: calm.matches ? 150 : OUT,
					delay: calm.matches ? 0 : turn * STAGGER + rank * BURST,
					easing: LEAVING,
					fill: 'forwards',
				},
			),
		),
	);
};

/** The new page's parts start where they would have gone to, and spring home. */
const springHome = () => {
	const moves = plan(onScreen());
	if (!moves.length) return;
	root.classList.add('stepped-aside');
	const last = Math.max(0, ...moves.map(({ turn }) => turn));
	let landed = ARRIVE + 150;
	// The last way out is the first one home; parts that go together come back together.
	moves.forEach(({ part, x, y, turn, rank, sent }) => {
		if (calm.matches) {
			part.animate({ opacity: [0, 1] }, { duration: 150, delay: ARRIVE, fill: 'backwards' });
			return;
		}
		// Past home and back, the bounce: a few pixels at most, however far it came, so parts
		// landing side by side never run into each other. Parts in a burst sit close together,
		// so their bounce is smaller still.
		const most = sent ? 3 : 6;
		const past = (v: number) => -Math.sign(v) * Math.min(most, Math.abs(v) * 0.03);
		// Within a burst, the last out is the first home too, so none comes back through another.
		const top = Math.max(0, ...moves.filter((other) => other.turn === turn).map((other) => other.rank));
		const delay = ARRIVE + (last - turn) * 45 + (top - rank) * BURST;
		part.animate(
			[
				{ translate: `${x}px ${y}px`, easing: 'cubic-bezier(0.2, 0.6, 0.35, 1)' },
				{ translate: `${past(x)}px ${past(y)}px`, offset: 0.72, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
				{ translate: '0px 0px' },
			],
			{ duration: HOME, delay, fill: 'backwards' },
		);
		part.animate({ opacity: [0, 1] }, { duration: 80, delay, fill: 'backwards' });
		landed = Math.max(landed, delay + HOME);
	});
	const here = location.pathname;
	setTimeout(() => location.pathname === here && root.classList.remove('stepped-aside'), landed);
};

// Where the last press was, for paint that is out to draw back into as the contact page is left.
let pressed: [number, number] | null = null;
document.addEventListener('pointerdown', (event) => (pressed = [event.clientX, event.clientY]), { capture: true, passive: true });

/** The contact details leave: each line slides off through the nearest edge of their space. */
const linesLeave = () => {
	const contact = document.querySelector<HTMLElement>('.contact');
	if (!contact) return Promise.resolve();
	const lines = [...contact.querySelectorAll<HTMLElement>('[data-line]')];
	// Lines still coming into focus stop where they are, and leave from there.
	lines.forEach((line) => line.getAnimations().forEach((animation) => animation.pause()));
	/*
	 * On their way out the links slide under the pointer, which is still where "back" was
	 * pressed, and each lit up in the paint's colour as it passed. They no longer answer to it.
	 * The one under the pointer now keeps its colour until it has slid away, as before.
	 */
	contact.querySelectorAll<HTMLElement>('a, button').forEach((link) => {
		if (!link.matches(':hover')) link.style.pointerEvents = 'none';
	});
	/*
	 * The mouse's circle goes with them. Paint that has flooded the screen draws back into the
	 * point that was pressed (the link, in the bar) as they go, rather than fading over them;
	 * just the circle, out of sight under the bar there, simply fades.
	 */
	contact.dispatchEvent(new Event('depart'));
	const [px, py] = pressed ?? [innerWidth / 2, innerHeight / 2];
	const reach = Math.hypot(Math.max(px, innerWidth - px), Math.max(py, innerHeight - py));
	document.querySelectorAll<HTMLElement>('.contact-lens').forEach((lens) =>
		calm.matches || lens.hasAttribute('data-small')
			? lens.animate({ opacity: [getComputedStyle(lens).opacity, '0'] }, { duration: 150, fill: 'forwards' })
			: lens.animate(
					{ clipPath: [`circle(${reach}px at ${px}px ${py}px)`, `circle(0px at ${px}px ${py}px)`] },
					{ duration: OUT + STAGGER, easing: LEAVING, fill: 'forwards' },
				),
	);
	const top = Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0);
	const area = new DOMRect(0, top, innerWidth, innerHeight - top);
	const shown = lines.filter((line) => line.checkVisibility({ opacityProperty: true }));
	const ways = waysOut(shown.map((line) => line.getBoundingClientRect()), area);
	const edges = [...new Set(ways.map((way) => way.edge))];
	root.classList.add('stepped-aside');
	return done(
		shown.map((line, i) => {
			const look = getComputedStyle(line);
			const at = look.translate === 'none' ? '0px 0px' : look.translate;
			return line.animate(
				calm.matches
					? { opacity: [look.opacity, '0'] }
					: { translate: [at, `${ways[i].x}px ${ways[i].y}px`], opacity: [look.opacity, look.opacity, '0'], offset: [0, 0.85, 1] },
				{
					duration: calm.matches ? 150 : OUT,
					delay: calm.matches ? 0 : edges.indexOf(ways[i].edge) * STAGGER,
					easing: LEAVING,
					fill: 'forwards',
				},
			);
		}),
	);
};

/*
 * A swipe back on a phone: the browser has already shown the change of page itself, so the
 * pages simply swap, with nothing leaving first.
 */
let swiped = false;
addEventListener('popstate', (event) => (swiped = !!(event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition), true);

let arriving: 'contact' | 'page' | null = null;
// What is on its way out, so a second press on the same link does not start it again.
let going: { key: string; gone: Promise<unknown> } | null = null;
// The page the contact page is being opened from by a link, until it has opened.
let opening: string | null = null;

document.addEventListener('astro:before-preparation', (event) => {
	const shown = event.navigationType === 'traverse' && swiped;
	swiped = false;
	opening = isContact(event.to) && !isContact(event.from) && event.navigationType === 'push' ? pathOf(event.from) || '/' : null;
	arriving = null;
	if (!bursting(event.from, event.to) || shown) return;
	arriving = isContact(event.to) ? 'contact' : 'page';
	const key = `${event.from.pathname}>${event.to.pathname}`;
	// A change cut short has already taken the page out of sight (cut.ts): nothing is left to leave.
	const hidden = root.classList.contains('cut');
	if (going?.key !== key) going = { key, gone: hidden ? Promise.resolve() : arriving === 'contact' ? stepAside() : linesLeave() };
	const { gone } = going;
	const load = event.loader;
	event.loader = () => Promise.all([load(), gone]).then(() => {});
});
document.addEventListener('astro:after-swap', () => {
	going = null;
	if (arriving === 'page') {
		// The about page's own entrance is for arriving another way: here its parts spring in whole.
		document.querySelector('.about')?.setAttribute('data-arrived', '');
		// Out of sight until the page has laid itself out (below).
		root.classList.add('springing');
		landing = true;
	}
	arriving = null;
});
/*
 * The parts spring home once the page's own scripts have set it up (the work page picks its
 * list or grid then), so each comes back by the way it would leave: after every other listener
 * for this event, whichever was added first.
 */
let landing = false;
document.addEventListener('astro:page-load', () => {
	if (!landing) return;
	landing = false;
	queueMicrotask(() => {
		root.classList.remove('springing');
		springHome();
	});
});

/*
 * "back" on the contact page goes back in the browser's history when the page before it there
 * is the one it was opened from, so that page is as it was left. Which page that was is kept
 * by the history entry's number, so it is still known after a reload.
 */
const KEY = 'contact-from:';
const entry = () => (history.state as { index?: number } | null)?.index ?? 0;
try {
	// Opened afresh (a typed address, a link from elsewhere): nothing of this site is behind it.
	const arrival = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
	if (arrival?.type === 'navigate') sessionStorage.removeItem(KEY + entry());
} catch {}
document.addEventListener('astro:page-load', () => {
	if (opening === null) return;
	try {
		sessionStorage.setItem(KEY + entry(), opening);
	} catch {}
	opening = null;
});
/** The page the contact page was opened from, if it is the one behind it in history. */
export const cameFrom = () => {
	try {
		return sessionStorage.getItem(KEY + entry());
	} catch {
		return null;
	}
};
