# Nachrichten-App einrichten (ca. 10 Minuten, kostenlos)

Die App zeigt Titel und Kurztexte aus den offiziellen RSS-Feeds, getrennt in zwei Bereiche:
- **Österreich:** ORF, Der Standard, Die Presse, Profil, Falter
- **International:** Tagesschau, Deutsche Welle, SRF News sowie die Auslandsmeldungen von ORF, Standard und Presse

Ganz oben stehen jeweils die **wichtigsten Themen**: Geschichten, über die mindestens drei
verschiedene Medien in den letzten 36 Stunden berichtet haben. Ein kostenloser GitHub-Server ruft die Feeds alle
30 Minuten ab und sammelt die Beiträge der letzten 14 Tage, damit die Suche auch ältere findet.
Mit einem Tipp auf einen Beitrag öffnet sich der ganze Artikel auf der Seite der Zeitung.

## 1. GitHub-Konto und Projekt anlegen
1. Auf https://github.com ein kostenloses Konto anlegen (falls noch keins vorhanden).
2. Oben rechts **+ → New repository**. Name z. B. `nachrichten`, **Public** auswählen, **Create repository**.

## 2. Dateien hochladen
1. Im neuen Repository auf **uploading an existing file** klicken.
2. Den Inhalt des entpackten Ordners hineinziehen: `site`, `scripts`, `package.json`, `.gitignore`, `ANLEITUNG.md`.
3. **Commit changes** klicken.
4. Der Ordner `.github` ist am Mac oft unsichtbar. Leg die Datei daher so an:
   **Add file → Create new file**, als Namen `.github/workflows/news.yml` eintippen,
   den Inhalt der Datei `news.yml` aus dem Ordner `.github/workflows` hineinkopieren und **Commit changes** klicken.

## 3. Veröffentlichung einschalten
1. **Settings → Pages**. Unter „Build and deployment“ bei **Source** die Option **GitHub Actions** wählen.
2. **Actions** → links **Nachrichten aktualisieren** → **Run workflow**. Nach ca. 1 Minute ist sie grün.
3. Die App ist jetzt unter `https://DEIN-NAME.github.io/nachrichten/` erreichbar.

## 4. Aufs iPhone legen
1. Die Adresse in **Safari** öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm** → **Hinzufügen**.
3. Die App öffnet sich jetzt wie eine normale App ohne Browserleiste.

## Gut zu wissen
- Wenn eine Zeitung oben als „nicht erreichbar“ angezeigt wird, hat sich vermutlich ihre Feed-Adresse
  geändert. Die Adressen stehen oben in `scripts/fetch-news.mjs` und lassen sich dort anpassen.
  Unter **Actions** siehst du bei jedem Lauf, welche Feeds funktioniert haben (✓) und welche nicht (✗).
- Quellen hinzufügen oder entfernen: Liste `SOURCES` oben in `scripts/fetch-news.mjs`
  und die gleichnamige Liste in `site/index.html`.
- GitHub pausiert geplante Abrufe, wenn ein Repository 60 Tage lang nicht verändert wurde.
  Dann reicht es, unter Actions einmal **Enable workflow** bzw. **Run workflow** zu klicken.
- Die Seite ist öffentlich erreichbar, enthält aber nur Überschriften und Links, nichts Privates.
