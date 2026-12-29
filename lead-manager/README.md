# MapLead Manager (Laravel)

Import the Excel/CSV files exported by the **MapLead** Chrome extension and manage those leads in a Laravel web app: pipeline statuses, tags, notes, follow-ups, filters, bulk actions and re-export.

Built with Laravel 13, Blade, plain CSS/JS (no npm build step) and PhpSpreadsheet for reading/writing `.xlsx` files. Database defaults to SQLite, so it runs with zero setup.

---

## Quick start

The project is already installed locally (`vendor/`, `.env`, app key and the SQLite database).

```bash
cd lead-manager
php artisan serve
```

Open <http://localhost:8000> and sign in:

| Email | Password |
|---|---|
| `admin@maplead.test` | `password` |

These come from the `MAPLEAD_ADMIN_*` values in `.env` (created by the seeder). Change them before any shared/production use.

### Fresh install

```bash
cd lead-manager
composer install
copy .env.example .env        # Windows (use cp on macOS/Linux)
php artisan key:generate
php artisan migrate --seed
php artisan serve
```

**Requirements:** PHP 8.3+ with `pdo_sqlite` (or `pdo_mysql` / `pdo_pgsql`), `zip`, `gd`, `mbstring`, `fileinfo`, `xml`. Node.js is **not** required.

`php artisan migrate --seed` creates the admin user and three starter tags. To try the app without your own export, open **Import Excel** and download one of the sample files (`resources/samples/sample-leads.xlsx` / `.csv`). To reset a development database back to the empty seeded state:

```bash
php artisan migrate:fresh --seed
```

> ⚠️ `migrate:fresh` deletes all leads, imports, notes and tags in the database.

---

## Importing MapLead Excel / CSV files

1. In the extension dashboard, click **Export Excel** (or **CSV**).
2. In this app go to **Import Excel**, choose the file and click **Import leads**.
3. The result summary and full history appear under **Import history** (added / updated / unchanged / failed, with row-level issues).

You can also import from the command line:

```bash
php artisan leads:import "C:\path\to\maplead-restaurants-dhanmondi-20261229-1115.xlsx"
php artisan leads:import leads.csv --overwrite
```

### What the importer understands

- `.xlsx` files from MapLead: it reads the **Leads** sheet (falls back to the active sheet) and finds the header row even if it is not row 1. The **Summary** sheet is ignored.
- `.csv` files from MapLead (UTF-8 with BOM; encoding and delimiter are auto-detected).
- Columns: `Company Name`, `Category`, `Phone`, `Email(s)`, `Website`, `Description`, `Address`, `Rating`, `Reviews`, `Google Maps`, `Social Profiles`, `Business Status`, `Latitude`, `Longitude`, `Place ID`, `Source`, `Searched Category`, `Searched Location`, `Collected At`, `Logo URL`. Unknown columns (including the app's own `Status` / `Tags` / `Notes` export columns) are ignored, so round-trip re-imports work.
- **Hyperlinks are preserved**: the Website column only shows the domain in Excel, so the importer reads the cell hyperlink to get the full URL. Google Maps links are read from the cell hyperlink too, and are generated from the Place ID when missing (converting `0x…:0x…` feature IDs to `?cid=` links like the extension).
- Multi-line emails and `Facebook: … / X / Twitter: …` social profile lines (or `; `-separated in CSV), Excel date serials for **Collected At**, and coordinates/ratings/reviews.
- Embedded logo images inside the workbook are not extracted; the **Logo URL** is stored and displayed with a monogram fallback when the image cannot be loaded.

### Deduplication & merge rules

Leads are matched against existing records on import, manual add and edit, so duplicates are merged or blocked:

1. **Place ID** (case-insensitive) always matches.
2. **Loose name + phone** match: names ignore punctuation, `&` and common legal suffixes (`Ltd`, `Inc`, `LLC`, …); phones compare the last 10 digits so `+1 416-653-5914`, `1 416 653 5914` and `416-653-5914` all match.
3. **Loose name + address** match: names as above and addresses ignore punctuation/case, so a missing phone or slightly different formatting still matches.

Two records with the same brand name and phone but *different non-empty addresses* are treated as separate branches (allowed), not duplicates. A manual lead without a Place ID is upgraded when an import supplies one. The existing 90-lead database was scanned with these rules and contains **0 duplicate pairs** (the 11 "No website" leads included); `Medical & Dental` (Vaughan) and `Medical Dental` (Ajax) are different Place IDs and addresses, so they stay separate.

- **Default mode (safe merge):** existing leads only get blank fields filled; new emails and social profiles are merged in. Already up-to-date rows count as **Unchanged**.
- **Overwrite mode** (`--overwrite` or the checkbox on the import page): non-empty values from the file replace existing fields.
- **Management data is never touched by imports**: status, contacted via, star, tags, notes, follow-up date and last-contacted time always stay as you set them.

Each import is saved in **Import history** with its filename, who imported it, counts and error details. Failed files (wrong format, missing `Company Name` header, etc.) are recorded as failed imports with the reason.

---

## Managing leads

- **Dark mode by default** – the whole app (login, dashboard, leads, imports, tags, Extension Sync) uses a black dark theme with neutral charcoal surfaces and green accents; click the sun/moon button in the top bar to switch to light mode. The choice is saved in the browser (`localStorage`). Soft/hard refresh once after upgrading to load the new stylesheet.
- **Dashboard** – totals, email/website/phone coverage, pipeline breakdown, follow-ups due today or overdue, top categories/locations, recent leads and imports.
- **Leads** – full-text search (name, category, phone, email, address, description, website, Place ID, search metadata) plus quick tabs (Has email, Has website, No website, Has phone, Starred, Follow-up due) and filters for status, contacted via (WhatsApp, Email, Instagram, Other, or not contacted yet), manual WhatsApp status (Has WhatsApp / No WhatsApp / Not checked), category, searched location, source, tag, follow-up window, sorting and page size. **Status, Contacted via and WhatsApp status update inline** (with a toast) without reloading the page. **Click any row to highlight it**, and **hold Ctrl (⌘ on Mac) + click any text or phone number in the table to copy it** — a toast confirms what was copied (website links copy the full URL). The most recently clicked or copied row stays highlighted (remembered across reloads in `localStorage`).
- **Bulk actions** – select rows to change status, set/clear contacted via, star/unstar, add/remove a tag, delete, or **export only the selected leads**. Leaving nothing selected exports the whole filtered result set.
- **Lead page** – full business details, clickable email/website/Google Maps/social links, source & location facts, timeline notes, status quick-change, contacted via quick-change, follow-up date, tags, and quick actions.
- **WhatsApp on phone click** – clicking any phone number (Leads table, Dashboard recent leads, lead page) opens official **WhatsApp Web** (`https://web.whatsapp.com/send?phone=<number>&text=…`) in a new tab with a prefilled message, e.g. *“Hello Smiles On Eglinton, I came across your business on Google Maps…”*. Using WhatsApp Web directly avoids `wa.me` handing off to a *WhatsApp Beta* app installed/registered on Windows. Numbers without a country code get the default one; local `0…` numbers and `00…` international prefixes are normalized. Change the message, country code or link target in `.env` (see Configuration); Ctrl+click still copies the plain phone number.
- **Pipeline statuses** – New → Contacted → Qualified → Converted / Lost. Moving a lead beyond New stamps *Last contacted* the first time.
- **Contacted via** – track the outreach channel separately with **WhatsApp**, **Email**, **Instagram** or **Other** (optional). Change it inline from the Leads table dropdown, in bulk, on the lead page or in the add/edit form; setting a channel also stamps *Last contacted* the first time.
- **WhatsApp status** – every lead defaults to **No WhatsApp**; click the toggle button beside the phone number in the Leads table to switch between **No WhatsApp** and **WhatsApp ✓** (has WhatsApp), inline without reloading. Also available in bulk, on the lead page, in the add/edit form and as a filter.
- **Automatic WhatsApp check** – with a [WAValidator](https://wavalidator.com/api-docs/) API key, click **Check WhatsApp** on the Leads page. It checks every unchecked lead with a phone number in batches (or only the selected rows when checkboxes are ticked), updates `No WhatsApp` / `WhatsApp ✓` automatically, remembers `whatsapp_checked_at` so already-checked leads are skipped next time, and retries politely if WAValidator rate-limits. Each checked number costs 1 WAValidator credit (duplicate numbers are checked once). Configure `MAPLEAD_WAVALIDATOR_API_KEY` in `.env`; without it the button shows a setup message.
- **Manual add/edit** – create or edit any field; website/URLs are validated and normalized, emails parsed one per line, socials sanitized.
- **Tags** – create/rename/recolour/delete on the **Tags** page, or type a new/existing tag directly on a lead page. Deleting a tag never deletes leads.
- **Export** – Excel (`.xlsx`) or CSV for the current filter or selection. The workbook keeps MapLead's original 23 columns (hyperlinks, formatting, frozen header, auto-filter) and appends `Status`, `Contacted Via`, `WhatsApp`, `Tags`, `Follow Up`, `Starred`, `Notes`. Exports can be re-imported into MapLead Manager (or opened in Excel).

---

## Showing all leads together in the Chrome extension

The MapLead extension (v1.1.0+) can read every lead from this app and merge them into its **Results** list alongside leads collected in the browser, so both sources appear in one combined list (and one Excel export).

1. Copy the **Lead Manager URL** and **Sync token** from the **Extension Sync** page in this app (sidebar → Extension Sync).
2. Open the extension dashboard → **Laravel Lead Manager → Show all leads together** card → paste both values → click **Sync leads**.
3. The extension auto-syncs every time its dashboard opens. Leads are matched by Place ID or name + phone + address; nothing is duplicated.
4. Use **Rows per page → All** in the Results footer to list every lead on a single page.

How it works:

- `GET /api/leads` (read-only) returns all leads as JSON in the extension's own lead shape. It requires `Authorization: Bearer <MAPLEAD_SYNC_TOKEN>`. `GET /api/ping` is available for connection tests. Missing/wrong tokens get `401`, and an empty `MAPLEAD_SYNC_TOKEN` disables the API entirely.
- The extension only reads from this app — editing/removing a lead in the extension does not change Laravel data (removing a synced lead locally only hides it until the next sync). Leads added, imported, edited, tagged or moved in this app appear on the next sync.
- Run the app at a URL the browser can reach (default `http://localhost:8000`; use a LAN IP/domain or `php artisan serve --host=0.0.0.0` when Chrome runs on another machine). CORS for `api/*` is enabled by default.
- `MAPLEAD_SYNC_TOKEN` lives in `.env` (a random value is pre-generated in the local `.env`, empty in `.env.example`). Rotate it by editing `.env`, running `php artisan config:clear`, and updating the token in the extension.

---

## Configuration

All standard Laravel settings live in `.env`.

| Variable | Purpose |
|---|---|
| `APP_TIMEZONE` | Local timezone for dates, follow-ups and exports (set to `Asia/Dhaka` in this setup). |
| `MAPLEAD_ADMIN_NAME` / `MAPLEAD_ADMIN_EMAIL` / `MAPLEAD_ADMIN_PASSWORD` | Admin login created by `DatabaseSeeder`. |
| `MAPLEAD_SYNC_TOKEN` | Bearer token the Chrome extension uses to read leads from `/api/leads`. Leave empty to disable the sync API. |
| `MAPLEAD_WHATSAPP_COUNTRY_CODE` | Country code added to local phone numbers starting with `0` (default `880` for Bangladesh). Numbers with `+`, `00`, or an existing country code are used as-is. |
| `MAPLEAD_WHATSAPP_MESSAGE` | Prefilled WhatsApp text for phone clicks. Placeholders: `{name}`, `{category}`, `{location}`. Set it to empty to open WhatsApp without any text. |
| `MAPLEAD_WHATSAPP_TARGET` | Where phone clicks open: `web` (default) = official WhatsApp Web link; `app` = `whatsapp://send?phone=…` (installed desktop app — Windows uses whichever app is set as the `whatsapp` handler, so pick official WhatsApp there if WhatsApp Beta is installed); `wa_me` = `https://wa.me/…` redirect. |
| `MAPLEAD_WAVALIDATOR_API_KEY` | API key for automatic WhatsApp number checking via WAValidator (1 credit per checked number). Leave empty to disable the **Check WhatsApp** button with a setup message. |
| `MAPLEAD_WAVALIDATOR_BASE_URL` / `MAPLEAD_WAVALIDATOR_BATCH_SIZE` | Optional overrides for the checker endpoint (default `https://wavalidator.com/api/v1`) and batch size (1–100, default 100). |
| `DB_CONNECTION` | `sqlite` by default. Switch to `mysql`/`pgsql`/`mariadb` and set the usual `DB_*` values if preferred; then run `php artisan migrate --seed`. |

- **Authentication** is a simple session login for the seeded admin; public registration is intentionally disabled. Create additional users with `php artisan tinker` or by extending the seeder.
- Upload limit for imports is 20 MB.
- No `npm install`/`npm run build` is needed — styles and scripts are served from `public/css/app.css` and `public/js/app.js`.

---

## Tests

```bash
php artisan test            # 77 tests, 696 assertions (SQLite in-memory, offline)
php artisan test --filter=LeadImportTest
```

Coverage includes: importing the real extension-generated `.xlsx`/`.csv` fixtures (hyperlinks, dates, socials, CID maps links), merge vs overwrite, management-state preservation, Place ID upgrade of manual leads, loose duplicate matching (name punctuation, phone formatting, missing Place ID, branch separation on manual add/import/edit), failed imports, upload validation, auth/login throttling, lead CRUD/filters/bulk actions/notes/tags, tag management, exports (structure, CSV escaping, filters, selection), an Excel export → re-import round trip, WhatsApp click-to-chat links (number normalization, message placeholders, phone links on all pages), and the extension sync API (token auth, lead payload shape, CORS preflight, Extension Sync page). Unit tests cover the normalizer/dedupe helpers ported from the extension.

---

## Project map

```
app/
  Enums/LeadStatus.php              Pipeline status enum (new, contacted, qualified, converted, lost)
  Enums/ContactMethod.php           Contacted-via enum (whatsapp, email, instagram, other)
  Enums/WhatsAppStatus.php          Manual WhatsApp availability enum (yes, no)
  Models/Lead.php, Tag.php, LeadNote.php, Import.php
  Services/LeadImportService.php    PhpSpreadsheet reader + dedupe/merge engine
  Services/LeadExporter.php         MapLead-compatible .xlsx and CSV writer
  Support/LeadNormalizer.php        URL/email/social/dedupe normalization ported from the extension
  Http/Controllers/                 Dashboard, Lead, Import, Tag, Extension, Auth\Login
  Http/Controllers/Api/SyncLeadController.php   GET /api/leads + /api/ping for the extension
  Http/Middleware/AuthenticateSyncToken.php     Bearer-token check for the sync API
  Http/Requests/                    LeadRequest, LoginRequest
  Console/Commands/ImportLeadsCommand.php   php artisan leads:import
database/
  migrations/                       imports, leads (incl. contact_method), tags, lead_tag, lead_notes
  factories/, seeders/              Factories for tests; admin + starter tags seeder
resources/
  views/                            Blade layout, dashboard, leads, imports, tags, extension, auth
  samples/                          Sample MapLead .xlsx/.csv exports (downloadable in-app)
routes/web.php, routes/api.php
public/css/app.css, public/js/app.js
tests/Feature, tests/Unit, tests/Fixtures/
```

The extension itself stays in the parent folder (`src/`, `extension/`). This Laravel app lives entirely in `lead-manager/`.
