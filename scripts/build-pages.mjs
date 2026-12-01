import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageMime } from '../image-type.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const year = 2026;
const timeZone = 'Europe/Vienna';
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const publicFiles = [
  'calendar.css',
  'calendar.js',
  'assets/campus-advent-2026.webp',
  'assets/stern.svg',
  'assets/instrument-serif.woff2',
  'assets/instrument-serif-italic.woff2',
  'assets/instrument-serif-OFL.txt',
];
const maxImageSize = 8 * 1024 * 1024;
const maxDoorSize = 128 * 1024;
const imageTypes = new Map([['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp']]);

function dateKey(date) {
  const parts = Object.fromEntries(dateFormat.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function hasAdventStarted(now = new Date()) {
  return dateKey(now) >= `${year}-12-01`;
}

async function regularFile(directory, name) {
  try {
    // A Git symlink in the editorial repository must never enter the public output.
    const directoryInfo = await lstat(directory);
    if (!directoryInfo.isDirectory()) throw new Error('Der Inhaltsordner muss ein Verzeichnis sein.');
    const path = join(directory, name);
    const info = await lstat(path);
    if (!info.isFile()) throw new Error('Erwartet wird eine reguläre Datei.');
    return { path, size: info.size };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function readJson(directory, name, maxSize) {
  const file = await regularFile(directory, name);
  if (!file) return undefined;
  if (file.size > maxSize) throw new Error('Die JSON-Datei ist zu groß.');
  try { return JSON.parse(await readFile(file.path, 'utf8')); }
  catch { throw new Error('Die JSON-Datei konnte nicht gelesen werden.'); }
}

async function readCalendarContent(contentDir) {
  try {
    const entries = await readJson(contentDir, 'tuerchen.json', 24 * maxDoorSize);
    if (entries === undefined) return undefined;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) ||
        Object.keys(entries).some(day => !/^(?:[1-9]|1[0-9]|2[0-4])$/.test(day))) {
      throw new Error('Erwartet wird ein JSON-Objekt mit Türchennummern von 1 bis 24.');
    }
    return entries;
  } catch (error) {
    const message = error.code ? 'Die Datei konnte nicht gelesen werden.' : error.message;
    throw new Error(`tuerchen.json. ${message}`);
  }
}

function cleanText(value, limit, label) {
  if (typeof value !== 'string' || value.length > limit) throw new Error(`${label} ist ungültig oder zu lang.`);
  return value.trim();
}

function readLinks(links = []) {
  if (!Array.isArray(links) || links.length > 10) throw new Error('Maximal zehn Links sind möglich.');
  return links.map(link => {
    const label = cleanText(link?.titel, 160, 'Linktitel');
    const url = URL.parse(cleanText(link?.url, 2048, 'Linkadresse'));
    if (!label || !url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Jeder Link braucht einen Titel und eine HTTP- oder HTTPS-Adresse.');
    }
    return { label, url: url.href };
  });
}

async function findNumberedImage(directory, day) {
  try {
    if (!(await lstat(directory)).isDirectory()) throw new Error('Der Inhaltsordner muss ein Verzeichnis sein.');
    const files = (await readdir(directory)).sort();
    const names = new Map(files.map(name => [name.toLowerCase(), name]));
    for (const number of [String(Number(day)), day]) {
      for (const extension of imageTypes.keys()) {
        const name = names.get(number + extension);
        if (name) return name;
      }
    }
    return '';
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

async function readImage(contentDir, day, value = '') {
  const directory = join(contentDir, 'bilder');
  const name = cleanText(value, 180, 'Bilddatei') || await findNumberedImage(directory, day);
  if (!name) return null;
  const extension = extname(name).toLowerCase();
  const mime = imageTypes.get(extension);
  if (name !== basename(name) || /[\\\x00-\x1f]/.test(name) || !mime) {
    throw new Error('Als Bild bitte einen Dateinamen mit JPG, PNG oder WebP angeben.');
  }
  const file = await regularFile(directory, name);
  if (!file || !file.size || file.size > maxImageSize) {
    throw new Error('Das Bild fehlt oder liegt außerhalb der erlaubten Größe von 8 MiB.');
  }
  const bytes = await readFile(file.path);
  if (imageMime(bytes) !== mime) throw new Error('Das Bildformat passt nicht zur Dateiendung.');
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  return { path: `media/${day}-${digest}${extension}`, bytes };
}

async function readDoor(contentDir, day, number, entries) {
  try {
    const entry = entries === undefined
      ? await readJson(join(contentDir, 'tueren'), `${number}.json`, maxDoorSize)
      : entries[day];
    if (entry === undefined) return undefined;
    if (!entry || typeof entry.freigeben !== 'boolean') throw new Error('Das Feld „freigeben“ muss true oder false sein.');
    if (!entry.freigeben) return null;
    const title = cleanText(entry.titel, 160, 'Titel');
    if (!title) throw new Error('Bitte einen Titel eintragen.');
    const text = cleanText(entry.text ?? '', 20_000, 'Text');
    const links = readLinks(entry.links);
    const image = await readImage(contentDir, number, entry.bild);
    const imageAlt = image ? cleanText(entry.bildbeschreibung ?? '', 300, 'Bildbeschreibung') : '';
    const moreImages = entry.weitereBilder ?? [];
    if (!Array.isArray(moreImages)) throw new Error('Weitere Bilder müssen als Liste angegeben werden.');
    const gallery = [];
    const images = image ? [image] : [];
    for (const photo of moreImages) {
      const name = cleanText(photo?.datei, 180, 'Bilddatei');
      if (!name) throw new Error('Jedes weitere Bild braucht einen Dateinamen.');
      const file = await readImage(contentDir, number, name);
      const alt = cleanText(photo.bildbeschreibung ?? '', 300, 'Bildbeschreibung');
      images.push(file);
      gallery.push({ imageUrl: `./${file.path}`, imageAlt: alt });
    }
    const content = { day, title, text, links, imageAlt, imageUrl: image ? `./${image.path}` : '' };
    if (gallery.length) content.gallery = gallery;
    return { content, images };
  } catch (error) {
    // The public Actions log needs the door number and the problem, not its content.
    const message = error.code ? 'Eine Datei konnte nicht gelesen werden.' : error.message;
    throw new Error(`Türchen ${number}. ${message}`);
  }
}

export async function buildPages({
  contentDir,
  publicContentDir,
  now = new Date(),
  previewContent = false,
  out = join(root, previewContent ? 'private-content/vorschau' : 'dist'),
} = {}) {
  const today = dateKey(now);
  const adventStarted = today >= `${year}-12-01`;
  const entries = contentDir && (previewContent || adventStarted) ? await readCalendarContent(contentDir) : undefined;
  const publicEntries = publicContentDir && !previewContent
    ? await readCalendarContent(publicContentDir) : undefined;
  const doors = [];
  const images = new Map();
  for (let day = 1; day <= 24; day++) {
    const number = String(day).padStart(2, '0');
    const due = previewContent || today >= `${year}-12-${number}`;
    let released = contentDir && due ? await readDoor(contentDir, day, number, entries) : undefined;
    let testOnly = false;
    if (released === undefined && publicEntries) {
      released = await readDoor(publicContentDir, day, number, publicEntries);
      testOnly = publicEntries[day]?.nurDatumstest === true;
    }
    if (released) {
      for (const image of released.images) images.set(image.path, image.bytes);
      // Only content from the public repository can reach this branch before its release date.
      doors.push(testOnly
        ? { day, available: false, testContent: released.content }
        : { day, available: due, content: released.content });
    } else {
      doors.push({ day, available: false });
    }
  }

  const source = join(root, 'public');
  const analytics = previewContent ? '' : '  <script data-goatcounter="https://br-hcw.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n';
  const html = (await readFile(join(source, 'index.html'), 'utf8'))
    .replace('<body>', '<body data-calendar-mode="pages">')
    .replace('</head>', `${analytics}</head>`);

  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, 'assets'), { recursive: true });
  await Promise.all(publicFiles.map(name => copyFile(join(source, name), join(out, name))));
  await writeFile(join(out, 'index.html'), html);
  await writeFile(join(out, 'calendar.json'), JSON.stringify({ year, timeZone, preview: previewContent, doors }));
  if (images.size) await mkdir(join(out, 'media'));
  await Promise.all(Array.from(images, ([path, bytes]) => writeFile(join(out, path), bytes)));
  return doors.filter(door => door.available).length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const previewContent = process.argv.includes('--inhaltsvorschau');
    const contentDir = process.env.ADVENT_CONTENT_DIR ?? (previewContent ? join(root, 'private-content') : undefined);
    const count = await buildPages({
      contentDir,
      publicContentDir: join(root, 'public-content'),
      previewContent,
    });
    console.log(previewContent
      ? `Die lokale Inhaltsvorschau liegt in private-content/vorschau/. ${count} Türchen sind verfügbar.`
      : `GitHub Pages liegt in dist/. ${count} Türchen sind veröffentlicht.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
