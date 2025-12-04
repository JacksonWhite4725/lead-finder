/**
 * Lead Finder - Main Entry Point
 *
 * Find new businesses without websites.
 * Free, ToS-compliant lead generation.
 *
 * @example
 * // Quick usage
 * import { quickPull, quickExport } from './index.js';
 *
 * // Pull leads from Colorado
 * const results = await quickPull({ state: 'CO', city: 'Denver' });
 *
 * // Export to CSV
 * await quickExport({ withoutWebsiteOnly: true });
 *
 * @example
 * // Advanced usage with LeadFinder class
 * import { LeadFinder } from './index.js';
 *
 * const finder = new LeadFinder();
 *
 * // Pull by category (requires Yelp API key)
 * await finder.pullByCategory('restaurants', 'Denver, CO');
 *
 * // Get stats
 * const stats = finder.getStats();
 */

// Core
export { LeadFinder, quickPull, quickExport } from './leadFinder.js';

// Data Sources
export {
  fetchColoradoBusinesses,
  searchColoradoByName,
  getColoradoBusinessesByCity
} from './sources/colorado.js';

export {
  getFloridaFTPInfo,
  parseFloridaDataFile
} from './sources/florida.js';

export {
  searchYelpBusinesses,
  getAllYelpResults,
  getTargetCategories
} from './sources/yelp.js';

export {
  fetchNewYorkBusinesses,
  fetchConnecticutBusinesses,
  fetchOregonBusinesses,
  fetchDCBusinesses,
  fetchAllDataGovBusinesses
} from './sources/datagov.js';

// Utilities
export {
  checkWebsite,
  checkMultipleWebsites,
  enrichLeadsWithWebsiteCheck,
  filterLeadsWithoutWebsites
} from './utils/websiteChecker.js';

export {
  initDatabase,
  getDatabase,
  upsertLead,
  bulkInsertLeads,
  getLeads,
  getLeadsWithoutWebsites,
  getLeadStats
} from './utils/database.js';

export {
  exportToCSV,
  exportByState,
  exportByCity,
  exportNewLeads,
  getExportHistory
} from './utils/exporter.js';

// Default export
import { LeadFinder } from './leadFinder.js';
export default LeadFinder;
