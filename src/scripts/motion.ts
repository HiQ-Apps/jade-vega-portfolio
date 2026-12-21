import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText';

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
		.fromTo(
			'.hero .rule',
			{ autoAlpha: 0, scaleX: 0, transformOrigin: 'left center' },
			{ autoAlpha: 1, scaleX: 1, duration: 0.45, ease: 'power2.out' },
			'>-0.1',
		)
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

// Home hero <-> inner pages: mark the navigation so global.css can time the move
// of the name and directory between the hero and the top bar.
const isHome = (url: URL) => url.pathname.replace(/\/$/, '') === '';
let shift: { toHome: boolean; paused: boolean; done: Promise<unknown> } | undefined;

// Leaving home: drop the name's glow before the browser takes its picture of the page.
document.addEventListener('astro:before-preparation', (event) => {
	if (isHome(event.from) && !isHome(event.to)) document.documentElement.classList.add('flat-name');
});

/** Where one travelling piece starts and finishes, as the browser worked it out. */
function journey(piece: string) {
	const name = `::view-transition-group(${piece})`;
	const anim = document.getAnimations().find((a) => (a.effect as KeyframeEffect | null)?.pseudoElement === name);
	const effect = anim?.effect as KeyframeEffect | undefined;
	const first = effect?.getKeyframes()[0];
	if (!anim || !effect || !first?.transform) return;

	// Jump to the end for a moment to read where the piece finishes.
	const now = anim.currentTime;
	anim.currentTime = effect.getComputedTiming().endTime as number;
	const end = getComputedStyle(document.documentElement, name);
	const to = { transform: end.transform, width: end.width, height: end.height };
	anim.currentTime = now;
	const from = { transform: String(first.transform), width: String(first.width), height: String(first.height) };
	return { effect, from, to };
}

/*
 * The underline stays under the name for the whole climb, shrinking with it, and
 * only then extends across the page as the bar's bottom edge. Going home it draws
 * in to the name's width first, then drops with it. The offsets match the name's
 * timing in global.css, so the two move as one.
 */
function liftRule(toHome: boolean) {
	const rule = journey('nav-rule');
	const name = journey('wordmark');
	if (!rule || !name) return;

	const edge = toHome ? rule.from : rule.to;
	const small = toHome ? name.from : name.to;
	const x = new DOMMatrix(small.transform).e;
	const y = new DOMMatrix(edge.transform).f;
	const tucked = { transform: `matrix(1, 0, 0, 1, ${x}, ${y})`, width: small.width, height: edge.height };
	const easing = 'cubic-bezier(0.65, 0, 0.35, 1)';
	const [arrive, leave] = toHome ? [0.35 / 1.25, 0.5 / 1.25] : [0.75 / 1.4, 0.9 / 1.4];
	rule.effect.setKeyframes([
		{ ...rule.from, easing },
		{ ...tucked, offset: arrive },
		{ ...tucked, offset: leave, easing },
		rule.to,
	]);
}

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
	if (!shift) return;
	const { toHome } = shift;
	event.viewTransition.ready.then(() => liftRule(toHome)).catch(() => {});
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
const between = (from: URL, to: URL) => !isHome(from) && !isHome(to) && pathOf(from) !== pathOf(to);
const pageShift = (to: URL, arrived = false) => {
	const root = document.documentElement;
	root.classList.add('page-shift');
	// Only the new page plays its bar's marks turning into each other; the old one holds still.
	root.classList.toggle('page-arrived', arrived);
	root.classList.toggle('to-about', pathOf(to) === '/about');
	root.classList.toggle('to-work', pathOf(to) === '/work');
};
const endPageShift = () =>
	document.documentElement.classList.remove('page-shift', 'page-arrived', 'to-about', 'to-work');

/** The parts that move, by the names global.css gives them. In order of leaving. */
/**
 * For the dark moment between the two pages: a few small pastel stars and specks, scattered
 * over the empty screen, that blink awake and drift off again before the new page lands.
 * Styled in global.css; they sit under everything that slides.
 */
const STAR_COLOURS = ['var(--accent)', 'var(--lilac)', 'var(--mist)', '#fff'];
function scatterStars() {
	const sky = document.createElement('div');
	sky.className = 'dream';
	sky.setAttribute('aria-hidden', 'true');
	const count = innerWidth < 600 ? 10 : 16;
	for (let i = 0; i < count; i++) {
		const star = document.createElement('i');
		const speck = Math.random() < 0.45;
		const size = speck ? 3 + Math.random() * 2 : 11 + Math.random() * 11;
		if (speck) star.className = 'speck';
		star.style.cssText = `left:${4 + Math.random() * 92}%;top:${12 + Math.random() * 80}%;width:${size}px;height:${size}px;color:${
			STAR_COLOURS[i % STAR_COLOURS.length]
		}`;
		sky.append(star);
	}
	document.body.append(sky);
	return sky;
}
/**
 * Each one opens, turns a little as it rises, and closes, in about a quarter of a second. They
 * keep to the dark: none opens before `first`, when the old page has gone, and the last has
 * closed by `until`, when the new one starts to arrive.
 */
function twinkle(sky: HTMLElement, first: number, until: number) {
	return [...sky.children].map((star) => {
		const turn = (Math.random() - 0.5) * 50;
		const duration = 230 + Math.random() * 70;
		return star.animate(
			[
				{ opacity: 0, scale: 0.2, translate: '0 6px', rotate: `${-turn}deg` },
				{ opacity: 1, scale: 1, translate: '0 0', rotate: '0deg', offset: 0.45 },
				{ opacity: 0, scale: 0.5, translate: '0 -8px', rotate: `${turn}deg` },
			],
			{
				duration,
				delay: first + Math.random() * Math.max(0, until - first - duration),
				easing: 'ease-in-out',
				fill: 'both',
			},
		);
	});
}

const PARTS: [string, string][] = [
	['.reel .strip', 'shift-strip'],
	['.reel .grid', 'shift-grid'],
	['.reel .viewer', 'shift-viewer'],
	['.reel .media', 'shift-media'],
	['.about .text', 'shift-text'],
	['.about .tab-row', 'shift-tabs'],
	['.about .portrait', 'shift-portrait'],
];
type Part = { name: string; box: DOMRect };
/** Where each part on the page is now, if it is showing. */
const measure = (): Part[] =>
	PARTS.flatMap(([selector, name]) => {
		const element = document.querySelector<HTMLElement>(selector);
		const box = element?.getBoundingClientRect();
		return element && box?.width && element.checkVisibility() ? [{ name, box }] : [];
	});
/** How far a part must move to be all the way off the screen, through the edge nearest its middle. */
const away = ({ box }: Part) => {
	const [width, height] = [innerWidth, innerHeight];
	// Judged by the part of it on the screen: a long grid runs far below.
	const x = (Math.max(box.left, 0) + Math.min(box.right, width)) / 2;
	const y = (Math.max(box.top, 0) + Math.min(box.bottom, height)) / 2;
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
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

document.addEventListener('astro:before-preparation', (event) => {
	if (between(event.from, event.to)) pageShift(event.to);
	else endPageShift();
});
document.addEventListener('astro:before-swap', (event) => {
	if (!between(event.from, event.to)) return endPageShift();
	const leaving = measure();
	let arriving: Part[] = [];
	let sky: HTMLElement | undefined;
	const sliding: Animation[] = [];
	document.addEventListener(
		'astro:after-swap',
		() => {
			pageShift(event.to, true);
			arriving = measure();
			if (!still.matches) sky = scatterStars();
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
			leaving.forEach((part, i) => {
				const portrait = part.name === 'shift-portrait';
				const delay = i * 50;
				const duration = portrait ? 200 : 420;
				cleared = Math.max(cleared, delay + duration);
				if (portrait) play(`old(${part.name})`, { opacity: [1, 0] }, { duration, delay, easing: 'ease-in' });
				else
					play(`old(${part.name})`, { translate: ['0px 0px', away(part)] }, {
						duration,
						delay,
						easing: 'cubic-bezier(0.55, 0, 0.8, 0.4)',
					});
			});
			play('old(page-content)', { opacity: [1, 0] }, { duration: Math.min(cleared, 250), easing: 'ease-in' });
			// Stars in the dark: the new page holds back a moment for them, and they are over before it comes.
			const landing = cleared + (sky ? 320 : 0);
			if (sky) twinkle(sky, cleared, landing);

			// Only then the new page, so nothing passes over anything else. Her portrait does not
			// slide in: it fades in where it stands. The rest come in the other way round from how
			// the old page left: the last to leave, the first to arrive.
			play('new(page-content)', { opacity: [0, 1] }, { duration: 300, delay: landing, easing: 'ease-out' });
			// The about page's line down the portrait starts as the portrait starts to fade in.
			document
				.querySelector('.about .photo')
				?.getAnimations({ subtree: true })
				.filter((animation) => (animation as CSSAnimation).animationName === 'rule-down')
				.forEach((animation) => animation.effect?.updateTiming({ delay: landing + Number(animation.currentTime ?? 0) }));
			arriving.reverse().forEach((part, i) => {
				if (part.name === 'shift-portrait')
					return play(`new(${part.name})`, { opacity: [0, 1] }, { duration: 700, delay: landing, easing: 'ease-out' });
				play(`new(${part.name})`, { translate: [away(part), '0px 0px'] }, {
					duration: 600,
					delay: landing + i * 60,
					easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
				});
			});
		})
		.catch(() => {});
	event.viewTransition.finished.finally(() => {
		endPageShift();
		sliding.forEach((animation) => animation.cancel());
		sky?.remove();
	});
});

document.addEventListener('astro:after-swap', () => {
	const root = document.documentElement;
	root.classList.remove('hero-shift', 'from-inside', 'flat-name', 'from-paused', 'calm-hero');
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
	shift.done.finally(() => root.classList.remove('hero-shift', 'flat-name', 'from-paused'));
});
