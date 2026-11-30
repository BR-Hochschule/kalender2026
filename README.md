# Betriebsratskalender 2026

Der öffentliche Adventkalender läuft auf GitHub Pages. Besucherinnen und Besucher brauchen kein Konto. Geöffnete Türchen bleiben im jeweiligen Browser gespeichert. Das Winterfoto, die Beleuchtung nach Tageszeit und der Schneefall funktionieren direkt im Browser.

Die Redaktion arbeitet im privaten GitHub-Repository. GitHub Actions stellt die fälligen privaten Türchen mit ihren Bildern bereit. Geplante Läufe sind am 1. bis 24. Dezember um 00:07 und 00:37 Uhr Wiener Ortszeit (`Europe/Vienna`). Ein Lauf kann sich bei GitHub verzögern. Private Texte, Links und Bilder gelangen frühestens am jeweiligen Dezembertag in die öffentliche Ausgabe.

## Freigabe im Dezember

Der öffentliche Kalender startet am 1. Dezember 2026. Er markiert das verfügbare Türchen des jeweiligen Tages. Freigegebene Türchen aus den Vortagen bleiben zugänglich. Unbefüllte Türchen und Entwürfe bleiben geschlossen.

Einträge aus dem privaten Inhaltsrepository haben Vorrang. Für Türchen 1 liegt der bereits veröffentlichte Begrüßungstext mit Sway-Link auch in `public-content/tuerchen.json` vor. Inhalte, die erst am jeweiligen Dezembertag sichtbar sein sollen, gehören in das private Inhaltsrepository.

Bereits öffentliche Inhalte aus `public-content/` kannst du vorab prüfen. Stelle dafür mit dem Browserwerkzeug das JavaScript-Datum auf den gewünschten Dezembertag und lade den Kalender neu.

Ohne konfiguriertes privates Repository verwendet GitHub für Türchen 3 das zeitgebunden verschlüsselte Paket in `scheduled-content/03.tle`. Der [Zeitdienst drand](https://github.com/drand/tlock) gibt den Schlüssel am 3. Dezember ab Mitternacht in Wien frei. Der nächste Veröffentlichungslauf übernimmt den Text, den Link und das Bild in den Kalender. Für die Bearbeitung und Vorschau liegt das Original in `private-content/`. Auf Linux x86-64 lässt sich das Paket vor dem Freigabedatum mit `python3 scripts/scheduled-content.py seal 3` neu erzeugen. Das Skript verwendet den Eintrag in `tuerchen.json` und das nummerierte WebP-Bild in `bilder/`.

Schneefall und Tagesbeleuchtung starten beim Laden. Die Beleuchtung wechselt auch bei offenem Kalender automatisch. Mit dem Schneeflocken-Symbol im Kalender lässt sich der Schneefall anhalten und wieder einschalten. Bei reduzierter Bewegung fallen weniger Flocken und sie bewegen sich langsamer.

## Einmalige Einrichtung auf GitHub

1. Unter eurem GitHub-Konto ein separates **privates** Repository anlegen, etwa `BR-Hochschule/kalender2026-inhalte`. Die entpackte Inhaltsvorlage dort hochladen. `tuerchen.json` liegt direkt im Repository und enthält die Texte und Links aller Türchen. Bilder kommen in den Ordner `bilder/`.
2. Einen **Fine-grained personal access token** für genau das private Inhaltsrepository erstellen. Unter **Repository permissions → Contents** genügt **Read-only**. Als **Resource owner** das Konto wählen, zu dem das Inhaltsrepository gehört. [GitHub-Anleitung für Zugriffstoken](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token)
3. Im öffentlichen Repository `kalender2026` unter **Settings → Secrets and variables → Actions** den Token als Repository-Secret `CONTENT_READ_TOKEN` hinterlegen. Unter **Variables** die Repository-Variable `CONTENT_REPOSITORY` mit `BR-Hochschule/kalender2026-inhalte` anlegen. Bei einem anderen Namen entsprechend `Konto/Repository` eintragen. [Actions-Einstellungen öffnen](https://github.com/BR-Hochschule/kalender2026/settings/secrets/actions)
4. Im öffentlichen Repository unter **Settings → Pages** die Quelle **GitHub Actions** auswählen. [Pages-Einstellungen öffnen](https://github.com/BR-Hochschule/kalender2026/settings/pages)
5. Unter **Actions → Adventkalender veröffentlichen → Run workflow** den ersten Lauf auf `main` starten. Bei erfolgreichem Lauf steht die Website unter [br-hochschule.github.io/kalender2026](https://br-hochschule.github.io/kalender2026/).

Änderungen am Kalendercode, die nach `main` hochgeladen werden, lösen sofort einen neuen Veröffentlichungs-Lauf aus.

## Türchen bearbeiten

Im privaten Repository `tuerchen.json` öffnen und über das Stiftsymbol bearbeiten. Die Nummer identifiziert das Türchen. `"6"` steht für den 6. Dezember:

```json
{
  "6": {
    "titel": "Ein Gruß zum Nikolaus",
    "text": "Wir wünschen euch einen schönen Nikolaustag!\n\nViel Spaß mit der heutigen Überraschung.",
    "bildbeschreibung": "Lebkuchen-Nikolaus auf einem roten Teller",
    "links": [
      { "titel": "Unser Keksrezept", "url": "https://example.org/keksrezept" }
    ],
    "freigeben": true
  }
}
```

- Bei `"freigeben": false` bleibt das Türchen ein Entwurf. Bei `true` ist es ab seinem Dezembertag für die Veröffentlichung vorgesehen.
- Weitere Türchen mit ihrer Nummer von `"1"` bis `"24"` ergänzen. Fehlende Nummern bleiben geschlossen.
- Für mehrzeilige Texte in der Datei `\n` verwenden. Ohne Links `"links": []` verwenden.
- Die Änderung mit **Commit changes** speichern. Falls ein bereits fälliges Türchen sofort aktualisiert werden soll, im öffentlichen Repository den Workflow erneut starten. Fehlerhafte Dateien meldet der Workflow mit der betroffenen Türchennummer. Bis zum nächsten erfolgreichen Lauf bleibt die letzte Veröffentlichung online.

Beim Wechsel von einzelnen Dateien im Ordner `tueren/` die vorhandenen Einträge gesammelt in `tuerchen.json` übernehmen. Sobald die gemeinsame Datei vorliegt, gelten ihre Einträge für alle Tage. Bis dahin verwendet der Kalender die Einzeldateien.

### Bilder direkt auf GitHub hochladen

Im privaten Inhaltsrepository den Ordner `bilder/` öffnen und **Add file → Upload files** wählen. Der Dateiname ordnet das Foto zu. `1.png` gehört zu Türchen 1, `6.jpg` zu Türchen 6 und `24.webp` zu Türchen 24. Unterstützt werden PNG, JPG, JPEG und WebP bis 8 MiB. Namen mit führender Null wie `01.jpg` funktionieren ebenfalls.

Das Foto erscheint bei der nächsten Veröffentlichung in seinem Türchen, sobald dessen Dezembertag erreicht ist und der Eintrag freigegeben wurde. In `bildbeschreibung` lässt sich ein Alternativtext für das Foto hinterlegen. Wenn bereits ein fester Dateiname im Feld `bild` steht, hat er Vorrang. Bei mehreren nummerierten Bildern sucht der Kalender zuerst ohne führende Null und dann in der Reihenfolge PNG, JPG, JPEG und WebP.

Die Anleitung im privaten Inhalts-Paket beschreibt auch den optionalen automatischen Start der Veröffentlichung bei Änderungen in `bilder/` oder `tuerchen.json`.

## Lokal prüfen

Die Veröffentlichungsdateien liegen nach dem Build in `dist/`. Dazu genügt Node.js ab Version 24.

```sh
npm run test:pages
npm run build:pages
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Anschließend [lokalen Pages-Build ansehen](http://127.0.0.1:4173/). Für einen lokalen Advent-Build verwendet `ADVENT_CONTENT_DIR=private-content npm run build:pages` den entpackten privaten Inhaltsordner und prüft das aktuelle Datum. `dist/` wird bei jedem Build neu erstellt.

### Echte Inhalte vor Dezember testen

`tuerchen.json` und den Ordner `bilder/` nach `private-content/` legen. Die folgende Vorschau liest deine tatsächlichen Texte, Links und Bilder und öffnet die vorbereiteten Türchen mit `"freigeben": true` schon vor ihrem Dezembertag. Sie verwendet den lokalen Ordner `private-content/vorschau/`.

```sh
npm run build:inhaltsvorschau
python3 -m http.server 4188 --bind 127.0.0.1 --directory private-content/vorschau
```

Anschließend die [lokale Inhaltsvorschau öffnen](http://127.0.0.1:4188/). Nach Änderungen an `tuerchen.json` oder `bilder/` den Build-Befehl erneut ausführen und neu laden.

Der lokale Node-Server mit Verwaltung lässt sich weiterhin mit `npm run preview` starten. Sein zufällig erzeugtes Verwaltungspasswort liegt in `data/ADMIN-ZUGANG.txt`. Der Node-Server und die SQLite-Datenbank sind von der Pages-Veröffentlichung getrennt.
