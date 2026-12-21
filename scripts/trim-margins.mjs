/*
 * Cuts the blank white margins off the pictures in src/assets/work, so each piece can be
 * centred and shown as large as possible. Run with `npm run trim` after adding pictures.
 * Untouched originals are kept in originals/work. Pictures without margins are left alone.
 */
import { copyFile, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'src/assets/work');
const originals = path.join(root, 'originals/work');

const WHITE = 245; // anything darker than this counts as part of the picture
const SPECKS = 0.005; // share of a row or column that may be specks and still count as blank
const WORTH_IT = 0.02; // leave the picture alone unless a margin is at least this share of it

for await (const name of glob('**/*.{jpg,jpeg,png}', { cwd: source })) {
	const file = path.join(source, name);
	const picture = await readFile(file); // read first: Windows will not overwrite a file sharp has open
	const { data, info } = await sharp(picture)
		.rotate()
		.flatten({ background: '#fff' })
		.toColourspace('srgb')
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width: w, height: h, channels: c } = info;

	const columns = new Uint32Array(w);
	const rows = new Uint32Array(h);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * c;
			if (Math.min(data[i], data[i + 1], data[i + 2]) < WHITE) {
				columns[x]++;
				rows[y]++;
			}
		}
	const left = columns.findIndex((n) => n > h * SPECKS);
	const right = columns.findLastIndex((n) => n > h * SPECKS);
	const top = rows.findIndex((n) => n > w * SPECKS);
	const bottom = rows.findLastIndex((n) => n > w * SPECKS);
	if (left < 0 || top < 0) continue;

	const margins = [left / w, (w - 1 - right) / w, top / h, (h - 1 - bottom) / h];
	if (Math.max(...margins) < WORTH_IT) continue;

	const backup = path.join(originals, name);
	if (!existsSync(backup)) {
		await mkdir(path.dirname(backup), { recursive: true });
		await copyFile(file, backup);
	}

	const box = { left, top, width: right - left + 1, height: bottom - top + 1 };
	const cut = sharp(picture).rotate().extract(box).keepIccProfile();
	const isPng = path.extname(name).toLowerCase() === '.png';
	await writeFile(file, await (isPng ? cut.png() : cut.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })).toBuffer());
	console.log(`${name}: ${w}x${h} -> ${box.width}x${box.height}`);
}
