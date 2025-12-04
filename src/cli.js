#!/usr/bin/env node

/**
 * Lead Finder CLI
 *
 * Command-line interface for manual lead pulls and exports
 *
 * Usage:
 *   npx lead-finder pull --state CO --city Denver
 *   npx lead-finder export --state CO --no-website
 *   npx lead-finder stats
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import dotenv from 'dotenv';
import { LeadFinder } from './leadFinder.js';
import { getLeadStats, getLeads, initDatabase, bulkInsertLeads } from './utils/database.js';
import { exportToCSV, getExportHistory } from './utils/exporter.js';
import { enrichBusinesses, getEnrichmentStatus } from './utils/enrichment.js';
import { getTargetCategories } from './sources/yelp.js';
import { getFloridaFTPInfo } from './sources/florida.js';
import { getAvailableDataSources } from './sources/datagov.js';

// Load environment variables
dotenv.config();

const program = new Command();

program
  .name('lead-finder')
  .description('Find new businesses without websites - Your free lead generation tool')
  .version('1.0.0');

// Pull command
program
  .command('pull')
  .description('Pull new leads from all sources')
  .option('-s, --state <state>', 'State code (e.g., CO, NY, FL)', 'CO')
  .option('-c, --city <city>', 'City name')
  .option('-t, --category <category>', 'Business category (e.g., restaurants, plumbers)')
  .option('-d, --days <days>', 'Days back to search', '30')
  .option('-l, --limit <limit>', 'Maximum leads to fetch', '200')
  .option('--no-website-check', 'Skip website existence check')
  .option('--export', 'Export results to CSV after pull')
  .action(async (options) => {
    const spinner = ora('Initializing...').start();

    try {
      const finder = new LeadFinder({
        checkWebsites: options.websiteCheck !== false
      });

      spinner.text = 'Pulling leads...';

      const results = await finder.pullAll({
        state: options.state,
        city: options.city,
        category: options.category,
        daysBack: parseInt(options.days),
        limit: parseInt(options.limit),
        onProgress: (msg) => {
          spinner.text = msg;
        }
      });

      spinner.succeed('Pull complete!');

      console.log('\n' + chalk.bold('Results:'));
      console.log(`  Total found: ${chalk.cyan(results.totalFound)}`);
      console.log(`  New leads: ${chalk.green(results.newLeads)}`);
      console.log(`  Without website: ${chalk.yellow(results.withoutWebsite)}`);

      if (Object.keys(results.sources).length > 0) {
        console.log('\n' + chalk.bold('By Source:'));
        for (const [source, count] of Object.entries(results.sources)) {
          console.log(`  ${source}: ${count}`);
        }
      }

      if (results.errors.length > 0) {
        console.log('\n' + chalk.red('Errors:'));
        results.errors.forEach(e => console.log(`  ${e.source}: ${e.error}`));
      }

      // Export if requested
      if (options.export) {
        spinner.start('Exporting to CSV...');
        const exportResult = await exportToCSV({
          filters: { state: options.state, city: options.city },
          withoutWebsiteOnly: true
        });
        spinner.succeed(`Exported to ${exportResult.filename}`);
      }

    } catch (error) {
      spinner.fail('Pull failed');
      console.error(chalk.red(error.message));
      process.exit(1);
    }
  });

// Export command
program
  .command('export')
  .description('Export leads to CSV')
  .option('-s, --state <state>', 'Filter by state')
  .option('-c, --city <city>', 'Filter by city')
  .option('-z, --zip <zip>', 'Filter by ZIP code')
  .option('--all', 'Export all leads (including those with websites)')
  .option('--new-only', 'Export only leads not previously exported')
  .option('-o, --output <filename>', 'Custom output filename')
  .action(async (options) => {
    const spinner = ora('Exporting...').start();

    try {
      await initDatabase();

      const filters = {};
      if (options.state) filters.state = options.state;
      if (options.city) filters.city = options.city;
      if (options.zip) filters.zipCode = options.zip;
      if (options.newOnly) filters.notExported = true;

      const result = await exportToCSV({
        filters,
        filename: options.output,
        withoutWebsiteOnly: !options.all
      });

      if (result.success) {
        spinner.succeed(`Exported ${result.count} leads to ${result.filename}`);
        console.log(`  Path: ${result.filePath}`);
      } else {
        spinner.warn(result.message);
      }

    } catch (error) {
      spinner.fail('Export failed');
      console.error(chalk.red(error.message));
      process.exit(1);
    }
  });

// Stats command
program
  .command('stats')
  .description('Show lead statistics')
  .action(async () => {
    try {
      await initDatabase();
      const stats = getLeadStats();

      console.log('\n' + chalk.bold.underline('Lead Statistics'));
      console.log(`\nTotal leads: ${chalk.cyan(stats.total)}`);
      console.log(`Without website: ${chalk.yellow(stats.withoutWebsite)}`);
      console.log(`Added this week: ${chalk.green(stats.lastWeek)}`);

      if (stats.byState.length > 0) {
        console.log('\n' + chalk.bold('By State:'));
        stats.byState.slice(0, 10).forEach(s => {
          console.log(`  ${s.state || 'Unknown'}: ${s.count}`);
        });
      }

      if (stats.bySource.length > 0) {
        console.log('\n' + chalk.bold('By Source:'));
        stats.bySource.forEach(s => {
          console.log(`  ${s.source}: ${s.count}`);
        });
      }

    } catch (error) {
      console.error(chalk.red(error.message));
      process.exit(1);
    }
  });

// List command
program
  .command('list')
  .description('List leads')
  .option('-s, --state <state>', 'Filter by state')
  .option('-c, --city <city>', 'Filter by city')
  .option('-l, --limit <limit>', 'Number of leads to show', '20')
  .option('--all', 'Include leads with websites')
  .action(async (options) => {
    try {
      await initDatabase();

      const filters = {
        limit: parseInt(options.limit)
      };
      if (options.state) filters.state = options.state;
      if (options.city) filters.city = options.city;
      if (!options.all) filters.withoutWebsite = true;

      const leads = getLeads(filters);

      if (leads.length === 0) {
        console.log(chalk.yellow('No leads found matching filters'));
        return;
      }

      console.log(`\n${chalk.bold('Leads')} (showing ${leads.length}):\n`);

      leads.forEach((lead, i) => {
        console.log(`${chalk.cyan(i + 1)}. ${chalk.bold(lead.name)}`);
        if (lead.address) console.log(`   ${lead.address}`);
        console.log(`   ${lead.city || ''}, ${lead.state || ''} ${lead.zip_code || ''}`);
        if (lead.phone) console.log(`   ${chalk.green('Phone:')} ${lead.phone}`);
        if (lead.category) console.log(`   ${chalk.blue('Category:')} ${lead.category}`);
        console.log(`   ${chalk.gray('Source:')} ${lead.source} | ${chalk.gray('Found:')} ${lead.created_at}`);
        console.log();
      });

    } catch (error) {
      console.error(chalk.red(error.message));
      process.exit(1);
    }
  });

// Categories command
program
  .command('categories')
  .description('List available business categories for Yelp search')
  .action(() => {
    const categories = getTargetCategories();

    console.log('\n' + chalk.bold.underline('Available Business Categories'));
    console.log(chalk.gray('(Use with: lead-finder pull --category <alias>)\n'));

    categories.forEach(cat => {
      console.log(`  ${chalk.cyan(cat.alias.padEnd(20))} ${cat.title}`);
    });
  });

// Sources command
program
  .command('sources')
  .description('List available data sources')
  .action(() => {
    console.log('\n' + chalk.bold.underline('Available Data Sources'));

    console.log('\n' + chalk.bold('State Registries (Free API):'));
    const datagov = getAvailableDataSources();
    datagov.forEach(s => {
      console.log(`  ${chalk.cyan(s.state.padEnd(4))} ${s.name}`);
    });
    console.log(`  ${chalk.cyan('CO'.padEnd(4))} Colorado Secretary of State`);

    console.log('\n' + chalk.bold('Florida (FTP Download):'));
    const ftpInfo = getFloridaFTPInfo();
    console.log(`  Host: ${ftpInfo.host}`);
    console.log(`  User: ${ftpInfo.username}`);
    console.log(`  Pass: ${ftpInfo.password}`);

    console.log('\n' + chalk.bold('Yelp Fusion API:'));
    if (process.env.YELP_API_KEY) {
      console.log(`  ${chalk.green('Configured')} - 5,000 calls/day`);
    } else {
      console.log(`  ${chalk.yellow('Not configured')} - Add YELP_API_KEY to .env`);
      console.log(`  Get free key: https://www.yelp.com/developers/v3/manage_app`);
    }
  });

// Enrich command
program
  .command('enrich')
  .description('Enrich leads with phone numbers and emails')
  .option('-s, --state <state>', 'Filter by state')
  .option('-c, --city <city>', 'Filter by city')
  .option('-l, --limit <limit>', 'Number of leads to enrich', '50')
  .option('--export', 'Export enriched leads to CSV after')
  .action(async (options) => {
    const spinner = ora('Initializing...').start();

    try {
      await initDatabase();

      // Check enrichment sources
      const status = getEnrichmentStatus();
      const configured = Object.entries(status).filter(([k, v]) => v.configured);

      if (configured.length === 0) {
        spinner.fail('No enrichment sources configured');
        console.log('\n' + chalk.bold('To enable contact enrichment, add API keys to .env:'));
        console.log(`  ${chalk.cyan('YELP_API_KEY')}           - Get at: https://www.yelp.com/developers/`);
        console.log(`  ${chalk.cyan('GOOGLE_PLACES_API_KEY')}  - Get at: https://console.cloud.google.com/`);
        console.log(`  ${chalk.cyan('FOURSQUARE_API_KEY')}     - Get at: https://foursquare.com/developers/`);
        console.log('\n' + chalk.gray('OpenStreetMap is always available (no key needed) but has limited coverage.'));
        return;
      }

      spinner.text = 'Finding leads to enrich...';

      // Get leads without phone numbers
      const filters = {
        limit: parseInt(options.limit),
        withoutWebsite: true
      };
      if (options.state) filters.state = options.state;
      if (options.city) filters.city = options.city;

      let leads = getLeads(filters);

      // Filter to only those without phone numbers
      leads = leads.filter(l => !l.phone);

      if (leads.length === 0) {
        spinner.warn('No leads found that need enrichment');
        return;
      }

      spinner.succeed(`Found ${leads.length} leads to enrich`);
      console.log('\n' + chalk.bold('Using sources:'));
      configured.forEach(([name, info]) => {
        console.log(`  ${chalk.green('✓')} ${name} ${chalk.gray(`(${info.freeLimit})`)}`);
      });
      console.log();

      spinner.start('Enriching leads with contact info...');

      // Transform DB format to enrichment format
      const businessesToEnrich = leads.map(l => ({
        id: l.id,
        name: l.name,
        address: l.address,
        city: l.city,
        state: l.state,
        zipCode: l.zip_code,
        phone: l.phone,
        email: l.email,
        website: l.website,
        source: l.source,
        externalId: l.external_id
      }));

      let enrichedCount = 0;
      const enriched = await enrichBusinesses(businessesToEnrich, {
        onProgress: (current, total, success) => {
          enrichedCount = success;
          spinner.text = `Enriching: ${current}/${total} (${success} found phone numbers)`;
        }
      });

      spinner.succeed(`Enrichment complete! Found contact info for ${enrichedCount}/${leads.length} leads`);

      // Update database with enriched data
      if (enrichedCount > 0) {
        spinner.start('Saving enriched data...');

        const db = await import('./utils/database.js');
        const dbInstance = await db.getDatabase();

        for (const lead of enriched) {
          if (lead.enriched && lead.phone) {
            // Update the lead in database
            dbInstance.run(`
              UPDATE leads SET
                phone = '${lead.phone.replace(/'/g, "''")}',
                email = ${lead.email ? `'${lead.email.replace(/'/g, "''")}'` : 'NULL'},
                website = ${lead.website ? `'${lead.website.replace(/'/g, "''")}'` : 'NULL'},
                updated_at = CURRENT_TIMESTAMP
              WHERE id = ${lead.id}
            `);
          }
        }

        // Save the database to disk
        const data = dbInstance.export();
        const fs = await import('fs');
        const path = await import('path');
        const dbPath = process.env.DATABASE_PATH || './data/leads.db';
        fs.writeFileSync(dbPath, Buffer.from(data));

        spinner.succeed('Database updated with contact info');
      }

      // Show sample of enriched leads
      const withPhone = enriched.filter(l => l.phone);
      if (withPhone.length > 0) {
        console.log('\n' + chalk.bold('Sample enriched leads:'));
        withPhone.slice(0, 5).forEach(lead => {
          console.log(`  ${chalk.cyan(lead.name)}`);
          console.log(`    ${chalk.green('Phone:')} ${lead.phone}`);
          if (lead.email) console.log(`    ${chalk.green('Email:')} ${lead.email}`);
          console.log(`    ${chalk.gray('Source:')} ${lead.enrichmentSource}`);
          console.log();
        });
      }

      // Export if requested
      if (options.export && enrichedCount > 0) {
        spinner.start('Exporting enriched leads...');
        const exportResult = await exportToCSV({
          filters: { state: options.state, city: options.city },
          withoutWebsiteOnly: true
        });
        if (exportResult.success) {
          spinner.succeed(`Exported to ${exportResult.filename}`);
        }
      }

    } catch (error) {
      spinner.fail('Enrichment failed');
      console.error(chalk.red(error.message));
      process.exit(1);
    }
  });

// Enrichment status command
program
  .command('enrich-status')
  .description('Show enrichment API configuration status')
  .action(() => {
    console.log('\n' + chalk.bold.underline('Contact Enrichment Sources'));
    console.log(chalk.gray('These APIs provide phone numbers and emails for your leads\n'));

    const status = getEnrichmentStatus();

    for (const [name, info] of Object.entries(status)) {
      const icon = info.configured ? chalk.green('✓') : chalk.yellow('○');
      const statusText = info.configured ? chalk.green('Configured') : chalk.yellow('Not configured');

      console.log(`${icon} ${chalk.bold(name.toUpperCase())}`);
      console.log(`    Status: ${statusText}`);
      console.log(`    Free limit: ${info.freeLimit}`);
      if (info.signupUrl && !info.configured) {
        console.log(`    Sign up: ${chalk.blue(info.signupUrl)}`);
      }
      if (info.note) {
        console.log(`    Note: ${chalk.gray(info.note)}`);
      }
      console.log();
    }

    const configured = Object.values(status).filter(s => s.configured).length;
    if (configured === 0) {
      console.log(chalk.yellow('No enrichment APIs configured. Add keys to .env file:'));
      console.log(chalk.cyan('  YELP_API_KEY=your_key'));
      console.log(chalk.cyan('  GOOGLE_PLACES_API_KEY=your_key'));
      console.log(chalk.cyan('  FOURSQUARE_API_KEY=your_key'));
    } else {
      console.log(chalk.green(`${configured} enrichment source(s) ready!`));
      console.log(`Run ${chalk.cyan('lead-finder enrich')} to add contact info to your leads.`);
    }
  });

// Exports history command
program
  .command('exports')
  .description('List previous exports')
  .action(() => {
    try {
      const history = getExportHistory();

      if (history.length === 0) {
        console.log(chalk.yellow('No exports yet'));
        return;
      }

      console.log('\n' + chalk.bold.underline('Export History'));
      console.log();

      history.forEach(exp => {
        const sizeKB = (exp.size / 1024).toFixed(1);
        console.log(`  ${chalk.cyan(exp.filename)}`);
        console.log(`    Size: ${sizeKB} KB | Created: ${exp.createdAt.toLocaleString()}`);
      });

    } catch (error) {
      console.error(chalk.red(error.message));
    }
  });

// Setup command
program
  .command('setup')
  .description('Interactive setup wizard')
  .action(async () => {
    console.log('\n' + chalk.bold.underline('Lead Finder Setup'));
    console.log();

    // Check for .env file
    const fs = await import('fs');
    const path = await import('path');
    const envPath = path.join(process.cwd(), '.env');

    if (!fs.existsSync(envPath)) {
      console.log(chalk.yellow('No .env file found. Creating from template...'));

      const examplePath = path.join(process.cwd(), '.env.example');
      if (fs.existsSync(examplePath)) {
        fs.copyFileSync(examplePath, envPath);
        console.log(chalk.green('.env file created!'));
      }
    }

    console.log('\n' + chalk.bold('Configuration:'));
    console.log(`  Database: ${process.env.DATABASE_PATH || './data/leads.db'}`);
    console.log(`  Exports: ${process.env.EXPORT_DIR || './exports'}`);

    console.log('\n' + chalk.bold('Yelp API:'));
    if (process.env.YELP_API_KEY) {
      console.log(`  ${chalk.green('Configured')}`);
    } else {
      console.log(`  ${chalk.yellow('Not configured')}`);
      console.log(`  To enable Yelp search:`);
      console.log(`  1. Go to: https://www.yelp.com/developers/v3/manage_app`);
      console.log(`  2. Create a free app and get your API key`);
      console.log(`  3. Add to .env: YELP_API_KEY=your_key_here`);
    }

    // Initialize database
    console.log('\n' + chalk.bold('Database:'));
    try {
      await initDatabase();
      console.log(`  ${chalk.green('Ready')}`);
    } catch (error) {
      console.log(`  ${chalk.red('Error:')} ${error.message}`);
    }

    console.log('\n' + chalk.bold('Quick Start:'));
    console.log(`  ${chalk.cyan('npm run pull')}     - Pull leads from all sources`);
    console.log(`  ${chalk.cyan('npm run scheduler')} - Start automatic 7am/8pm pulls`);
    console.log();
  });

program.parse();
