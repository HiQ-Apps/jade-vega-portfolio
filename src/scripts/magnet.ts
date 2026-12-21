/*
 * Anything marked data-magnet (or wrapped in the Magnet component) leans toward the mouse as it
 * comes near, more strongly the closer it gets, and springs back to its place when pressed.
 * Nothing does it unless marked. Mouse only, and not with reduced motion.
 */
const MARKED = '[data-magnet]';
const TARGETS = MARKED;
const REACH = 70; // How near the mouse must be, in pixels from the button's edge.
const PULL = 0.32; // How far it leans, as a share of the mouse's distance from its middle.
const LIMIT = 12; // And never further than this.
const EASE = 0.2;

type Lean = { x: number; y: number; ok: boolean; rest: number; reach: number; limit: number; marked: boolean };
const leans = new WeakMap<HTMLElement, Lean>();
const moved = new Set<HTMLElement>();
const still = matchMedia('(prefers-reduced-motion: reduce)');
let [mx, my] = [-1e4, -1e4];
let frame = 0;

const leanOf = (el: HTMLElement) => {
	let lean = leans.get(el);
	if (!lean) {
		const marked = el.matches(MARKED);
		// Anything already moved by its own styles is left alone. So are pictures and anything wide,
		// unless marked on purpose, and a button inside something marked: its wrapper moves for it.
		const ok =
			getComputedStyle(el).translate === 'none' &&
			(marked || (!el.querySelector('img, video') && !el.closest(MARKED)));
		leans.set(el, (lean = {
			x: 0,
			y: 0,
			ok,
			rest: 0,
			reach: Number(el.dataset.magnetReach) || REACH,
			limit: Number(el.dataset.magnetLimit) || LIMIT,
			marked,
		}));
	}
	return lean;
};

const place = (el: HTMLElement, lean: Lean) => {
	if (Math.abs(lean.x) < 0.05 && Math.abs(lean.y) < 0.05) {
		lean.x = lean.y = 0;
		el.style.removeProperty('translate');
		moved.delete(el);
	} else {
		el.style.translate = `${lean.x.toFixed(2)}px ${lean.y.toFixed(2)}px`;
		moved.add(el);
	}
};

const step = () => {
	frame = 0;
	// Everything holds still while the page is changing, so nothing is caught out of place.
	const busy = /\b(page-shift|hero-shift|view-shift)\b/.test(document.documentElement.className);
	const now = performance.now();
	const seen = new Set<HTMLElement>(moved);
	if (!busy && !still.matches) document.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => seen.add(el));
	let going = false;
	seen.forEach((el) => {
		const lean = leanOf(el);
		if (!lean.ok) return;
		let [tx, ty] = [0, 0];
		if (!busy && !still.matches && el.isConnected && now > lean.rest) {
			const box = el.getBoundingClientRect();
			if (box.width && (lean.marked || box.width < 360)) {
				// Where it really sits, without its lean.
				const [left, top] = [box.left - lean.x, box.top - lean.y];
				const dx = Math.max(left - mx, 0, mx - (left + box.width));
				const dy = Math.max(top - my, 0, my - (top + box.height));
				const gap = Math.hypot(dx, dy);
				if (gap < lean.reach) {
					const near = (1 - gap / lean.reach) ** 1.5;
					tx = (mx - (left + box.width / 2)) * PULL * near;
					ty = (my - (top + box.height / 2)) * PULL * near;
					const far = Math.hypot(tx, ty);
					if (far > lean.limit) [tx, ty] = [(tx / far) * lean.limit, (ty / far) * lean.limit];
				}
			}
		}
		lean.x += (tx - lean.x) * EASE;
		lean.y += (ty - lean.y) * EASE;
		place(el, lean);
		if (moved.has(el)) going = true;
	});
	if (going) frame = requestAnimationFrame(step);
};
const wake = () => {
	if (!frame) frame = requestAnimationFrame(step);
};

window.addEventListener(
	'pointermove',
	(event) => {
		if (event.pointerType !== 'mouse') return;
		[mx, my] = [event.clientX, event.clientY];
		wake();
	},
	{ passive: true },
);
document.documentElement.addEventListener('pointerleave', () => {
	[mx, my] = [-1e4, -1e4];
	wake();
});

// Pressed: it snaps back to its place with a small spring, and stays put for a moment.
window.addEventListener(
	'pointerdown',
	(event) => {
		// The thing pressed, and anything around it that is leaning too (a wrapper round a button).
		let el = (event.target as Element).closest?.<HTMLElement>(TARGETS);
		for (; el; el = el.parentElement?.closest<HTMLElement>(TARGETS)) {
			const lean = leans.get(el);
			if (!lean || !moved.has(el)) continue;
			const from = `${lean.x.toFixed(2)}px ${lean.y.toFixed(2)}px`;
			lean.x = lean.y = 0;
			lean.rest = performance.now() + 600;
			place(el, lean);
			if (!still.matches)
				el.animate({ translate: [from, '0px 0px'] }, { duration: 260, easing: 'cubic-bezier(0.3, 1.8, 0.5, 1)' });
		}
	},
	{ capture: true, passive: true },
);
