/*
 * A word is written out by a pen: the ink appears along each letter's own strokes, down a stem
 * and round a bowl, one letter after the next, rather than being uncovered from the side.
 * There is no outline first, and no copy of the word. It is the real letters that are shown,
 * through a mask made of round dabs of ink laid one after another along the strokes, so nothing
 * changes when the last one is down.
 *
 * Where the strokes are is read off the letters themselves: each is drawn out of sight, the
 * places with ink in them are found, and the pen visits them from the top, always going on to
 * the nearest place it has not been. That follows a stroke to its end before starting the next.
 *
 * `letters` is the element whose text is written. For the first `wait` milliseconds it is left
 * as it is (its caller fades it out where it was); then it is written. `length` is how long the
 * writing takes after that. `held` is how far the pen had got when it was itself only part
 * written: it stays like that during the wait, or with no wait is written on from there.
 * For the last `blank` milliseconds of the wait it is already covered, with the pen not yet
 * moving: its caller keeps it unseen then, so the cover is on well before anything shows.
 * Returns nothing where the letters cannot be measured.
 */
const SPREAD = 3; // How many dabs are still growing behind the pen's tip.

try {
	CSS.registerProperty({ name: '--pen', syntax: '<number>', inherits: false, initialValue: '0' });
} catch {
	// Registered already, or not here at all: then the word simply appears.
}

export type Drawing = { length: number; animation: Animation };

/** Whose mask is on each word, so one writing that ends late does not take off the next one's. */
const writing = new WeakMap<HTMLElement, Animation>();

/** How far the pen has got in a word that is being written, or nothing if it is not. */
export const penOf = (letters: HTMLElement) =>
	writing.has(letters) ? parseFloat(getComputedStyle(letters).getPropertyValue('--pen')) : undefined;

export function drawOut(letters: HTMLElement, wait = 0, held?: number, blank = 0): Drawing | null {
	const node = [...letters.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim());
	const style = getComputedStyle(letters);
	const size = parseFloat(style.fontSize);
	const frame = letters.getBoundingClientRect();
	const paper = document.createElement('canvas');
	const [wide, tall] = [Math.ceil(frame.width), Math.ceil(frame.height)];
	if (!node || !size || !wide || !tall) return null;
	paper.width = wide;
	paper.height = tall;
	const ink = paper.getContext('2d', { willReadFrequently: true });
	if (!ink) return null;
	ink.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
	// A letter's box runs from the font's ascent to its descent, so its baseline is the ascent below the top.
	const ascent = ink.measureText('x').fontBoundingBoxAscent;

	const step = Math.max(4, size * 0.09); // About a stem's width.
	const reach = step * 1.4; // A dab covers all the ink of its own place, wherever in it the ink lies.
	const text = node.textContent ?? '';
	const range = document.createRange();
	const dabs: { x: number; y: number }[] = [];
	let count = 0;
	for (let i = 0; i < text.length; i++) {
		if (!text[i].trim()) continue;
		range.setStart(node, i);
		range.setEnd(node, i + 1);
		const box = range.getBoundingClientRect();
		if (!box.width) continue;
		ink.clearRect(0, 0, wide, tall);
		ink.fillText(text[i], box.left - frame.left, box.top - frame.top + ascent);
		const { data } = ink.getImageData(0, 0, wide, tall);
		// The middle of the ink in each place that has any.
		const places = new Map<number, { x: number; y: number; n: number }>();
		const across = Math.ceil(wide / step);
		for (let y = 0; y < tall; y++) {
			for (let x = 0; x < wide; x++) {
				if (data[(y * wide + x) * 4 + 3] < 90) continue;
				const key = Math.floor(y / step) * across + Math.floor(x / step);
				const place = places.get(key) ?? { x: 0, y: 0, n: 0 };
				place.x += x;
				place.y += y;
				place.n++;
				places.set(key, place);
			}
		}
		const left = [...places.values()].filter((place) => place.n > 1).map(({ x, y, n }) => ({ x: x / n, y: y / n }));
		if (!left.length) continue;
		count++;
		// The pen comes down at the top, towards the left, and goes on from there.
		let at = left.reduce((a, b) => (b.y + b.x * 0.6 < a.y + a.x * 0.6 ? b : a));
		while (left.length) {
			const from = at;
			at = left.reduce((a, b) => (Math.hypot(b.x - from.x, b.y - from.y) < Math.hypot(a.x - from.x, a.y - from.y) ? b : a));
			left.splice(left.indexOf(at), 1);
			dabs.push(at);
		}
	}
	if (!dabs.length) return null;

	// Each dab grows from nothing as the pen (--pen, counted in dabs) passes it.
	const mask = dabs
		.map(({ x, y }, i) => {
			const grown = `clamp(0, (var(--pen) - ${i}) / ${SPREAD}, 1) * ${reach.toFixed(1)}px`;
			return `radial-gradient(circle at ${x.toFixed(1)}px ${y.toFixed(1)}px, #000 calc(${grown} - 1px), transparent calc(${grown}))`;
		})
		.join(', ');
	// Last, one dab over the whole word, for any speck of ink the others missed: nothing is left to appear when the mask comes off.
	const closing = dabs.length + SPREAD - 1;
	const all = `clamp(0, (var(--pen) - ${closing}) / ${SPREAD}, 1) * ${Math.ceil(Math.hypot(wide, tall))}px`;
	const cover = `${mask}, radial-gradient(circle at ${dabs.at(-1)!.x.toFixed(1)}px ${dabs.at(-1)!.y.toFixed(1)}px, #000 calc(${all} - 1px), transparent calc(${all}))`;
	const end = closing + SPREAD;
	// A long word is written faster, letter for letter, so it never takes much longer than a short one.
	const length = Math.min(count * 135 + 90, 850);
	const whole = wait + length;
	const pace = 'cubic-bezier(0.3, 0, 0.7, 1)';
	const animation = letters.animate(
		wait
			? [
					// As it was while it fades out where it was, then blank, and written.
					{ '--pen': held ?? end, offset: 0, easing: 'step-end' },
					{ '--pen': 0, offset: (wait - blank) / whole, easing: 'linear' },
					{ '--pen': 0, offset: wait / whole, easing: pace },
					{ '--pen': end, offset: 1 },
				]
			: [{ '--pen': held ?? 0, easing: pace }, { '--pen': end }],
		{ duration: whole, fill: 'forwards' },
	);
	// The mask is the word's own for as long as this runs; the pen is all that moves.
	letters.style.maskImage = cover;
	// A whole word waits with no mask at all: the dabs would nibble at its edges.
	const bare =
		wait > blank && held === undefined ? letters.animate({ maskImage: ['none', 'none'] }, { duration: wait - blank }) : undefined;
	writing.set(letters, animation);
	const off = () => {
		bare?.cancel();
		if (writing.get(letters) !== animation) return;
		writing.delete(letters);
		letters.style.maskImage = '';
		animation.cancel();
	};
	animation.finished.then(off, off);
	return { length, animation };
}
