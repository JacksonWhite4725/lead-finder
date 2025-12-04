# Lead Finder

**Find new businesses without websites** - A free, ToS-compliant lead generation tool for web developers and agencies.

## Features

- **100% Free** - Uses only free APIs and public data sources
- **ToS Compliant** - No scraping of Google Maps or other restricted sources
- **Multiple Data Sources** - State registries, Data.gov, Yelp Fusion API
- **Website Detection** - Automatically checks if businesses have websites
- **Scheduled Pulls** - Automatic 7am and 8pm daily pulls
- **CSV Export** - Export leads for easy import into your CRM
- **Deduplication** - SQLite database prevents duplicate leads

## Data Sources

### State Business Registries (Free, Public Record)
| State | API | Update Frequency |
|-------|-----|------------------|
| Colorado | Socrata API | Regular |
| New York | Data.gov | Regular |
| Connecticut | Socrata API | Nightly |
| Oregon | Socrata API | Monthly |
| Washington DC | Open Data | Regular |
| Florida | FTP Download | Daily |

### Yelp Fusion API (Free Tier)
- 5,000 free API calls per day
- Search by business category and location
- Filter for smaller businesses likely needing websites

## Quick Start

```bash
# 1. Clone or download this project
cd lead-finder

# 2. Install dependencies
npm install

# 3. Run setup
npm run setup

# 4. (Optional) Add Yelp API key to .env
# Get free key at: https://www.yelp.com/developers/v3/manage_app

# 5. Pull your first leads
npm run pull

# 6. Start the scheduler for automatic pulls
npm run scheduler
```

## CLI Commands

### Pull Leads
```bash
# Pull from all sources (Colorado default)
node src/cli.js pull

# Pull from specific state
node src/cli.js pull --state NY

# Pull from specific city
node src/cli.js pull --state CO --city Denver

# Pull specific category (requires Yelp API key)
node src/cli.js pull --category restaurants --state CO

# Pull and export immediately
node src/cli.js pull --state CO --export
```

### Export Leads
```bash
# Export all leads without websites
node src/cli.js export

# Export by state
node src/cli.js export --state CO

# Export by city
node src/cli.js export --state CO --city Denver

# Export all leads (including those with websites)
node src/cli.js export --all

# Export only new leads (not previously exported)
node src/cli.js export --new-only
```

### Other Commands
```bash
# View statistics
node src/cli.js stats

# List leads
node src/cli.js list --state CO --limit 50

# View available business categories
node src/cli.js categories

# View data sources
node src/cli.js sources

# View export history
node src/cli.js exports
```

## Scheduled Pulls

The scheduler runs automatic pulls at 7am and 8pm daily:

```bash
# Start the scheduler (runs continuously)
npm run scheduler

# Or use PM2 for production
pm2 start src/scheduler.js --name lead-finder

# Or add to crontab for one-time runs
# Edit with: crontab -e
0 7,20 * * * cd /path/to/lead-finder && node src/scheduler.js --once
```

## Configuration

Edit `.env` to customize:

```env
# Yelp API Key (optional but recommended)
YELP_API_KEY=your_key_here

# Default search state
DEFAULT_STATE=CO

# Schedule times (cron format)
MORNING_SCHEDULE=0 7 * * *
EVENING_SCHEDULE=0 20 * * *

# File paths
EXPORT_DIR=./exports
DATABASE_PATH=./data/leads.db
```

## Programmatic Usage

```javascript
import { LeadFinder, quickPull, quickExport } from './src/index.js';

// Quick usage
const results = await quickPull({ state: 'CO', city: 'Denver' });
await quickExport({ withoutWebsiteOnly: true });

// Advanced usage
const finder = new LeadFinder();

// Pull by category
await finder.pullByCategory('plumbers', 'Denver, CO');

// Get statistics
const stats = finder.getStats();
console.log(`Total leads: ${stats.total}`);
console.log(`Without website: ${stats.withoutWebsite}`);
```

## CSV Output Format

Exported CSV files include:

| Column | Description |
|--------|-------------|
| Business Name | Legal or trade name |
| Phone | Phone number (if available) |
| Email | Email address (if available) |
| Address | Street address |
| City | City name |
| State | State code |
| ZIP Code | Postal code |
| Category | Business type/category |
| Entity Type | LLC, Corporation, etc. |
| Date Registered | Business registration date |
| Source | Data source (colorado_sos, yelp, etc.) |
| Has Website | Yes/No |
| Found Date | When the lead was discovered |

## Getting a Free Yelp API Key

1. Go to https://www.yelp.com/developers/v3/manage_app
2. Sign in or create a Yelp account
3. Create a new app (any name/description)
4. Copy your API Key
5. Add to `.env`: `YELP_API_KEY=your_key_here`

The free tier includes 5,000 API calls per day - plenty for lead generation.

## Florida Bulk Data (FTP)

Florida provides daily bulk data via FTP:

```bash
# Connect via SFTP
sftp Public@sftp.floridados.gov
# Password: PubAccess1845!

# Download daily files
cd daily
ls -la
get filename.txt
```

## Legal & ToS Compliance

This tool uses only:
- **Public record data** from state business registries
- **Open government data** from Data.gov
- **Official APIs** (Yelp Fusion with proper attribution)
- **DNS/HTTP checks** for website existence (100% legal)

We do NOT scrape Google Maps, Google Search, or any other protected sources.

## Project Structure

```
lead-finder/
├── src/
│   ├── sources/          # Data source modules
│   │   ├── colorado.js   # Colorado SOS API
│   │   ├── florida.js    # Florida FTP info
│   │   ├── yelp.js       # Yelp Fusion API
│   │   └── datagov.js    # Data.gov sources
│   ├── utils/
│   │   ├── database.js   # SQLite operations
│   │   ├── exporter.js   # CSV export
│   │   └── websiteChecker.js  # Website detection
│   ├── cli.js            # Command-line interface
│   ├── scheduler.js      # Automatic scheduling
│   ├── leadFinder.js     # Core business logic
│   └── index.js          # Main exports
├── data/                 # SQLite database
├── exports/              # CSV exports
├── .env                  # Configuration
└── package.json
```

## License

MIT

---

*Powered by public data and free APIs. No Google ToS violations.*
