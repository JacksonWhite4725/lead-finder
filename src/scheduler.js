#!/usr/bin/env node

/**
 * Lead Finder Scheduler
 *
 * Runs automatic lead pulls at 7am and 8pm daily
 *
 * Usage:
 *   node src/scheduler.js
 *   npm run scheduler
 *
 * To run as a background service:
 *   pm2 start src/scheduler.js --name lead-finder
 *
 * Or add to crontab:
 *   0 7,20 * * * cd /path/to/lead-finder && node src/scheduler.js --once
 */

import cron from 'node-cron';
import chalk from 'chalk';
import dotenv from 'dotenv';
import { LeadFinder } from './leadFinder.js';
import { exportToCSV } from './utils/exporter.js';
import { getLeadStats } from './utils/database.js';

// Load environment variables
dotenv.config();

// Configuration
const MORNING_SCHEDULE = process.env.MORNING_SCHEDULE || '0 7 * * *';   // 7:00 AM
const EVENING_SCHEDULE = process.env.EVENING_SCHEDULE || '0 20 * * *';  // 8:00 PM
const DEFAULT_STATE = process.env.DEFAULT_STATE || 'CO';

/**
 * Log with timestamp
 */
function log(message, type = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = {
    info: chalk.blue('[INFO]'),
    success: chalk.green('[SUCCESS]'),
    error: chalk.red('[ERROR]'),
    warn: chalk.yellow('[WARN]')
  }[type] || chalk.gray('[LOG]');

  console.log(`${chalk.gray(timestamp)} ${prefix} ${message}`);
}

/**
 * Run a scheduled pull
 */
async function runScheduledPull(pullType = 'scheduled') {
  log(`Starting ${pullType} pull...`, 'info');

  const finder = new LeadFinder();

  try {
    // Pull from all sources
    const results = await finder.pullAll({
      state: DEFAULT_STATE,
      daysBack: 7, // More recent for scheduled pulls
      limit: 300,
      onProgress: (msg) => log(msg, 'info')
    });

    log(`Pull complete: ${results.totalFound} found, ${results.newLeads} new`, 'success');

    // Auto-export if we have new leads
    if (results.newLeads > 0) {
      const exportResult = await exportToCSV({
        filters: { state: DEFAULT_STATE },
        withoutWebsiteOnly: true
      });

      if (exportResult.success) {
        log(`Exported ${exportResult.count} leads to ${exportResult.filename}`, 'success');
      }
    }

    // Log stats
    const stats = getLeadStats();
    log(`Database: ${stats.total} total, ${stats.withoutWebsite} without website`, 'info');

    return results;

  } catch (error) {
    log(`Pull failed: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Start the scheduler
 */
function startScheduler() {
  log('Lead Finder Scheduler starting...', 'info');
  log(`Morning schedule: ${MORNING_SCHEDULE} (7:00 AM)`, 'info');
  log(`Evening schedule: ${EVENING_SCHEDULE} (8:00 PM)`, 'info');
  log(`Default state: ${DEFAULT_STATE}`, 'info');

  // Validate cron expressions
  if (!cron.validate(MORNING_SCHEDULE)) {
    log(`Invalid morning schedule: ${MORNING_SCHEDULE}`, 'error');
    process.exit(1);
  }

  if (!cron.validate(EVENING_SCHEDULE)) {
    log(`Invalid evening schedule: ${EVENING_SCHEDULE}`, 'error');
    process.exit(1);
  }

  // Morning pull (7am)
  cron.schedule(MORNING_SCHEDULE, async () => {
    log('Morning pull triggered', 'info');
    try {
      await runScheduledPull('morning');
    } catch (error) {
      log(`Morning pull error: ${error.message}`, 'error');
    }
  }, {
    timezone: 'America/Denver' // Adjust to your timezone
  });

  // Evening pull (8pm)
  cron.schedule(EVENING_SCHEDULE, async () => {
    log('Evening pull triggered', 'info');
    try {
      await runScheduledPull('evening');
    } catch (error) {
      log(`Evening pull error: ${error.message}`, 'error');
    }
  }, {
    timezone: 'America/Denver' // Adjust to your timezone
  });

  log('Scheduler running. Press Ctrl+C to stop.', 'success');

  // Keep process alive
  process.on('SIGINT', () => {
    log('Scheduler stopped', 'warn');
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    log('Scheduler terminated', 'warn');
    process.exit(0);
  });
}

/**
 * Run once and exit (for crontab usage)
 */
async function runOnce() {
  log('Running one-time pull...', 'info');

  try {
    await runScheduledPull('manual');
    log('One-time pull complete', 'success');
    process.exit(0);
  } catch (error) {
    log(`One-time pull failed: ${error.message}`, 'error');
    process.exit(1);
  }
}

// Parse command line arguments
const args = process.argv.slice(2);

if (args.includes('--once') || args.includes('-o')) {
  // Run once mode (for crontab)
  runOnce();
} else if (args.includes('--test') || args.includes('-t')) {
  // Test mode - run immediately then continue scheduling
  log('Test mode: Running immediate pull...', 'warn');
  runScheduledPull('test').then(() => {
    startScheduler();
  }).catch((error) => {
    log(`Test pull failed: ${error.message}`, 'error');
    startScheduler();
  });
} else {
  // Normal scheduler mode
  startScheduler();
}
