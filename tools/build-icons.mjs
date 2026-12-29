// Rebuild distribution assets from the full-size mark, small icon and wordmark.
// Requires Node 18+, Inkscape 1.2+ and ImageMagick 7. No network access.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../branding/", import.meta.url)));
const icons = "web/icons";
const scratch = mkdtempSync(join(tmpdir(), "lenssync-icons-"));
const read = path => readFileSync(path, "utf8");
const inner = path => read(path).trim().replace(/^<svg[^>]*>\s*/, "").replace(/\s*<\/svg>$/, "");
const mark = inner(icons + "/lenssync.svg");
const word = inner("web/icons/wordmark.svg");
const logo = (width, height, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="LensSync">
  ${body}
</svg>
`;

function rasterize(input, size, output) {
  execFileSync("inkscape", [input, "-w", String(size), "--export-filename=" + output],
    { stdio: "pipe" });
}

function makeIco(output, sizes) {
  const images = sizes.map(size => {
    const png = join(scratch, size + ".png");
    rasterize(icons + (size <= 32 ? "/favicon.svg" : "/lenssync.svg"), size, png);
    return png;
  });
  execFileSync("magick", [...images, "-depth", "8", output]);
}

// Each modern ICNS image element contains a PNG, prefixed by its four-byte
// type and a big-endian size that includes the header.
function element(type, data) {
  const header = Buffer.alloc(8);
  header.write(type, "ascii");
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}

try {
  mkdirSync("desktop", { recursive: true });
  for (const [surface, color] of [["light", "#0A1020"], ["dark", "#F6F8FF"]]) {
    writeFileSync(`artwork/lenssync-on-${surface}.svg`, logo(585, 118,
      `<g transform="scale(.8125)">${mark}</g>
  <g transform="translate(122 14)" color="${color}">${word}</g>`));
  }

  function tile(scale, corner) {
    const inset = 64 * (1 - scale);
    return logo(128, 128, `<rect width="128" height="128" rx="${corner}" fill="#090E1E"/>
  <g transform="translate(${inset} ${inset}) scale(${scale})">${mark}</g>`);
  }

  // Maskable icons keep the complete design inside the central 80% circle.
  const square = join(scratch, "square.svg");
  writeFileSync(square, tile(.72, 0));
  rasterize(square, 512, icons + "/maskable-512.png");
  rasterize(square, 192, icons + "/maskable-192.png");
  rasterize(square, 180, icons + "/apple-touch-icon.png");
  for (const size of [192, 512]) {
    rasterize(icons + "/lenssync.svg", size, `${icons}/icon-${size}.png`);
  }
  makeIco(icons + "/favicon.ico", [16, 32, 48]);
  makeIco("desktop/LensSync.ico", [16, 20, 24, 32, 40, 48, 64, 128, 256]);
  const app = join(scratch, "app.svg");
  writeFileSync(app, tile(.78, 28));
  const chunks = [];
  const variants = { 16:["icp4"], 32:["icp5","ic11"], 64:["icp6","ic12"],
    128:["ic07"], 256:["ic08","ic13"], 512:["ic09","ic14"], 1024:["ic10"] };
  for (const [size, types] of Object.entries(variants)) {
    const png = join(scratch, "app-" + size + ".png");
    rasterize(Number(size) <= 32 ? icons + "/favicon.svg" : app, size, png);
    for (const type of types) chunks.push(element(type, readFileSync(png)));
  }
  writeFileSync("desktop/LensSync.icns", element("icns", Buffer.concat(chunks)));
  cpSync(icons, "../frontend/public/icons", { recursive: true });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
