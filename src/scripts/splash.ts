/*
 * The contact circle's paint, drawn on a canvas by the graphics card: one shape, worked out
 * for every pixel, so its size, edge and position always move together.
 *
 * The shape blends two: a splash (a lumpy round body with arms of paint flung out, ending in
 * beads, and loose drops beyond) and her name, grown by some distance. Blending the two by `mix` turns
 * one smoothly into the other, and shrinking the name's growth to nothing leaves exactly the
 * letters.
 */

export type Wave = { k: number; phase: number; amp: number; drift: number };
export type Drop = { at: number; width: number; reach: number; drip: number };
export type Frame = {
	alpha: number; // how much it shows, 0 to 1
	x: number;
	y: number;
	radius: number; // css px
	splash: number; // 0 a plain circle, 1 the full splash
	time: number; // ms, for the splash's slow drift
	mix: number; // 0 the splash, 1 her name
	grow: number; // css px the name is grown by
	wobble: number; // css px the name's grown edge wanders by
	letters: boolean; // draw her name here too: dark where the paint covers it
	fill: number; // 0 to 1, how far up the letters the pink has filled
	full: boolean; // draw the whole screen, not just around the circle
};

export const INSET = 0.42; // how far in from the rim the splash's edge can come, at most
const SHADOW = 11; // css px the shadow round her letters reaches into the paint: wide and faint, not a dark rim
const MAX_WAVES = 7;
const MAX_DROPS = 10;

const VERTEX = `#version 300 es
void main() {
	vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
#define PI 3.14159265
uniform vec2 uView;
uniform float uDpr;
uniform vec3 uColor;
uniform float uAlpha;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uSplash;
uniform float uTime;
uniform float uInset;
uniform vec4 uWaves[${MAX_WAVES}];
uniform vec4 uDrops[${MAX_DROPS}];
uniform int uDropCount;
uniform float uMix;
uniform float uGrow;
uniform float uWobble;
uniform float uLetters;
uniform float uFill;
uniform vec2 uText;
uniform float uShadow;
#define SHADE 0.5
uniform sampler2D uName;
uniform vec4 uBox;
out vec4 colour;

// Two shapes melted together where they meet, k css px wide (distances negative inside).
float melt(float a, float b, float k) {
	float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
	return mix(b, a, h) - k * h * (1.0 - h);
}

// A rod along y from radius r1 at 0 to r2 at h (Inigo Quilez's uneven capsule).
float rod(vec2 p, float r1, float r2, float h) {
	p.x = abs(p.x);
	float b = (r1 - r2) / h;
	float a = sqrt(1.0 - b * b);
	float k = dot(p, vec2(-b, a));
	if (k < 0.0) return length(p) - r1;
	if (k > a * h) return length(p - vec2(0.0, h)) - r2;
	return dot(p, vec2(a, b)) - r1;
}

// How far inside the splash a point is, in css px (negative outside). A splat of paint: a
// lumpy round body, arms flung out that narrow and end in round beads, and loose drops
// beyond some of them. With uSplash at 0 it is a plain circle.
float splash(vec2 p) {
	vec2 d = p - uCenter;
	float a = atan(d.y, d.x);
	float wave = 0.0;
	for (int i = 0; i < ${MAX_WAVES}; i++) {
		vec4 w = uWaves[i];
		wave += w.z * sin(w.x * a + w.y + uTime * w.w);
	}
	float body = uRadius * (1.0 - uSplash * uInset * (0.7 + 0.3 * (1.0 - wave) / 2.0));
	float shape = length(d) - body;
	float apart = 1e9;
	for (int i = 0; i < ${MAX_DROPS}; i++) {
		if (i >= uDropCount) break;
		vec4 drop = uDrops[i];
		vec2 along = vec2(cos(drop.x), sin(drop.x));
		vec2 q = vec2(d.x * along.y - d.y * along.x, dot(d, along));
		float base = uRadius * drop.y * (0.25 + 0.75 * uSplash);
		float bead = base * 0.9;
		float tip = body + uRadius * uSplash * drop.z;
		float from = body * 0.55;
		float to = max(tip - bead, from + base);
		float arm = rod(q - vec2(0.0, from), base, base * 0.55, to - from);
		arm = melt(arm, length(q - vec2(0.0, to)) - bead, bead * 0.6);
		shape = melt(shape, arm, base * 1.5);
		if (drop.w > 0.0) {
			float r = bead * drop.w * 0.7 * uSplash;
			vec2 c = vec2(sin(drop.w * 9.0) * bead * 0.8, tip + bead * 0.5 + r * 1.6);
			apart = min(apart, length(q - c) - r);
		}
	}
	return -min(shape, apart);
}

// How far inside her name, grown by uGrow, a point is, in css px.
float name(vec2 p) {
	vec2 q = clamp(p, uBox.xy, uBox.xy + uBox.zw);
	float d = texture(uName, (q - uBox.xy) / uBox.zw).r + length(p - q);
	float t = uTime * 0.001;
	float wander = sin(p.x * 0.045 + t * 1.9) * sin(p.y * 0.06 - t * 1.6) + 0.5 * sin((p.x + p.y) * 0.09 + t * 2.7);
	return uGrow - d + uWobble * wander;
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
	float inside = uMix <= 0.0 ? splash(p) : uMix >= 1.0 ? name(p) : mix(splash(p), name(p), uMix);
	float a = clamp(inside * uDpr + 0.5, 0.0, 1.0);
	if (uLetters > 0.0) {
		vec2 uv = (p - uBox.xy) / uBox.zw;
		if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) {
			// Her letters, exactly as the page draws them, are cut out of the paint, so the
			// page's black shows through. Where the paint is, they fill with pink from the bottom
			// up; where it is not, they are pink as ever. Lit from the front, the filled part casts a
			// soft shadow straight back onto the paint all round their edges, which keeps them
			// apart from it.
			vec2 s = texture(uName, uv).rg;
			float ink = s.g;
			float d = max(s.r, 0.0) / uShadow;
			// Only the white layer takes the shadow: the pink one stays whole over it, so the shadow
			// darkens the paint to black through deeper pink. Thinning both let the pink layer fall
			// out of step with the white one, which showed as a green fringe.
			float shade = SHADE * exp(-d * d) * (1.0 - ink) * step(0.99, min(uColor.r, min(uColor.g, uColor.b)));
			float level = mix(uText.y + 2.0, uText.x - 2.0, uFill);
			float surface = 1.4 * sin(p.x * 0.07 + uTime * 0.0023) + 0.8 * sin(p.x * 0.19 - uTime * 0.0031);
			float filled = clamp((p.y - level + surface * min(uFill, 1.0 - uFill) * 4.0) * uDpr + 0.5, 0.0, 1.0);
			a = mix(a, mix(1.0, filled, a), ink) * (1.0 - shade * smoothstep(-14.0, 14.0, p.y - level + surface * 2.0) * smoothstep(0.04, 0.6, uFill) * a);
		}
	}
	a *= uAlpha;
	colour = vec4(uColor * a, a);
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;

/** One canvas, one colour. The invert and the tint layers each get one. */
export class Layer {
	private gl: WebGL2RenderingContext;
	private u: Uniforms = {};
	private texture: WebGLTexture | null = null;

	static supported() {
		return !!document.createElement('canvas').getContext('webgl2');
	}

	constructor(
		readonly canvas: HTMLCanvasElement,
		colour: [number, number, number],
	) {
		const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
		if (!gl) throw new Error('webgl2');
		this.gl = gl;
		const program = gl.createProgram()!;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, FRAGMENT],
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
		gl.useProgram(program);
		const names = 'uView uDpr uColor uAlpha uCenter uRadius uSplash uTime uInset uWaves uDrops uDropCount uMix uGrow uWobble uLetters uFill uText uShadow uName uBox';
		for (const n of names.split(' ')) this.u[n] = gl.getUniformLocation(program, n);
		gl.uniform3fv(this.u.uColor, colour);
		gl.uniform1f(this.u.uInset, INSET);
		gl.uniform1i(this.u.uName, 0);
		gl.uniform1f(this.u.uShadow, SHADOW);
		gl.bindVertexArray(gl.createVertexArray());
		gl.clearColor(0, 0, 0, 0);
		this.texture = gl.createTexture();
		this.setName(null);
	}

	/** A new colour for this layer's paint. */
	colour(colour: [number, number, number]) {
		this.gl.uniform3fv(this.u.uColor, colour);
	}

	dispose() {
		this.gl.getExtension('WEBGL_lose_context')?.loseContext();
	}

	private dpr = 1;
	size(width: number, height: number, dpr: number) {
		this.dpr = dpr;
		this.canvas.width = Math.round(width * dpr);
		this.canvas.height = Math.round(height * dpr);
		this.canvas.style.width = `${width}px`;
		this.canvas.style.height = `${height}px`;
		const { gl } = this;
		gl.viewport(0, 0, this.canvas.width, this.canvas.height);
		gl.uniform2f(this.u.uView, width, height);
		gl.uniform1f(this.u.uDpr, dpr);
	}

	splash(waves: Wave[], drops: Drop[]) {
		const { gl } = this;
		const w = new Float32Array(MAX_WAVES * 4);
		waves.slice(0, MAX_WAVES).forEach((v, i) => w.set([v.k, v.phase, v.amp, v.drift], i * 4));
		const d = new Float32Array(MAX_DROPS * 4);
		drops.slice(0, MAX_DROPS).forEach((v, i) => d.set([v.at, v.width, v.reach, v.drip], i * 4));
		gl.uniform4fv(this.u.uWaves, w);
		gl.uniform4fv(this.u.uDrops, d);
		gl.uniform1i(this.u.uDropCount, Math.min(drops.length, MAX_DROPS));
	}

	/** Her name's shape: distance (css px, negative inside) and coverage, over `box`. */
	setName(shape: NameShape | null) {
		const { gl } = this;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		const [w, h, data] = shape ? [shape.width, shape.height, shape.data] : [1, 1, new Float32Array([1e4, 0])];
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, data);
		for (const [k, v] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
		])
			gl.texParameteri(gl.TEXTURE_2D, k, v);
		const box = shape?.box ?? { x: -10, y: -10, w: 1, h: 1 };
		gl.uniform4f(this.u.uBox, box.x, box.y, box.w, box.h);
		gl.uniform2f(this.u.uText, shape?.top ?? 0, shape?.bottom ?? 0);
	}

	draw(f: Frame) {
		const { gl, u, dpr } = this;
		gl.disable(gl.SCISSOR_TEST);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (f.alpha <= 0.001) return;
		if (!f.full) {
			// Only the square the circle is in: most of the time that is all there is.
			const r = (f.radius + 3) * dpr;
			const x = Math.floor(f.x * dpr - r);
			const y = Math.floor(this.canvas.height - f.y * dpr - r);
			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(x, y, Math.ceil(r * 2) + 1, Math.ceil(r * 2) + 1);
		}
		gl.uniform1f(u.uAlpha, f.alpha);
		gl.uniform2f(u.uCenter, f.x, f.y);
		gl.uniform1f(u.uRadius, f.radius);
		gl.uniform1f(u.uSplash, f.splash);
		gl.uniform1f(u.uTime, f.time);
		gl.uniform1f(u.uMix, f.mix);
		gl.uniform1f(u.uGrow, f.grow);
		gl.uniform1f(u.uWobble, f.wobble);
		gl.uniform1f(u.uLetters, f.letters ? 1 : 0);
		gl.uniform1f(u.uFill, f.fill);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
}

export type NameShape = { width: number; height: number; data: Float32Array; box: { x: number; y: number; w: number; h: number }; top: number; bottom: number };

/**
 * Her name drawn the way the page draws it, and for every pixel around it how far it is from
 * the letters: the shape the paint grows and shrinks around.
 */
export function nameShape(element: HTMLElement, dpr: number, margin = 48): NameShape {
	const range = document.createRange();
	range.selectNodeContents(element);
	const rect = range.getBoundingClientRect();
	const style = getComputedStyle(element);
	// On the device's own pixel grid, so the letters land on the very pixels the page's do.
	const x = Math.floor((rect.left - margin) * dpr) / dpr;
	const y = Math.floor((rect.top - margin) * dpr) / dpr;
	const w = Math.ceil((rect.right + margin - x) * dpr);
	const h = Math.ceil((rect.bottom + margin - y) * dpr);

	const canvas = document.createElement('canvas');
	[canvas.width, canvas.height] = [w, h];
	const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
	ctx.scale(dpr, dpr);
	ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
	if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = style.letterSpacing;
	ctx.fillStyle = '#fff';
	const text = element.textContent?.trim() ?? '';
	const metrics = ctx.measureText(text);
	ctx.fillText(text, rect.left - x, rect.top - y + metrics.fontBoundingBoxAscent);
	const pixels = ctx.getImageData(0, 0, w, h).data;

	const n = w * h;
	const FAR = 1e20;
	const ink = new Float32Array(n);
	const outside = new Float64Array(n);
	const inside = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		ink[i] = pixels[i * 4 + 3] / 255;
		// Edge pixels start part way, by how much of them the letter covers, so the distances
		// come out smooth instead of in pixel steps.
		const edge = 0.5 - ink[i];
		outside[i] = ink[i] >= 1 ? 0 : ink[i] <= 0 ? FAR : Math.max(0, edge) ** 2;
		inside[i] = ink[i] <= 0 ? 0 : ink[i] >= 1 ? FAR : Math.max(0, -edge) ** 2;
	}
	distances(outside, w, h);
	distances(inside, w, h);
	const data = new Float32Array(n * 2);
	for (let i = 0; i < n; i++) {
		const d = Math.sqrt(outside[i]) - Math.sqrt(inside[i]);
		data[i * 2] = d / dpr;
		data[i * 2 + 1] = ink[i];
	}
	const top = rect.top + metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent;
	const bottom = rect.top + metrics.fontBoundingBoxAscent + metrics.actualBoundingBoxDescent;
	return { width: w, height: h, data, box: { x, y, w: w / dpr, h: h / dpr }, top, bottom };
}

// Squared distance to the nearest zero, in place (Felzenszwalb and Huttenlocher).
function distances(grid: Float64Array, w: number, h: number) {
	const size = Math.max(w, h);
	const f = new Float64Array(size);
	const d = new Float64Array(size);
	const v = new Int32Array(size);
	const z = new Float64Array(size + 1);
	const meet = (q: number, p: number) => (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
	const line = (n: number) => {
		let k = 0;
		v[0] = 0;
		z[0] = -Infinity;
		z[1] = Infinity;
		for (let q = 1; q < n; q++) {
			let s = meet(q, v[k]);
			while (s <= z[k]) s = meet(q, v[--k]);
			v[++k] = q;
			z[k] = s;
			z[k + 1] = Infinity;
		}
		k = 0;
		for (let q = 0; q < n; q++) {
			while (z[k + 1] < q) k++;
			d[q] = (q - v[k]) ** 2 + f[v[k]];
		}
	};
	for (let x = 0; x < w; x++) {
		for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
		line(h);
		for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
	}
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
		line(w);
		for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
	}
}
