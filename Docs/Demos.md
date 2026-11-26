# Öffentliche HTML-Demos

Jede Demo ist ohne Anmeldung unter `https://smartwerk-software.de/demos/<code>/` erreichbar. Der zufällig erzeugte Code besteht aus 32 Hexadezimalzeichen (128 Bit). Wer den Link kennt, kann ihn öffnen und weitergeben. Die Codes ersetzen keinen Zugriffsschutz.

Öffentliche Dateien liegen ausschließlich unter `demos/public/<code>/`. Titel, Kunde, URL und Zeitstempel stehen in `demos/registry.json`; diese Datei wird weder von Express noch von Nginx öffentlich ausgeliefert. Es gibt keine öffentliche Übersicht und keine Sitemap-/Navigationsverknüpfung. HTML-Dateien erhalten `noindex, nofollow`; die Route setzt zusätzlich `X-Robots-Tag`, `Referrer-Policy: no-referrer` und `Cache-Control: no-cache`. Die URLs dürfen nicht in robots.txt gesperrt werden, damit Suchmaschinen die noindex-Angabe lesen können.

## Neue Demo

```sh
npm run demo:import -- --source /absoluter/pfad/demo.html --title "Projektvorstellung" --customer "Beispielkunde"
```

Als Quelle ist auch ein fertig gebautes Verzeichnis mit `index.html` und relativen Assets möglich. Der Import akzeptiert nur Demo-/Medienformate; Dotfiles, Symlinks, Quellkarten und Paketmanifeste werden abgewiesen. Keine Projekt-, Backend- oder Zugangsdatenverzeichnisse importieren.

Der Befehl erzeugt einen neuen Code, importiert die Dateien und gibt die künftige URL aus. Anschließend die Demo im Browser prüfen und die betroffenen Dateien in der Website-Codebasis committen und pushen.

```sh
npm run demo:list
npm run demo:deploy -- CODE_AUS_DER_UEBERSICHT
```

Der Deploymentbefehl verwendet den vorhandenen SSH-Alias `smartwerk` (abweichend: `SMARTWERK_DEMO_SSH_HOST`), überträgt nur diese Demo, aktualisiert den internen Servereintrag und prüft die öffentliche URL. Er führt keinen globalen Git-Pull aus und verändert keine Website-/Marketingdateien.

## Bestehenden Link aktualisieren

```sh
npm run demo:import -- --source /absoluter/pfad/neuer-stand.html --title "Projektvorstellung" --code BESTEHENDER_CODE
npm run demo:deploy -- BESTEHENDER_CODE
```

Danach die geänderte HTML-Datei und die Übersicht committen. Bei Updates bleibt der Code gleich. Die Demo wird vollständig ersetzt; alte Assets werden nicht mitgeführt. Titel und Kunde dürfen nur intern verwendet werden und müssen keine Bestandteile der URL sein.

## Einmalige Nginx-Einrichtung

Die produktive Website wird durch Nginx direkt aus `/var/www/landingpage` ausgeliefert. Die vorhandene Catch-all-Regel liefert für unbekannte Pfade 404. Für Demos muss daher einmalig die gezielte Konfiguration aus `deploy/demos/nginx.conf` eingebunden werden.

1. `deploy/demos/activate.py` und `deploy/demos/nginx.conf` nach `/var/www/landingpage/deploy/demos/` übertragen.
2. Die erste Demo mit `npm run demo:deploy -- CODE` übertragen. Vor der Aktivierung meldet die abschließende URL-Prüfung erwartungsgemäß 404.
3. Auf dem Server den aktuellen SHA256 der Site-Konfiguration lesen und aktivieren:

```sh
sha256sum /etc/nginx/sites-available/smartwerk-software.de
sudo python3 /var/www/landingpage/deploy/demos/activate.py ERWARTETER_SHA256 DEMO_CODE
```

Der Aktivierungshelfer ergänzt ausschließlich einen Include in der vorhandenen Site. Er lässt Marketing, Testumgebung und bestehende Website-Regeln bestehen, sichert den vorherigen Stand, prüft `nginx -t`, lädt Nginx neu und kontrolliert die öffentliche Demo. Bei Fehlern stellt er Site und Include wieder her. Die Sicherung liegt unter `/var/backups/smartwerk-demos/`.

Für spätere vollständige Nginx-Konfigurationen enthält auch `deploy/marketing/nginx.conf` den Demo-Include. Vor Aktivierung dieser vollständigen Vorlage weiterhin deren eigenen Betriebsleitfaden beachten.

## Lokale Prüfung

`npm run test:demos` prüft Import, stabile Updates, Dateigrenzen und die HTTP-Auslieferung inklusive Headern und nicht öffentlichen Metadaten. `lib/demo-router.cjs` ist vor Helmet in `server.js` eingebunden, damit die eigenständigen Demos ihre eingebetteten Styles und Skripte ausführen können. Die bisherige CSP der Website bleibt bestehen.

Eine Demo deaktiviert ihr, indem ihr ihren öffentlichen Codeordner auf dem Server entfernt und den Eintrag sowie die Dateien im Repository löscht. Bereits heruntergeladene Kopien lassen sich dadurch nicht zurückrufen.

## Fidelus-Animation bearbeiten

Die Autorenquelle liegt unter `demos/sources/fidelus-consulting/animation.html`. Dort stehen Szenen, Texte, Zeitpunkte, Assistenten-Design und Abspielsteuerung. `system.css` und `system-snapshots.json` enthalten die beim ursprünglichen Build aus den echten Fidelus-Frontend-Komponenten erzeugten Systemansichten mit fiktiven Daten. Diese Ansichten können bei einer Produktänderung gezielt neu exportiert werden.

```sh
npm run demo:build:fidelus
npm run demo:deploy -- 6206f7424921145f03311160c878544d
```

Der Build benötigt ausschließlich Node.js und aktualisiert die registrierte Demo unter ihrem bestehenden Code. Autorenquelle und Systemvorlagen bleiben außerhalb des öffentlichen Verzeichnisses.

`npm run test:demo:fidelus` prüft in Google Chrome, dass die Tab-Leiste des dargestellten Systems den Assistenten in keiner überlappenden Szene verdeckt. Standardpfad ist Google Chrome unter macOS; alternativ `CHROME_BIN` setzen. Die Systemansicht ist dafür in einer eigenen CSS-Stapelebene eingeschlossen.
