/*
 * The paint moves from one of the bar's links to the next as the page changes, as it does
 * between the media on the work page and the parts of the about page: one pool of colour seen
 * through every link's letters. Its front runs ahead and the back follows, with ripples along
 * both that settle as it fills the new page's link. Base.astro has the styles.
 *
 * Only between pages under the bar, and only where the links are in a row: from the home page
 * they are on their way up into the bar, and on phones they are in the menu, out of sight.
 */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 37.49rem)');
const pathOf = (url: URL) => url.pathname.replace(/\/$/, '') || '/';
const DURATION = 440;
// The change of page shows its first frame a moment after the new page is in.
const WAIT = 70;

let left: string | null = null;
document.addEventListener('astro:before-swap', (event) => (left = pathOf(event.from)));
document.addEventListener('astro:after-swap', () => {
	const was = left;
	left = null;
	if (!was || calm.matches || phone.matches) return;
	const words = [...document.querySelectorAll<HTMLElement>('.site-header .directory [data-shift]')];
	const wordsOf = (link: string) => document.querySelector<HTMLElement>(`.site-header .directory ${link} [data-shift]`);
	const [from, to] = [wordsOf(`a[href="${CSS.escape(was)}"]`), wordsOf('a[aria-current="page"]')];
	if (!from || !to || from === to) return;
	const [start, end] = [from.getBoundingClientRect(), to.getBoundingClientRect()];
	if (!start.width || !end.width) return;
	const rightward = end.left > start.left;
	const timing = { duration: DURATION, delay: WAIT, fill: 'backwards' as const };
	words.forEach((word) => {
		const { left: at } = word.getBoundingClientRect();
		const edge = (name: string, a: number, b: number, leads: boolean) =>
			word.animate(
				{
					[name]: [a, b, b].map((x) => `${x - at}px`),
					offset: leads ? [0, 0.65, 1] : [0, 0.95, 1],
					easing: leads ? 'cubic-bezier(0.3, 0.5, 0.3, 1)' : 'cubic-bezier(0.55, 0, 0.3, 1)',
				},
				timing,
			);
		const size = parseFloat(getComputedStyle(word).fontSize);
		word.animate({ '--ripple': ['0px', `${size * 0.75}px`, '0px'], offset: [0, 0.3, 1], easing: 'ease-in-out' }, timing);
		word.animate({ '--flow': ['0px', `${size * 1.3}px`] }, { ...timing, easing: 'ease-out' });
		edge('--pink-from', start.left, end.left, !rightward);
		edge('--pink-to', start.right, end.right, rightward);
	});
});

export {};
