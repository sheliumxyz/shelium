import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

// The ?v= cache keys must name the exact brand files on disk, or browsers and link previews keep the old art.
const root = process.cwd();
const sha8 = (p: string) => createHash("sha256").update(readFileSync(path.join(root, p))).digest("hex").slice(0, 8);
const src = (p: string) => readFileSync(path.join(root, p), "utf8");

test("share image version matches opengraph-image.jpg", () => {
  const v = /OG_V = "([0-9a-f]{8})"/.exec(src("src/lib/seo.ts"))?.[1];
  assert.equal(v, sha8("src/app/opengraph-image.jpg"));
  assert.equal(sha8("src/app/twitter-image.jpg"), sha8("src/app/opengraph-image.jpg"));
});

test("mark version matches public/brand/mark.webp", () => {
  const v = /MARK_V = "([0-9a-f]{8})"/.exec(src("src/components/site/Mark.tsx"))?.[1];
  assert.equal(v, sha8("public/brand/mark.webp"));
});

test("token logo version matches public/brand/mark-tile.webp", () => {
  const v = /mark-tile\.webp\?v=([0-9a-f]{8})/.exec(src("src/app/token/page.tsx"))?.[1];
  assert.equal(v, sha8("public/brand/mark-tile.webp"));
});

test("favicon.ico holds RGBA 16, 32 and 48 entries", () => {
  const ico = readFileSync(path.join(root, "src/app/favicon.ico"));
  assert.equal(ico.readUInt16LE(4), 3);
  const sizes = [0, 1, 2].map((i) => ico.readUInt8(6 + 16 * i));
  assert.deepEqual(sizes, [16, 32, 48]);
  for (let i = 0; i < 3; i++) assert.equal(ico.readUInt16LE(6 + 16 * i + 6), 32);
});
