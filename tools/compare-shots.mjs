// Pixel compare of two screenshots: node tools/compare-shots.mjs a.png b.png diff.png
// Prints how many pixels differ by more than 2/255 and by more than 24/255, plus the mean error,
// and writes an amplified (x8) difference image. Used for the before/after asset check.
import sharp from 'sharp';
const [,, a, b, out] = process.argv;
const A = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const B = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const n = A.info.width * A.info.height; let diff = 0, strong = 0, sum = 0; const o = Buffer.alloc(n * 3);
for (let i = 0; i < n; i++) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(A.data[i*3+c] - B.data[i*3+c])); sum += d; if (d > 2) diff++; if (d > 24) strong++; const v = Math.min(255, d * 8); o[i*3]=v; o[i*3+1]=v; o[i*3+2]=v; }
await sharp(o, { raw: { width: A.info.width, height: A.info.height, channels: 3 } }).png().toFile(out);
console.log(`${((diff/n)*100).toFixed(3)}% pixels differ >2/255, ${((strong/n)*100).toFixed(3)}% differ >24/255, mean abs ${(sum/n).toFixed(3)}`);
