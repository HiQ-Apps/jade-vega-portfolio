/*
 * Bubbles on the work page, drifting up the screen unseen: only the mouse's circle shows them,
 * and one that comes into it pops there. So moving the circle about, now and then it catches
 * one: its edge slides in, then it bursts. A popped bubble starts again later from below.
 *
 * They keep their own colours (drawn over the circle, not blended with it), and pass behind
 * anything on the page: one over a picture or a word neither shows nor pops.
 *
 * All drawn on one small canvas that travels with the circle, so nothing else moves.
 */

const SPAN = 2 * (72 + 8); // css px: the largest circle and a little
const COUNT = 22;
const SPARE = 1;
const POP = 260; // ms of the pop
const RESIZE = 450; // ms the circle takes to change size

type Bubble = {
	at: number; // across the screen, 0 to 1
	y: number; // its middle, px from the top
	size: number;
	rise: number; // px per second
	sway: number; // px either way
	phase: number;
	colour: number;
	shape: number; // 0 round, 1 and 2 not quite
	popped: number; // when it popped, or 0
	px: number; // where
	py: number;
};

const ease = (t: number) => 1 - (1 - t) ** 4;

export class BubbleField {
	private ctx: CanvasRenderingContext2D;
	private dpr = 1;
	private rem = 16;
	private colours: { fill: string; edge: string }[];
	private bubbles: Bubble[];
	private clock = 0; // seconds of drifting so far
	private last = 0;
	private r = 0;
	private rFrom = 0;
	private rTo = 0;
	private resized = 0;

	constructor(private canvas: HTMLCanvasElement) {
		this.ctx = canvas.getContext('2d')!;
		const look = getComputedStyle(document.documentElement);
		this.rem = parseFloat(look.fontSize) || 16;
		// The about page's colours: her name's pink, the years' lilac and the places' misty blue.
		this.colours = ['--lilac', '--mist', '--accent'].map((name) => {
			const fill = this.hex(look.getPropertyValue(name).trim() || '#fff');
			return { fill, edge: this.mix(fill, 0.55) };
		});
		// Spread up the screen to begin with, so some are about from the start.
		this.bubbles = Array.from({ length: COUNT }, () => this.fresh(Math.random() * innerHeight));
		this.size();
	}

	private fresh(y = innerHeight + 20 + Math.random() * innerHeight * 0.6): Bubble {
		return {
			at: Math.random(),
			y,
			size: (0.3 + Math.random() ** 2 * 0.7) * this.rem,
			rise: 22 + Math.random() * 38,
			sway: (Math.random() - 0.5) * 2.5 * this.rem,
			phase: Math.random() * Math.PI * 2,
			colour: Math.floor(Math.random() * 3),
			shape: Math.floor(Math.random() * 3),
			popped: 0,
			px: 0,
			py: 0,
		};
	}

	/** Any CSS colour as #rrggbb. */
	private hex(colour: string) {
		this.ctx.fillStyle = '#000';
		this.ctx.fillStyle = colour;
		return String(this.ctx.fillStyle);
	}
	/** Some of a colour and the rest white, as color-mix() does. */
	private mix(hex: string, share: number) {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
		const to = (v: number) => Math.round(v * share + 255 * (1 - share)).toString(16).padStart(2, '0');
		return `#${to(r)}${to(g)}${to(b)}`;
	}

	size() {
		this.dpr = Math.min(devicePixelRatio || 1, 2);
		this.canvas.width = Math.round(SPAN * this.dpr);
		this.canvas.height = Math.round(SPAN * this.dpr);
		this.canvas.style.width = `${SPAN}px`;
		this.canvas.style.height = `${SPAN}px`;
	}

	/**
	 * One frame: the circle at (x, y), on its way to radius `target`. The bubbles drift only
	 * while `drifting`. `near` is what is on the page around the circle. Returns whether it
	 * needs another frame even with nothing else moving.
	 */
	draw(x: number, y: number, now: number, target: number, drifting: boolean, near: DOMRect[]) {
		if (target !== this.rTo) [this.rFrom, this.rTo, this.resized] = [this.r, target, now];
		this.r = this.rFrom + (this.rTo - this.rFrom) * ease(Math.min(1, (now - this.resized) / RESIZE));
		const r = this.r;

		const dt = drifting && this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
		this.last = drifting ? now : 0;
		this.clock += dt;
		const [width, height] = [innerWidth, innerHeight];

		const behind = (bx: number, by: number, size: number) => {
			const h = size / 2;
			return near.some(
				(n) => bx + h > n.left - SPARE && bx - h < n.right + SPARE && by + h > n.top - SPARE && by - h < n.bottom + SPARE,
			);
		};

		const { ctx, dpr } = this;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, SPAN, SPAN);
		this.canvas.style.translate = `${x - SPAN / 2}px ${y - SPAN / 2}px`;
		const shown = r > 0.5;
		if (shown) {
			ctx.save();
			ctx.beginPath();
			ctx.arc(SPAN / 2, SPAN / 2, r, 0, Math.PI * 2);
			ctx.clip();
		}

		let popping = false;
		this.bubbles.forEach((b, i) => {
			if (b.popped) {
				if (now - b.popped >= POP) {
					this.bubbles[i] = this.fresh();
					return;
				}
				popping = true;
				if (shown) this.pop(b, b.px - x + SPAN / 2, b.py - y + SPAN / 2, (now - b.popped) / POP);
				return;
			}
			b.y -= b.rise * dt;
			if (b.y < -b.size) {
				this.bubbles[i] = this.fresh();
				return;
			}
			const bx = b.at * width + b.sway * Math.sin(b.phase + this.clock * 0.9);
			const by = b.y;
			const reach = Math.hypot(bx - x, by - y);
			const half = b.size / 2;
			if (!shown || reach > r + half || behind(bx, by, b.size)) return;
			// Its middle into the circle: it pops. Until then its edge shows, sliding in.
			if (reach < r - half * 0.2) {
				[b.popped, b.px, b.py] = [now, bx, by];
				popping = true;
				this.pop(b, bx - x + SPAN / 2, by - y + SPAN / 2, 0);
			} else this.bubble(b, bx - x + SPAN / 2, by - y + SPAN / 2);
		});
		if (shown) ctx.restore();

		return popping || Math.abs(this.r - this.rTo) > 0.1;
	}

	/** One bubble, its middle at (cx, cy). */
	private bubble(b: Bubble, cx: number, cy: number) {
		const { ctx } = this;
		const { fill, edge } = this.colours[b.colour];
		const half = b.size / 2;
		ctx.save();
		ctx.translate(cx, cy);
		// None is quite round.
		const [rx, ry, turn] = b.shape === 1 ? [1.03, 0.97, 0.4] : b.shape === 2 ? [0.97, 1.03, -0.3] : [1, 1, 0];
		ctx.rotate(turn);
		ctx.beginPath();
		ctx.ellipse(0, 0, half * rx, half * ry, 0, 0, Math.PI * 2);
		ctx.fillStyle = fill;
		ctx.fill();
		// A paler edge of the same colour.
		ctx.beginPath();
		ctx.ellipse(0, 0, Math.max(0.1, half * rx - 0.5), Math.max(0.1, half * ry - 0.5), 0, 0, Math.PI * 2);
		ctx.strokeStyle = edge;
		ctx.lineWidth = 1;
		ctx.stroke();
		// The light on it: a short curve following the edge near the top, fading at both ends.
		ctx.rotate(-turn - (38 * Math.PI) / 180);
		const ri = half * 0.64;
		const shine = ctx.createLinearGradient(-ri, 0, ri, 0);
		shine.addColorStop(0.12, 'rgba(255,255,255,0)');
		shine.addColorStop(0.4, '#fff');
		shine.addColorStop(0.6, '#fff');
		shine.addColorStop(0.88, 'rgba(255,255,255,0)');
		ctx.strokeStyle = shine;
		ctx.beginPath();
		ctx.arc(0, 0, Math.max(0.1, ri - 0.5), (-3 * Math.PI) / 4, -Math.PI / 4);
		ctx.stroke();
		ctx.restore();
	}

	/** The pop: the skin gives, a thin ring opening out and fading, and a few specks flung off. */
	private pop(b: Bubble, cx: number, cy: number, t: number) {
		const { ctx } = this;
		const { fill, edge } = this.colours[b.colour];
		const half = b.size / 2;
		const k = ease(t);
		ctx.save();
		ctx.translate(cx, cy);
		ctx.globalAlpha = 1 - t;
		ctx.strokeStyle = edge;
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.arc(0, 0, half * (1 + 0.6 * k), 0, Math.PI * 2);
		ctx.stroke();
		ctx.fillStyle = fill;
		for (let i = 0; i < 5; i++) {
			const a = b.phase + (i * Math.PI * 2) / 5;
			const d = half * (1.1 + 1.1 * k);
			ctx.beginPath();
			ctx.arc(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.4, 1 - t), 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}
}
