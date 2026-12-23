/*
 * Something to find: hold the mouse down and the circle under it swells, slowly and then
 * faster, until it gives way and floods the whole screen pink, a smooth circle all the way out.
 * Then it drains back into the pointer like water down a sink: barely moving at first, then
 * rushing in. With the mouse gone off the screen it pours into her name instead.
 *
 * It is all drawn on two canvases (one inverts what is under it, one tints it pink) by one
 * loop, so its size, its edge and where it is always move together. The contact details use
 * it for their circle all the time; the work page only while the paint is out, its own
 * circle standing in the rest of the time.
 */
import { Layer, nameShape, type Frame, type NameShape, type Wave, type Drop } from './splash';

const SWELL = 1400; // ms of holding before the flood
const POUR = 650; // ms of pouring out to the edges, at the least
const POUR_MOST = 900; // ms of the same across a large screen, where there is farther to go
const FLOODED = 1500; // ms the screen stays pink
const DRAIN = 2400;
const INTO = 3600; // pouring into her name instead: long enough for the letters to fill slowly
const REST = 24; // the circle's own radius

// An easing curve, as CSS's cubic-bezier() has it.
const bezier = (x1: number, y1: number, x2: number, y2: number) => {
	const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
	return (x: number) => {
		let [lo, hi] = [0, 1];
		for (let i = 0; i < 24; i++) {
			const mid = (lo + hi) / 2;
			if (at(x1, x2, mid) < x) lo = mid;
			else hi = mid;
		}
		return at(y1, y2, (lo + hi) / 2);
	};
};
const sinking = bezier(0.55, 0, 0.85, 0.5); // slowly, then all in a rush
const pouring = bezier(0.45, 0, 0.3, 1); // into the name: easing in to it, not rushing at it
const spreading = bezier(0.4, 0.15, 0.3, 1); // out over the screen: on from the swell's own pace, faster, then settling
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const between = (a: number, b: number, t: number) => {
	const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
	return u * u * (3 - 2 * u);
};
const rgb = (hex: string): [number, number, number] => {
	const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
	return m ? ([1, 2, 3].map((i) => parseInt(m[i], 16) / 255) as [number, number, number]) : [0.957, 0.514, 0.878];
};

/** Everything about a paint that is out, so another circle can carry on with it. */
type Paint = {
	phase: 'swelling' | 'flooded' | 'draining' | 'into';
	x: number;
	y: number;
	tx: number;
	ty: number;
	radius: number;
	from: number;
	goal: number;
	since: number;
	drainAt: number;
	gone: boolean;
};
/** The page's own paint, while it is out: the contact details take it over if they open on it. */
let out: { give: () => Paint | null } | null = null;

export type FloodOptions = {
	/** The two canvases, in the top layer (popover="manual"): the one that inverts, then the one that tints. */
	canvases: HTMLCanvasElement[];
	/** The letters it pours into. */
	name: HTMLElement;
	/** Where holding the mouse down starts it. */
	hold: EventTarget;
	/** Whether it may run now. */
	active: () => boolean;
	/** Draws the resting circle under the mouse too (the contact details). Otherwise only while the paint is out. */
	trail: boolean;
	/** The resting circle's radius. */
	rest?: () => number;
	/** The paint is out (true) or back to a plain circle (false); only without trail. */
	busy?: (on: boolean) => void;
	signal: AbortSignal;
};

export function flood(options: FloodOptions) {
	const { canvases, name, hold, active, trail, signal } = options;
	const rest = options.rest ?? (() => REST);
	const fine = matchMedia('(hover: hover) and (pointer: fine)');
	const still = matchMedia('(prefers-reduced-motion: reduce)');
	if (canvases.length !== 2 || !Layer.supported()) return null;

	// The colour picked in the bar, her pink unless another was chosen.
	const paint = () => rgb(getComputedStyle(document.documentElement).getPropertyValue('--paint'));
	document.addEventListener('paintchange', () => layers?.[1]?.colour(paint()), { signal });

	// The two layers, made the first time they are needed.
	let layers: Layer[] | null = null;
	const ready = () => {
		if (layers) return layers;
		try {
			layers = [new Layer(canvases[0], [1, 1, 1]), new Layer(canvases[1], paint())];
		} catch {
			layers = [];
		}
		return layers;
	};
	const dpr = () => Math.min(devicePixelRatio || 1, 2);

	// Where it is, where it is going, and whether it shows.
	let [x, y, tx, ty] = [innerWidth / 2, innerHeight / 2, innerWidth / 2, innerHeight / 2];
	let on = false;
	let shown = 0;
	let gone = false;

	let phase: 'still' | 'swelling' | 'flooded' | 'draining' | 'into' = 'still';
	let radius = REST * 0.4;
	let from = 0; // radius the current phase started at
	let goal = 0;
	let since = 0; // when the current phase started
	let drainAt = 0;
	let heldFrom = 0;
	let swallow = false;
	let holding = false; // the mouse is still down from the hold that started it
	let home = REST; // the radius it drains back to

	// Her name's shape, worked out once each time the paint goes out (it may have moved since).
	let shape: NameShape | null = null;
	const learnName = () => {
		if (shape) return shape;
		shape = nameShape(name, dpr());
		ready().forEach((layer) => layer.setName(shape));
		return shape;
	};
	const nameCentre = () => {
		const { x: bx, y: by, w, h } = learnName().box;
		return [bx + w / 2, by + h / 2];
	};
	// While the paint is out, the canvas draws her name (outlined, filling), not the page.
	let lettered = false;
	// Leaving for another page (part): her name goes with the other lines, so the canvas no longer draws it.
	let parted = false;
	const letter = (on: boolean) => {
		if (on === lettered) return;
		lettered = on;
		/*
		 * At once, whatever fade the page gives the name's colour: the canvas's letters and the
		 * page's trade places in one frame. Fading, the name would be gone for a moment as the
		 * paint hands it back, and flicker.
		 */
		name.style.transition = 'none';
		name.style.color = on ? 'transparent' : '';
		void name.offsetWidth;
		name.style.transition = '';
	};

	const showCanvases = () => {
		ready().forEach((layer) => layer.size(innerWidth, innerHeight, dpr()));
		canvases.forEach((canvas) => !canvas.matches(':popover-open') && canvas.showPopover());
	};
	const hideCanvases = () => canvases.forEach((canvas) => canvas.matches(':popover-open') && canvas.hidePopover());

	/*
	 * Drawing back, the paint's edge turns to a splat: a lumpy body with arms flung out, some
	 * with a loose drop past their end. A new one each flood. It fills the screen as a plain
	 * round, so nothing of the splat shows until it retreats.
	 */
	const newSplash = () => {
		const ks = [2, 3, 4, 5, 6, 7, 9];
		const raw = ks.map(() => 0.3 + Math.random());
		const total = raw.reduce((a, b) => a + b, 0);
		const waves: Wave[] = ks.map((k, i) => ({
			k,
			phase: Math.random() * Math.PI * 2,
			amp: raw[i] / total,
			drift: (Math.random() - 0.5) * 0.0016,
		}));
		// Arms spread round the splat, a little off even, some long, some stubby; about half throw a drop.
		const count = 9 + Math.floor(Math.random() * 2);
		const turn = Math.random() * Math.PI * 2;
		const drops: Drop[] = Array.from({ length: count }, (_, i) => ({
			at: turn + ((i + (Math.random() - 0.5) * 0.6) / count) * Math.PI * 2,
			width: 0.08 + Math.random() * 0.08,
			reach: 0.15 + Math.random() ** 1.3 * 0.65,
			drip: Math.random() < 0.5 ? 0.6 + Math.random() * 0.6 : 0,
		}));
		ready().forEach((layer) => layer.splash(waves, drops));
	};
	// How much of a splat the edge is (0 a circle, 1 the full splat): last frame's, and the phase's start.
	let edge = 0;
	let edgeFrom = 0;
	// Only paint that filled the screen retreats as a splat: let go mid-swell, the circle shrinks back as a circle.
	let splatting = false;
	/** The splat comes on gently over the first part of a retreat, and is gone again by the time the paint is small. */
	const splat = (t: number, over: number, small: number) =>
		splatting ? Math.min(Math.max(edgeFrom, between(0, over, t)), clamp01((radius - small) / (small * 4))) : 0;
	const start = (next: typeof phase, now: number) => {
		splatting = next === 'draining' || next === 'into' ? phase === 'flooded' || (splatting && phase === 'draining') : false;
		edgeFrom = edge;
		phase = next;
		since = now;
		from = radius;
	};
	const calm = () => {
		phase = 'still';
		holding = false;
		if (out === self) out = null;
		radius = trail ? REST * (0.4 + 0.6 * shown) : home;
		letter(false);
		if (gone) on = false;
		if (!trail) {
			// Back to a plain circle: the page's own takes over where this one is.
			shape = null;
			hideCanvases();
			options.busy?.(false);
		}
	};

	// Everything, every frame.
	// Just past the corner of the screen farthest from the circle.
	const reach = () =>
		Math.max(Math.hypot(x, y), Math.hypot(innerWidth - x, y), Math.hypot(x, innerHeight - y), Math.hypot(innerWidth - x, innerHeight - y)) + 4;
	let frame = 0;
	let wasSmall: boolean | null = null;
	const tick = (now: number) => {
		frame = 0;
		/*
		 * Once the paint has filled the screen it stays put, whatever the mouse does, so its edge
		 * never comes into view at the far side. As it drains it comes back to the mouse, a little
		 * at first and then fully, so it never jumps.
		 */
		const loose =
			phase === 'flooded' ? 0 : phase === 'draining' ? Math.min(1, (now - since) / DRAIN / 0.5) ** 2 : 1;
		const k = (still.matches ? 1 : phase === 'into' ? 0.07 : 0.28) * loose;
		x += (tx - x) * k;
		y += (ty - y) * k;
		shown += ((on ? 1 : 0) - shown) * (still.matches ? 1 : 0.22);
		if (Math.abs((on ? 1 : 0) - shown) < 0.003) shown = on ? 1 : 0;

		const f: Frame = { alpha: shown, x, y, radius, splash: 0, time: now, mix: 0, grow: 0, wobble: 0, letters: false, fill: 0, full: false };
		if (phase === 'still') {
			radius = REST * (0.4 + 0.6 * shown);
			f.alpha = Math.min(1, shown * 1.2);
		} else if (phase === 'swelling') {
			const t = Math.min(1, (now - since) / SWELL);
			radius = from + (goal - from) * t ** 3;
			if (t >= 1) {
				goal = reach();
				newSplash();
				start('flooded', now);
				drainAt = 0;
			}
		} else if (phase === 'flooded') {
			/*
			 * The circle gives way and pours out to fill the screen, carrying on from the swell.
			 * Never in a couple of frames, which reads as a flicker; longer the farther it has to go.
			 */
			const u = Math.min(1, (now - since) / Math.min(POUR_MOST, Math.max(POUR, (goal - from) * 0.9)));
			radius = from + (goal - from) * spreading(u);
			if (u >= 1 && !drainAt) drainAt = now + FLOODED;
			if (drainAt && now >= drainAt) {
				if (gone) {
					start('into', now);
					[tx, ty] = nameCentre();
				} else start('draining', now);
			}
		} else if (phase === 'draining') {
			const t = Math.min(1, (now - since) / DRAIN);
			if (!trail) home = rest();
			radius = from + (home - from) * sinking(t);
			f.splash = splat(t, 0.3, home);
			if (t >= 1) calm();
		} else if (phase === 'into') {
			/*
			 * Into her name: the circle draws in over the word and turns into its shape, a
			 * pool around the letters, which stay dark and outlined while pink fills them
			 * from the bottom up. Then the pool shrinks back into them, until all that is
			 * left of it is the letters, pink, just as they were.
			 */
			const t = Math.min(1, (now - since) / INTO);
			radius = from * (1 - pouring(t));
			f.splash = splat(t, 0.2, REST);
			f.mix = between(0.2, 0.62, t);
			f.grow = radius * 0.6 - 1.2 * between(0.86, 1, t);
			f.wobble = 6 * Math.min(1, radius / 90);
			// The letters fill at an even, unhurried pace, not in a rush through the middle.
			f.fill = between(0.1, 0.88, t);
			if (t >= 1) {
				// The page's own letters take over, on the very pixels the paint left.
				on = false;
				shown = 0;
				f.alpha = 0;
				calm();
				name.animate({ scale: [1, 1.03, 1] }, { duration: 520, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' });
			}
		}
		edge = f.splash;
		// Just a circle (resting, or swelling under the hold): the page may keep it in bounds (data-small).
		const small = phase === 'still' || phase === 'swelling';
		if (small !== wasSmall) {
			wasSmall = small;
			canvases.forEach((canvas) => canvas.toggleAttribute('data-small', small));
		}
		f.radius = radius;
		f.x = x;
		f.y = y;
		f.letters = phase !== 'still' && !!shape && !parted;
		f.full = f.letters || (phase !== 'still' && phase !== 'swelling');
		letter(f.letters);
		// Without trail, the canvases are gone once it is a plain circle again.
		if (trail || phase !== 'still') (layers ?? []).forEach((layer) => layer.draw(f));

		const moving = Math.abs(tx - x) + Math.abs(ty - y) > 0.3;
		const fading = shown !== (on ? 1 : 0);
		if (active() && (phase !== 'still' || (trail && (moving || fading)))) frame = requestAnimationFrame(tick);
	};
	const wake = () => {
		if (!frame && active() && layers?.length && (trail || phase !== 'still')) frame = requestAnimationFrame(tick);
	};

	addEventListener(
		'pointermove',
		(event) => {
			if (event.pointerType !== 'mouse') return;
			gone = false;
			// Pouring into her name, it stays with her name.
			if (phase === 'into') return;
			[tx, ty] = [event.clientX, event.clientY];
			if (!active()) return;
			if (trail) {
				if (!on && shown < 0.02) [x, y] = [tx, ty];
				on = true;
			}
			wake();
		},
		{ passive: true, signal },
	);
	document.documentElement.addEventListener(
		'pointerleave',
		() => {
			gone = true;
			// A flood waits to pour into her name; a drain already going turns to it.
			if (phase === 'draining') {
				start('into', performance.now());
				[tx, ty] = nameCentre();
			} else if (phase === 'still' || phase === 'swelling') {
				if (phase === 'swelling') calm();
				on = false;
			}
			wake();
		},
		{ signal },
	);

	// The hold.
	hold.addEventListener(
		'pointerdown',
		(e) => {
			const event = e as PointerEvent;
			if (event.pointerType !== 'mouse' || event.button !== 0 || still.matches || phase !== 'still' || !active()) return;
			if ((event.target as Element).closest('a, button, input, select, textarea, dialog, [popover]')) return;
			if (!fine.matches || !ready().length) return;
			event.preventDefault();
			learnName();
			heldFrom = performance.now();
			[x, y, tx, ty] = [event.clientX, event.clientY, event.clientX, event.clientY];
			on = true;
			if (!trail) {
				// Taking over from the page's own circle, at its size.
				home = rest();
				radius = home;
				shown = 1;
				showCanvases();
				options.busy?.(true);
			}
			goal = Math.min(innerWidth, innerHeight) * 0.375;
			start('swelling', heldFrom);
			holding = true;
			if (!trail) out = self;
			wake();
		},
		{ signal },
	);
	const letGo = () => {
		// Only the hold's own letting go: a click later on, while the paint is still out, is a click.
		if (!holding || phase === 'still') return;
		holding = false;
		// A real hold is not a click: it must not also do what a click there does.
		swallow = phase !== 'swelling' || performance.now() - heldFrom > 200;
		setTimeout(() => (swallow = false), 60);
		if (phase === 'swelling') {
			// Let go early: back to its own size.
			start('draining', performance.now());
		}
	};
	// The window changed size while the canvases are up: they cover the new one, not the old.
	addEventListener(
		'resize',
		() => {
			if (!canvases[0].matches(':popover-open')) return;
			(layers ?? []).forEach((layer) => layer.size(innerWidth, innerHeight, dpr()));
			// Paint that fills the screen fills the new one too.
			if (phase === 'flooded') goal = reach();
			wake();
		},
		{ signal },
	);
	addEventListener('pointerup', letGo, { signal });
	addEventListener('pointercancel', letGo, { signal });
	addEventListener(
		'click',
		(event) => {
			if (!swallow) return;
			swallow = false;
			event.preventDefault();
			event.stopPropagation();
		},
		{ capture: true, signal },
	);

	// Set the canvases up while nothing is happening, not as the circle is first needed, where
	// the work would cost a frame.
	const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 400));
	if (fine.matches) idle(() => !signal.aborted && ready());

	const snapshot = (): Paint | null =>
		phase === 'still' ? null : { phase, x, y, tx, ty, radius, from, goal, since, drainAt, gone };
	const hide = () => {
		// Paint still out as the contact details close: the page under them carries on with it.
		const left = trail && !signal.aborted && !parted ? snapshot() : null;
		calm();
		on = false;
		shown = 0;
		shape = null;
		cancelAnimationFrame(frame);
		frame = 0;
		hideCanvases();
		if (left) document.dispatchEvent(new CustomEvent<Paint>('paintleft', { detail: left }));
	};
	signal.addEventListener('abort', () => {
		hide();
		layers?.forEach((layer) => layer.dispose());
	});

	// Handing the paint over: what it is now, and this circle back to rest at once.
	const self = {
		give(): Paint | null {
			const paint = snapshot();
			if (paint) hide();
			return paint;
		},
	};
	signal.addEventListener('abort', () => out === self && (out = null));
	// Carrying on with paint handed over: the same circle, at the same size, at the same moment.
	const take = (paint: Paint) => {
		({ phase, x, y, tx, ty, radius, from, goal, since, drainAt, gone } = paint);
		// Handed over, it carries on as a plain round.
		[splatting, edge, edgeFrom] = [false, 0, 0];
		learnName();
		on = true;
		shown = 1;
		// Pouring into a name, it is this one now.
		if (phase === 'into') [tx, ty] = nameCentre();
		// A hold still going ends with this circle's letting go.
		holding = phase === 'swelling';
		if (!trail) {
			home = rest();
			showCanvases();
			options.busy?.(true);
			out = self;
		}
	};
	if (!trail)
		document.addEventListener(
			'paintleft',
			(event) => {
				if (phase !== 'still' || !active() || !ready().length) return;
				take((event as CustomEvent<Paint>).detail);
				wake();
			},
			{ signal },
		);

	return {
		/** Shown (the contact details opened): the resting circle follows the mouse, or carries on with the page's paint. */
		show() {
			if (!fine.matches || !ready().length) return;
			showCanvases();
			const paint = out?.give();
			if (paint) take(paint);
			wake();
		},
		/** Gone with whatever it was over. */
		hide,
		/**
		 * Leaving for another page with the paint out: her name is the page's own text again, to
		 * leave with the rest, and the paint is not handed on to the page underneath.
		 */
		part() {
			parted = true;
			// At once: the page's own letters take over on the very pixels the canvas's were on.
			name.style.transition = 'none';
			letter(false);
			wake();
		},
	};
}
