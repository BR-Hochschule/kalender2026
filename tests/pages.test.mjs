import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildPages, hasAdventStarted } from '../scripts/build-pages.mjs';

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'advent-pages-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const content = join(folder, 'private');
  const out = join(folder, 'pages');
  await mkdir(join(content, 'tueren'), { recursive: true });
  await mkdir(join(content, 'bilder'));
  const door = async (day, fields) => {
    await writeFile(join(content, 'tueren', `${day}.json`), JSON.stringify({
      titel: `Gruß ${day}`, text: `Text ${day}`, freigeben: true, ...fields,
    }));
  };
  const build = async (timestamp, options) => {
    await buildPages({ contentDir: content, out, now: new Date(timestamp), ...options });
    return JSON.parse(await readFile(join(out, 'calendar.json'), 'utf8'));
  };
  return { content, out, door, build };
}

test('bindet GoatCounter in die öffentliche Seite ein und hält die Inhaltsvorschau lokal', async t => {
  const { build, out } = await fixture(t);
  const timestamp = '2026-12-01T10:00:00+01:00';
  await build(timestamp);
  const published = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(published, /data-goatcounter="https:\/\/br-hcw\.goatcounter\.com\/count" async src="https:\/\/gc\.zgo\.at\/count\.js"/);

  await build(timestamp, { previewContent: true });
  const preview = await readFile(join(out, 'index.html'), 'utf8');
  assert.doesNotMatch(preview, /goatcounter|gc\.zgo\.at/);
});

test('veröffentlicht Text, Links und Bilder erst ab Mitternacht in Wien', async t => {
  const { content, out, door, build } = await fixture(t);
  const firstImage = await readFile(new URL('../public/assets/campus-advent-2026.webp', import.meta.url));
  await writeFile(join(content, 'bilder', '1.webp'), firstImage);
  await writeFile(join(content, 'bilder', '2.webp'), firstImage);
  await door('01', { bild: '1.webp', bildbeschreibung: 'Schneebedeckter Hof', links: [{ titel: 'Unser Link', url: 'https://example.com/infos' }] });
  await door('02', { bild: '2.webp', text: 'Ein späteres Geheimnis' });
  await door('03', { freigeben: false, text: 'Ein Entwurf' });
  await door('24', {});

  const before = await build('2026-11-30T22:59:59Z');
  assert.equal(before.timeZone, 'Europe/Vienna');
  assert.equal(before.doors.length, 24);
  assert.equal(before.doors.filter(door => door.available).length, 0);
  assert.deepEqual((await readdir(out)).sort(), ['assets', 'calendar.css', 'calendar.js', 'calendar.json', 'index.html']);
  assert.equal(before.preview, false);

  const published = await build('2026-11-30T23:00:00Z');
  const [first, second] = published.doors;
  assert.equal(first.content.title, 'Gruß 01');
  assert.equal(first.content.imageAlt, 'Schneebedeckter Hof');
  assert.deepEqual(first.content.links, [{ label: 'Unser Link', url: 'https://example.com/infos' }]);
  assert.match(first.content.imageUrl, /^\.\/media\/01-/);
  assert.deepEqual(await readFile(join(out, first.content.imageUrl)), firstImage);
  assert.deepEqual(second, { day: 2, available: false });
  assert.equal((await readdir(join(out, 'media'))).length, 1);
  assert.doesNotMatch(JSON.stringify(published), /späteres Geheimnis|Ein Entwurf/);
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /data-calendar-mode="pages"/);
  assert.match(html, /src="\.\/assets\/campus-advent-2026.webp"/);

  const secondBeforeMidnight = await build('2026-12-01T22:59:59Z');
  assert.deepEqual(secondBeforeMidnight.doors.filter(door => door.available).map(door => door.day), [1]);
  const secondAtMidnight = await build('2026-12-01T23:00:00Z');
  assert.deepEqual(secondAtMidnight.doors.filter(door => door.available).map(door => door.day), [1, 2]);

  const christmasBeforeMidnight = await build('2026-12-23T22:59:59Z');
  assert.deepEqual(christmasBeforeMidnight.doors[23], { day: 24, available: false });
  const christmas = await build('2026-12-23T23:00:00Z');
  assert.equal(christmas.doors[23].available, true);

  const after = await build('2027-01-01T00:00:00Z');
  assert.deepEqual(after.doors.filter(door => door.available).map(door => door.day), [1, 2, 24]);
  assert.equal(after.doors[1].content.text, 'Ein späteres Geheimnis');

  await build('2026-10-31T22:59:59Z');
  assert.ok(!(await readdir(out)).includes('media'));
});

test('hält den öffentlichen Kalender bis zum 1. Dezember geschlossen', async t => {
  const { build, content, door, out } = await fixture(t);
  await door('01', { text: 'Privater Dezembergruß' });
  await writeFile(join(content, 'tueren', '24.json'), 'noch in Arbeit');

  assert.equal(hasAdventStarted(new Date('2026-11-30T22:59:59Z')), false);
  assert.equal(hasAdventStarted(new Date('2026-11-30T23:00:00Z')), true);

  const november = await build('2026-11-30T22:59:59Z');
  assert.deepEqual(november.doors, Array.from({ length: 24 }, (_, i) => ({ day: i + 1, available: false })));
  assert.ok(!(await readdir(out)).includes('media'));

  const december = await build('2026-11-30T23:00:00Z');
  assert.equal(december.doors.filter(door => door.available).length, 1);
  assert.equal(december.doors[0].content.text, 'Privater Dezembergruß');
  assert.deepEqual(december.doors[23], { day: 24, available: false });
});

test('veröffentlicht Texte, Links und nummerierte Bilder aus der gemeinsamen JSON-Datei nach Datum', async t => {
  const { build, content, door, out } = await fixture(t);
  const photo = await readFile(new URL('../public/assets/campus-advent-2026.webp', import.meta.url));
  await writeFile(join(content, 'bilder', '1.webp'), photo);
  await writeFile(join(content, 'bilder', '2.webp'), photo);
  await door('01', { text: 'Frühere Fassung' });
  await door('04', { text: 'Alt-Eintrag für Tag 4' });
  const links = [{ titel: 'Intranet-Link', url: 'https://example.com/advent?tag=1&modus=lesen' }];
  await writeFile(join(content, 'tuerchen.json'), JSON.stringify({
    1: { titel: 'Willkommen', text: 'Erster Adventsgruß', links, bildbeschreibung: 'Verschneiter Campus', freigeben: true },
    2: { titel: 'Zweiter Tag', text: 'Geheimer zweiter Gruß', freigeben: true },
    3: { titel: 'Entwurf', text: 'Privater Entwurf', freigeben: false },
  }));

  const preview = await build('2026-11-30T22:59:59Z');
  assert.doesNotMatch(JSON.stringify(preview), /Erster Adventsgruß|modus=lesen/);
  assert.ok(!(await readdir(out)).includes('media'));

  const first = await build('2026-11-30T23:00:00Z');
  assert.equal(first.doors[0].content.text, 'Erster Adventsgruß');
  assert.equal(first.doors[0].content.imageAlt, 'Verschneiter Campus');
  assert.deepEqual(first.doors[0].content.links, [{ label: 'Intranet-Link', url: links[0].url }]);
  assert.match(first.doors[0].content.imageUrl, /^\.\/media\/01-/);
  assert.equal((await readdir(join(out, 'media'))).length, 1);
  assert.deepEqual(first.doors[1], { day: 2, available: false });
  assert.doesNotMatch(JSON.stringify(first), /Geheimer zweiter Gruß/);

  const fourth = await build('2026-12-04T12:00:00Z');
  assert.deepEqual(fourth.doors.filter(item => item.available).map(item => item.day), [1, 2]);
  assert.doesNotMatch(JSON.stringify(fourth), /Privater Entwurf|Alt-Eintrag für Tag 4/);
});

test('meldet ungültige gemeinsame JSON-Dateien ohne private Inhalte auszugeben', async t => {
  const { build, content } = await fixture(t);
  await writeFile(join(content, 'tuerchen.json'), 'ungültig mit privaten Angaben');
  const beforeAdvent = await build('2026-11-30T22:59:59Z');
  assert.equal(beforeAdvent.doors.some(door => door.available), false);
  await assert.rejects(build('2026-12-01T08:00:00Z'), /tuerchen\.json\. Die JSON-Datei konnte nicht gelesen werden/);
  await writeFile(join(content, 'tuerchen.json'), '{"25":{}}');
  await assert.rejects(build('2026-12-01T08:00:00Z'), /tuerchen\.json.*Türchennummern von 1 bis 24/);
});

test('zeigt private Türchen vor ihrem Datum in der lokalen Inhaltsvorschau', async t => {
  const { build, content, out } = await fixture(t);
  const photo = await readFile(new URL('../public/assets/campus-advent-2026.webp', import.meta.url));
  await writeFile(join(content, 'bilder', '1.webp'), photo);
  const url = 'https://example.com/echter-advent?tag=1';
  await writeFile(join(content, 'tuerchen.json'), JSON.stringify({
    1: { titel: 'Willkommen', text: 'Echter Adventsgruß', links: [{ titel: 'Weitere Infos', url }], freigeben: true },
    2: { titel: 'Entwurf', freigeben: false },
  }));

  const date = '2026-11-27T12:00:00Z';
  await buildPages({ contentDir: content, out, now: new Date(date), previewContent: true });
  const privatePreview = JSON.parse(await readFile(join(out, 'calendar.json'), 'utf8'));
  assert.equal(privatePreview.preview, true);
  assert.deepEqual(privatePreview.doors.filter(item => item.available).map(item => item.day), [1]);
  assert.equal(privatePreview.doors[0].content.text, 'Echter Adventsgruß');
  assert.equal(privatePreview.doors[0].content.links[0].url, url);
  assert.match(privatePreview.doors[0].content.imageUrl, /^\.\/media\/01-/);
  assert.ok(!(await readdir(out)).includes('tuerchen.json'));

  const publicPreview = await build(date);
  assert.equal(publicPreview.preview, false);
  assert.equal(publicPreview.doors.some(door => door.available), false);
  assert.doesNotMatch(JSON.stringify(publicPreview), /Echter Adventsgruß|echter-advent/);
  assert.ok(!(await readdir(out)).includes('media'));
});

test('stellt öffentliche Einträge für den Browsertest bereit und hält private Inhalte bis zu ihrem Datum zurück', async t => {
  const { build, content } = await fixture(t);
  const publicContentDir = join(content, 'public');
  await mkdir(publicContentDir);
  const url = 'https://example.com/begruessung?tag=1&modus=lesen';
  await writeFile(join(publicContentDir, 'tuerchen.json'), JSON.stringify({
    1: { titel: 'Willkommen', text: 'Öffentlicher Adventsgruß', links: [{ titel: 'Weitere Infos', url }], freigeben: true },
    2: { titel: 'Zweiter Adventsgruß', freigeben: true },
  }));
  await writeFile(join(content, 'tuerchen.json'), JSON.stringify({
    1: { titel: 'Privater Dezembergruß', freigeben: true },
    2: { titel: 'Späterer privater Gruß', freigeben: true },
  }));

  const november = await build('2026-11-30T22:59:59Z', { publicContentDir });
  assert.equal(november.doors.some(door => door.available), false);
  assert.equal(november.doors[0].content.text, 'Öffentlicher Adventsgruß');
  assert.deepEqual(november.doors[0].content.links, [{ label: 'Weitere Infos', url }]);
  assert.equal(november.doors[1].content.title, 'Zweiter Adventsgruß');
  assert.doesNotMatch(JSON.stringify(november), /Privater Dezembergruß|Späterer privater Gruß/);

  const december = await build('2026-11-30T23:00:00Z', { publicContentDir });
  assert.equal(december.doors[0].content.title, 'Privater Dezembergruß');
  assert.equal(december.doors[1].available, false);
  assert.equal(december.doors[1].content.title, 'Zweiter Adventsgruß');
  assert.doesNotMatch(JSON.stringify(december), /Späterer privater Gruß/);

  const withoutPrivateContent = await build('2026-11-30T23:00:00Z', { publicContentDir, contentDir: undefined });
  assert.equal(withoutPrivateContent.doors[0].content.text, 'Öffentlicher Adventsgruß');
  assert.deepEqual(withoutPrivateContent.doors[0].content.links, [{ label: 'Weitere Infos', url }]);
  assert.equal(withoutPrivateContent.doors[1].available, false);
});

test('verhindert das Kopieren von Bildpfaden außerhalb des privaten Bilderordners', async t => {
  const { content, door, build } = await fixture(t);
  await writeFile(join(content, 'geheim.png'), 'nicht veröffentlichen');
  await door('01', { bild: '../geheim.png' });
  await assert.rejects(build('2026-12-01T08:00:00Z'), /Türchen 01.*Dateinamen/);
  await symlink(join(content, 'geheim.png'), join(content, 'bilder', 'link.png'));
  await door('01', { bild: 'link.png' });
  await assert.rejects(build('2026-12-01T08:00:00Z'), /Türchen 01.*reguläre Datei/);
  await writeFile(join(content, 'bilder', 'falsch.png'), 'falsche Bildsignatur');
  await door('01', { bild: 'falsch.png' });
  await assert.rejects(build('2026-12-01T08:00:00Z'), /Türchen 01.*Bildformat/);
});

test('stellt Datumstest-Beiträge ausschließlich für den Browser-Datumstest bereit', async t => {
  const { build, content } = await fixture(t);
  const publicContentDir = join(content, 'public');
  await mkdir(publicContentDir);
  await writeFile(join(publicContentDir, 'tuerchen.json'), JSON.stringify({
    2: { titel: 'Öffentliche Leseprobe', text: 'Ein Beispielbeitrag', nurDatumstest: true, freigeben: true },
  }));
  const timestamp = '2026-12-02T00:00:00+01:00';
  const withExample = await build(timestamp, { publicContentDir });
  assert.equal(withExample.doors[1].testContent.text, 'Ein Beispielbeitrag');
  assert.equal(withExample.doors[1].available, false);
  assert.equal(Object.hasOwn(withExample.doors[1], 'content'), false);

  await writeFile(join(content, 'tuerchen.json'), JSON.stringify({
    2: { titel: 'Fälliger Beitrag', text: 'Inhalt des Tages', freigeben: true },
  }));
  const withRelease = await build(timestamp, { publicContentDir });
  assert.equal(withRelease.doors[1].content.text, 'Inhalt des Tages');
  assert.equal(withRelease.doors[1].available, true);
  assert.equal(Object.hasOwn(withRelease.doors[1], 'testContent'), false);
});

test('veröffentlicht weitere Bilder eines Türchens zusammen mit dem Hauptbild', async t => {
  const { build, content, door, out } = await fixture(t);
  const photo = await readFile(new URL('../public/assets/campus-advent-2026.webp', import.meta.url));
  await writeFile(join(content, 'bilder', '2.webp'), photo);
  await writeFile(join(content, 'bilder', '2-team.webp'), photo);
  await door('02', {
    bildbeschreibung: 'Hauptbild',
    weitereBilder: [{ datei: '2-team.webp', bildbeschreibung: 'Weitere Teamfotos' }],
  });

  const before = await build('2026-12-01T14:00:00+01:00');
  assert.deepEqual(before.doors[1], { day: 2, available: false });
  assert.ok(!(await readdir(out)).includes('media'));

  const released = await build('2026-12-02T00:00:00+01:00');
  const second = released.doors[1].content;
  assert.equal(second.imageAlt, 'Hauptbild');
  assert.deepEqual(second.gallery, [{ imageUrl: second.imageUrl, imageAlt: 'Weitere Teamfotos' }]);
  assert.deepEqual(await readFile(join(out, second.gallery[0].imageUrl)), photo);
  assert.equal((await readdir(join(out, 'media'))).length, 1);
});

test('ordnet nummerierte Bilder automatisch zu und übernimmt sie erst am Veröffentlichungstag', async t => {
  const { content, out, door, build } = await fixture(t);
  const webp = await readFile(new URL('../public/assets/campus-advent-2026.webp', import.meta.url));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/dJcAAAAASUVORK5CYII=', 'base64');
  await door('01', { bildbeschreibung: 'Bild für den ersten Dezember' });
  await door('02', { bild: '' });
  await door('03', { bild: 'fest.png' });
  await writeFile(join(content, 'bilder', '01.png'), png);
  await writeFile(join(content, 'bilder', '02.webp'), webp);
  await writeFile(join(content, 'bilder', '3.webp'), webp);
  await writeFile(join(content, 'bilder', 'fest.png'), png);

  const beforeAdvent = await build('2026-11-30T22:59:59Z');
  assert.deepEqual(beforeAdvent.doors[0], { day: 1, available: false });
  assert.ok(!(await readdir(out)).includes('media'));

  const first = await build('2026-11-30T23:00:00Z');
  assert.equal(first.doors[0].content.imageAlt, 'Bild für den ersten Dezember');
  assert.match(first.doors[0].content.imageUrl, /\.png$/);
  assert.deepEqual(await readdir(join(out, 'media')), [first.doors[0].content.imageUrl.split('/').pop()]);

  await writeFile(join(content, 'bilder', '1.WEBP'), webp);
  const second = await build('2026-12-02T12:00:00Z');
  assert.match(second.doors[0].content.imageUrl, /\.webp$/);
  assert.match(second.doors[1].content.imageUrl, /\.webp$/);
  assert.deepEqual(await readFile(join(out, second.doors[1].content.imageUrl)), webp);
  assert.deepEqual(second.doors[2], { day: 3, available: false });

  const third = await build('2026-12-03T12:00:00Z');
  assert.match(third.doors[2].content.imageUrl, /\.png$/);
  assert.deepEqual(await readFile(join(out, third.doors[2].content.imageUrl)), png);
});

test('verwirft nicht sichere Linkprotokolle und hält Entwürfe zurück', async t => {
  const { door, build } = await fixture(t);
  const links = [{ titel: 'Link', url: 'javascript:alert(1)' }];
  await door('01', { links });
  await assert.rejects(build('2026-12-01T08:00:00Z'), /Türchen 01.*HTTP/);
  await door('01', { links, freigeben: false });
  const data = await build('2026-12-01T08:00:00Z');
  assert.deepEqual(data.doors[0], { day: 1, available: false });
});
