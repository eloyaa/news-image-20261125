// news-image-20261125 — draws a 1024x1024 poster summing up
// Wednesday 25 November 2026 world news, in one image.
// Node 22+, standard library only, no network, fully deterministic:
// the same bytes come out on every run.
// Run:  MAKEFUN_OUTPUT_DIR=out node main.ts   (writes out/entry.png)
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

const W = 1024;
const H = 1024;

// ---------- CRC32 (PNG chunk checksums) ----------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(rgba: Buffer, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type 6 = RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0; // filter byte: none
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- framebuffer ----------
type RGB = [number, number, number];
const img = Buffer.alloc(W * H * 4);

function fill(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    img[i * 4] = c[0];
    img[i * 4 + 1] = c[1];
    img[i * 4 + 2] = c[2];
    img[i * 4 + 3] = 255;
  }
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 4;
      img[i] = c[0];
      img[i + 1] = c[1];
      img[i + 2] = c[2];
      img[i + 3] = 255;
    }
  }
}

// ---------- 5x7 bitmap font (uppercase, digits, punctuation) ----------
// Each glyph: 7 rows of 5 cells, "#" = on, "." = off.
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "'": ["..#..", "..#..", "..#..", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  "(": ["...##", "..#..", ".#...", ".#...", ".#...", "..#..", "...##"],
  ")": ["##...", "..#..", "...#.", "...#.", "...#.", "..#..", "##..."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "&": [".##..", "#..#.", "#..#.", ".#...", "#.#.#", "#..#.", ".##.#"],
  "+": [".....", "..#..", "..#..", ".###.", "..#..", "..#..", "....."],
  "=": [".....", ".....", ".###.", ".....", ".###.", ".....", "....."],
  '"': [".#.#.", ".#.#.", ".....", ".....", ".....", ".....", "....."],
};

function drawChar(ch: string, x: number, y: number, s: number, c: RGB): void {
  const g = FONT[ch] || FONT[" "];
  for (let r = 0; r < 7; r++) {
    const row = g[r];
    for (let col = 0; col < 5; col++) {
      if (row[col] === "#") rect(x + col * s, y + r * s, s, s, c);
    }
  }
}

function textWidth(t: string, s: number): number {
  if (t.length === 0) return 0;
  return t.length * 6 * s - s;
}

function drawText(t: string, x: number, y: number, s: number, c: RGB): void {
  const up = t.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    drawChar(up[i], x + i * 6 * s, y, s, c);
  }
}

function drawCentered(t: string, cx: number, y: number, s: number, c: RGB): void {
  drawText(t, cx - Math.floor(textWidth(t, s) / 2), y, s, c);
}

function wrap(t: string, maxChars: number): string[] {
  const words = t.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (next.length <= maxChars) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawWrapped(
  t: string,
  x: number,
  y: number,
  s: number,
  c: RGB,
  maxChars: number,
  lineH: number,
  maxLines: number,
): void {
  const lines = wrap(t, maxChars).slice(0, maxLines);
  for (let i = 0; i < lines.length; i++) {
    drawText(lines[i], x, y + i * lineH, s, c);
  }
}

// ---------- palette ----------
const BG: RGB = [11, 18, 32];
const CARD: RGB = [20, 30, 50];
const WHITE: RGB = [245, 247, 250];
const BODY: RGB = [195, 206, 224];
const DIM: RGB = [122, 138, 165];
const RULE: RGB = [42, 59, 87];
const RED: RGB = [229, 72, 77];
const DARK: RGB = [11, 18, 32];

// ---------- the day's stories: every one happened or was first
// reported on Wednesday 25 November 2026 (date-checked) ----------
type Story = {
  num: string;
  kicker: string;
  color: RGB;
  headline: string;
  body: string;
  source: string;
};

const STORIES: Story[] = [
  {
    num: "01",
    kicker: "SPACE - CHINA",
    color: [45, 212, 191],
    headline: "FIRST PAKISTANI IN ORBIT",
    body: "Shenzhou-24 lifts off carrying Muhammad Zeeshan Ali, the first foreign astronaut aboard Tiangong station.",
    source: "REUTERS / AP",
  },
  {
    num: "02",
    kicker: "CYBER - USA",
    color: [229, 72, 77],
    headline: "CIA AND ODNI HIT BY CYBERATTACK",
    body: "CNN reports classified systems were hit; the attack is unrelated to the earlier FBI database breach.",
    source: "CNN",
  },
  {
    num: "03",
    kicker: "MARKETS",
    color: [245, 165, 36],
    headline: "NVIDIA SLIDES AS AI SELL-OFF DEEPENS",
    body: "Nvidia falls 3.9% and the Nasdaq 0.6% as hot US inflation data and new tariff proposals rattle AI stocks.",
    source: "MOTLEY FOOL",
  },
  {
    num: "04",
    kicker: "UKRAINE WAR",
    color: [76, 154, 255],
    headline: "KYIV CONFIRMS DRONE STRIKE ON SHIP",
    body: "Zelenskiy says Ukraine was behind Saturday's strike on a Russian cargo ship in the Gulf of Finland.",
    source: "REUTERS",
  },
  {
    num: "05",
    kicker: "MIDDLE EAST",
    color: [247, 107, 21],
    headline: "HOUTHIS STRIKE RIYADH TOWER",
    body: "Houthis hit Riyadh's tallest tower; 11 wounded. Houthis say Saudi raids killed 43 in Yemen.",
    source: "REUTERS",
  },
  {
    num: "06",
    kicker: "HEALTH - AFRICA",
    color: [70, 167, 88],
    headline: "WHO EVACUATES EBOLA HOSPITAL STAFF",
    body: "Staff sheltered three days in Akwe hospital, DRC, amid fighting; the outbreak toll stands at 5,775 dead.",
    source: "WHO",
  },
];

// ---------- poster layout ----------
function render(): Buffer {
  fill(BG);

  // header: the day, named in full
  drawCentered("WEDNESDAY", W / 2, 30, 4, RED);
  drawCentered("25 NOVEMBER 2026", W / 2, 78, 7, WHITE);
  drawCentered("SIX STORIES THAT DEFINED THE DAY", W / 2, 150, 2, BODY);
  rect(32, 186, W - 64, 3, RULE);

  // six story cards, 2 columns x 3 rows
  const cw = 472;
  const ch = 240;
  const gx = 32;
  const gy = 204;
  const gap = 16;
  for (let i = 0; i < STORIES.length; i++) {
    const s = STORIES[i];
    const x = gx + (i % 2) * (cw + gap);
    const y = gy + Math.floor(i / 2) * (ch + gap);
    rect(x, y, cw, ch, CARD);
    rect(x, y, cw, 6, s.color);
    // number badge
    rect(x + 20, y + 22, 52, 44, s.color);
    drawText(s.num, x + 28, y + 32, 3, DARK);
    // kicker
    drawText(s.kicker, x + 88, y + 34, 2, s.color);
    // headline, large and legible (scale 4, at most 2 lines)
    drawWrapped(s.headline, x + 20, y + 84, 4, WHITE, 19, 34, 2);
    // summary (scale 2, at most 3 lines)
    drawWrapped(s.body, x + 20, y + 156, 2, BODY, 38, 17, 3);
    // source
    drawText(s.source, x + 20, y + 218, 2, DIM);
  }

  // footer
  drawCentered("SOURCES: REUTERS, AP, CNN, WHO, MOTLEY FOOL", W / 2, 972, 2, DIM);

  return encodePng(img, W, H);
}

// ---------- run ----------
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const png = render();
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);

  // verify the file we wrote: PNG IHDR must read 1024x1024
  const back = fs.readFileSync(outPath);
  if (back.length < 33 || back.readUInt32BE(0) !== 0x89504e47) {
    throw new Error("output is not a PNG");
  }
  const w = back.readUInt32BE(16);
  const h = back.readUInt32BE(20);
  if (w !== 1024 || h !== 1024) {
    throw new Error(`bad IHDR size: ${w}x${h}, expected 1024x1024`);
  }
  const sha = crypto.createHash("sha256").update(back).digest("hex");
  console.log(`entry.png: ${back.length} bytes, sha256 ${sha}, ${w}x${h} OK`);
}

main();
