/*
 * The line under the chosen item of a row (the page you are on in the bar, the medium on the
 * work page, the part of the about page): one line per row that slides from the old choice to
 * the new one, rather than one line fading out and another fading in, in the paint's colour.
 *
 * Between pages the bar is a new one, so its line carries a view-transition name: the page
 * change slides it from where it was to where it now is.
 */
const ROWS: [row: string, chosen: string][] = [
	['.site-header .directory ul', 'a[aria-current="page"]'],
	['#media-list', 'button[aria-current]'],
	['#about-tabs', 'button[aria-selected="true"]'],
];

/** Where an item's underline goes, in the row's own coordinates: under its words, at the offset the underline had. */
function place(row: HTMLElement, item: HTMLElement) {
	const words = item.querySelector<HTMLElement>('[data-shift]') ?? item;
	const range = document.createRange();
	range.selectNodeContents(words);
	const text = range.getBoundingClientRect();
	// The baseline: where a zero-height box sitting on it ends up.
	const probe = document.createElement('span');
	probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
	words.append(probe);
	const baseline = probe.getBoundingClientRect().top;
	probe.remove();
	const box = row.getBoundingClientRect();
	const size = parseFloat(getComputedStyle(words).fontSize);
	return { x: text.left - box.left, y: baseline - box.top + size * 0.25, w: text.width };
}

function follow(row: HTMLElement, chosen: string, signal: AbortSignal) {
	const line = document.createElement('span');
	line.className = 'chosen-line';
	line.setAttribute('aria-hidden', 'true');
	row.append(line);
	signal.addEventListener('abort', () => line.remove());

	let shown = false;
	const update = (slide: boolean) => {
		const item = row.querySelector<HTMLElement>(chosen);
		if (!item || !item.getClientRects().length) {
			line.style.opacity = '0';
			shown = false;
			return;
		}
		const { x, y, w } = place(row, item);
		// Still being carried across from the last page (carryLine) when another is chosen: it goes
		// on from where it has got to. A mere re-measuring leaves it to finish: it ends in place.
		const carried = slide ? line.getAnimations().filter((animation) => !(animation instanceof CSSTransition)) : [];
		if (carried.length) {
			const { translate, width } = getComputedStyle(line);
			carried.forEach((animation) => animation.cancel());
			line.style.transition = 'none';
			line.style.translate = translate;
			line.style.width = width;
			line.offsetWidth;
		}
		// The first placing, and any change of size, lands at once; only a new choice slides.
		line.style.transition = slide && shown ? '' : 'none';
		line.style.translate = `${x}px ${y}px`;
		line.style.width = `${w}px`;
		line.style.opacity = '';
		if (!slide || !shown) line.offsetWidth;
		line.style.transition = '';
		shown = true;
	};
	update(false);
	new MutationObserver(() => update(true)).observe(row, {
		subtree: true,
		attributes: true,
		attributeFilter: ['aria-current', 'aria-selected'],
	});
	const resize = new ResizeObserver(() => update(false));
	resize.observe(row);
	signal.addEventListener('abort', () => resize.disconnect());
	document.fonts.ready.then(() => !signal.aborted && update(false));
}

/** The slide's length and pace in the bar, as in global.css. */
const SLIDE = 380;
const PACE = 'cubic-bezier(0.5, 0, 0.2, 1)';
/**
 * Between pages the bar is a new one, and its line is already under the new link. Where the old
 * bar's line had begun to slide at the click (navflow.ts), this one takes that slide up from
 * `elapsed` ms in, so it is one movement from the click to its end.
 */
export function carryLine(from: string, to: string, elapsed: number): Animation[] {
	const row = document.querySelector<HTMLElement>(ROWS[0][0]);
	const line = row?.querySelector<HTMLElement>(':scope > .chosen-line');
	const [a, b] = [from, to].map((path) => row?.querySelector<HTMLElement>(`a[href="${CSS.escape(path)}"]`));
	if (!row || !line || !a || !b || a === b || elapsed >= SLIDE || !a.getClientRects().length || !b.getClientRects().length) return [];
	const [start, end] = [place(row, a), place(row, b)];
	const slide = line.animate(
		{ translate: [`${start.x}px ${start.y}px`, `${end.x}px ${end.y}px`], width: [`${start.w}px`, `${end.w}px`] },
		{ duration: SLIDE, easing: PACE },
	);
	slide.currentTime = elapsed;
	return [slide];
}

let leaving: AbortController | null = null;
const setUp = () => {
	leaving?.abort();
	leaving = new AbortController();
	for (const [row, chosen] of ROWS) {
		const el = document.querySelector<HTMLElement>(row);
		if (el) follow(el, chosen, leaving.signal);
	}
};
// Set up as soon as the new page is in, before the browser takes its picture of it, so the
// bar's line is in that picture and the page change can carry it across.
let ready = false;
document.addEventListener('astro:after-swap', () => {
	setUp();
	ready = true;
});
document.addEventListener('astro:page-load', () => {
	if (!ready) setUp();
	ready = false;
});

export {};
