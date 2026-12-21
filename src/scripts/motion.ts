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
let shift: { toHome: boolean; done: Promise<unknown> } | undefined;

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
			? { toHome: isHome(event.to), done: event.viewTransition.finished }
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
 * Between the inner pages (work <-> about): a film cut. The page dims to black, then the
 * next one develops out of it, never the two at once. The about page develops itself, so
 * global.css leaves its picture alone (.to-about).
 */
document.addEventListener('astro:before-swap', (event) => {
	const root = document.documentElement;
	const path = (url: URL) => url.pathname.replace(/\/$/, '');
	if (isHome(event.from) || isHome(event.to) || path(event.from) === path(event.to)) return;
	document.addEventListener(
		'astro:after-swap',
		() => {
			root.classList.add('page-shift');
			root.classList.toggle('to-about', path(event.to) === '/about');
		},
		{ once: true },
	);
	event.viewTransition.finished.finally(() => root.classList.remove('page-shift', 'to-about'));
});

document.addEventListener('astro:after-swap', () => {
	const root = document.documentElement;
	root.classList.remove('hero-shift', 'from-inside', 'flat-name');
	if (!shift) return;
	root.classList.add('hero-shift');
	if (shift.toHome) root.classList.add('from-inside', 'flat-name');
	// from-inside stays until the next navigation so the hero is not hidden again.
	shift.done.finally(() => root.classList.remove('hero-shift', 'flat-name'));
});
