/**
 * Lead Finder Core
 *
 * Main business logic for finding and processing leads
 */

import { fetchColoradoBusinesses, getColoradoBusinessesByCity } from './sources/colorado.js';
import { fetchAllDataGovBusinesses, fetchNewYorkBusinesses, fetchConnecticutBusinesses, fetchOregonBusinesses } from './sources/datagov.js';
// NOTE: Yelp is only used for phone enrichment, not lead discovery (established businesses have websites)
import { getTargetCategories } from './sources/yelp.js';
import { enrichLeadsWithWebsiteCheck, filterLeadsWithoutWebsites } from './utils/websiteChecker.js';
import { initDatabase, bulkInsertLeads, getLeadStats, recordSearch } from './utils/database.js';
import { exportToCSV } from './utils/exporter.js';

/**
 * Main lead finder class
 */
export class LeadFinder {
  constructor(options = {}) {
    this.options = {
      checkWebsites: true,
      concurrency: 10,
      ...options
    };

    this._dbInitialized = false;
  }

  /**
   * Ensure database is initialized
   */
  async _ensureDb() {
    if (!this._dbInitialized) {
      await initDatabase();
      this._dbInitialized = true;
    }
  }

  /**
   * Pull leads from all configured sources
   * @param {Object} options - Pull options
   * @returns {Promise<Object>} Pull results
   */
  async pullAll(options = {}) {
    await this._ensureDb();

    const {
      state = 'CO',
      city = null,
      category = null,
      daysBack = 30,
      limit = 200,
      checkWebsites = this.options.checkWebsites,
      onProgress = null
    } = options;

    const results = {
      sources: {},
      totalFound: 0,
      newLeads: 0,
      withoutWebsite: 0,
      errors: []
    };

    const allLeads = [];

    // 1. State Registry Sources
    if (onProgress) onProgress('Fetching from state registries...');

    try {
      // Colorado
      if (state === 'CO' || !state) {
        const coLeads = await fetchColoradoBusinesses({ daysBack, city, limit });
        results.sources.colorado = coLeads.length;
        allLeads.push(...coLeads);
      }

      // Data.gov sources
      const datagovLeads = await fetchAllDataGovBusinesses({ daysBack, limit: Math.floor(limit / 4) });
      results.sources.datagov = datagovLeads.length;
      allLeads.push(...datagovLeads);

    } catch (error) {
      results.errors.push({ source: 'registries', error: error.message });
    }

    // NOTE: Yelp is NOT used for discovery - it returns established businesses with websites
    // Yelp is only used for phone number enrichment (see enrichment.js)

    results.totalFound = allLeads.length;

    // 3. Check for websites
    let processedLeads = allLeads;
    if (checkWebsites && allLeads.length > 0) {
      if (onProgress) onProgress(`Checking websites for ${allLeads.length} leads...`);

      processedLeads = await enrichLeadsWithWebsiteCheck(allLeads, {
        concurrency: this.options.concurrency,
        onProgress: (current, total) => {
          if (onProgress) onProgress(`Checking websites: ${current}/${total}`);
        }
      });

      // Filter to only those without websites
      const noWebsiteLeads = filterLeadsWithoutWebsites(processedLeads);
      results.withoutWebsite = noWebsiteLeads.length;

      // Store all leads but mark website status
      processedLeads = processedLeads;
    }

    // 4. Store in database
    if (onProgress) onProgress('Saving to database...');
    const insertResult = bulkInsertLeads(processedLeads);
    results.newLeads = insertResult.inserted;

    // Record the search
    recordSearch('pull_all', options, results.totalFound, results.newLeads);

    return results;
  }

  /**
   * Pull leads from a specific state
   * @param {string} state - State code
   * @param {Object} options - Additional options
   * @returns {Promise<Object>} Pull results
   */
  async pullByState(state, options = {}) {
    return this.pullAll({ ...options, state });
  }

  /**
   * Pull leads from a specific city
   * @param {string} city - City name
   * @param {string} state - State code
   * @param {Object} options - Additional options
   * @returns {Promise<Object>} Pull results
   */
  async pullByCity(city, state = 'CO', options = {}) {
    return this.pullAll({ ...options, city, state });
  }

  /**
   * Pull leads by business category
   * @param {string} category - Business category
   * @param {string} location - Location string
   * @param {Object} options - Additional options
   * @returns {Promise<Object>} Pull results
   */
  async pullByCategory(category, location, options = {}) {
    await this._ensureDb();

    if (!process.env.YELP_API_KEY) {
      throw new Error('Yelp API key required for category search');
    }

    const results = {
      category,
      location,
      totalFound: 0,
      newLeads: 0,
      withoutWebsite: 0
    };

    const yelpResults = await getAllYelpResults({
      term: category,
      location,
      limit: options.limit || 200
    }, options.limit || 200);

    results.totalFound = yelpResults.length;

    // Check websites
    let processedLeads = yelpResults;
    if (this.options.checkWebsites) {
      processedLeads = await enrichLeadsWithWebsiteCheck(yelpResults, {
        concurrency: this.options.concurrency
      });
      results.withoutWebsite = filterLeadsWithoutWebsites(processedLeads).length;
    }

    // Store
    const insertResult = bulkInsertLeads(processedLeads);
    results.newLeads = insertResult.inserted;

    recordSearch('pull_category', { category, location, ...options }, results.totalFound, results.newLeads);

    return results;
  }

  /**
   * Export leads to CSV
   * @param {Object} options - Export options
   * @returns {Promise<Object>} Export result
   */
  async export(options = {}) {
    return exportToCSV(options);
  }

  /**
   * Get current statistics
   * @returns {Promise<Object>} Lead statistics
   */
  async getStats() {
    await this._ensureDb();
    return getLeadStats();
  }

  /**
   * Get available business categories (from Yelp)
   * @returns {Array<Object>} Categories
   */
  getCategories() {
    return getTargetCategories();
  }
}

/**
 * Quick pull function for simple usage
 * @param {Object} options - Pull options
 * @returns {Promise<Object>} Results
 */
export async function quickPull(options = {}) {
  const finder = new LeadFinder();
  return finder.pullAll(options);
}

/**
 * Quick export function
 * @param {Object} options - Export options
 * @returns {Promise<Object>} Export result
 */
export async function quickExport(options = {}) {
  const finder = new LeadFinder();
  return finder.export(options);
}

export default LeadFinder;
