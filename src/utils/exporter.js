/**
 * CSV Export Utility
 *
 * Exports leads to CSV format with various filtering options
 */

import { createObjectCsvWriter } from 'csv-writer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getLeads, getLeadsWithoutWebsites, markAsExported, recordExport } from './database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Get export directory path
 * @returns {string} Export directory path
 */
function getExportDir() {
  const exportDir = process.env.EXPORT_DIR || path.join(__dirname, '../../exports');
  if (!fs.existsSync(exportDir)) {
    fs.mkdirSync(exportDir, { recursive: true });
  }
  return exportDir;
}

/**
 * Generate a unique filename for export
 * @param {string} prefix - Filename prefix
 * @param {Object} filters - Filters used (for filename context)
 * @returns {string} Generated filename
 */
function generateFilename(prefix = 'leads', filters = {}) {
  const date = new Date();
  const dateStr = date.toISOString().split('T')[0];
  const timeStr = date.toTimeString().split(' ')[0].replace(/:/g, '-');

  let suffix = '';
  if (filters.state) suffix += `_${filters.state}`;
  if (filters.city) suffix += `_${filters.city.replace(/\s+/g, '-')}`;
  if (filters.withoutWebsite) suffix += '_no-website';

  return `${prefix}${suffix}_${dateStr}_${timeStr}.csv`;
}

/**
 * Export leads to CSV
 * @param {Object} options - Export options
 * @param {Object} options.filters - Lead filters
 * @param {string} options.filename - Custom filename (optional)
 * @param {boolean} options.markExported - Mark leads as exported (default: true)
 * @param {boolean} options.withoutWebsiteOnly - Only export leads without websites
 * @returns {Promise<Object>} Export result
 */
export async function exportToCSV(options = {}) {
  const {
    filters = {},
    filename = null,
    markExported: shouldMark = true,
    withoutWebsiteOnly = true
  } = options;

  // Get leads based on filters
  const leads = withoutWebsiteOnly
    ? getLeadsWithoutWebsites(filters)
    : getLeads(filters);

  if (leads.length === 0) {
    return {
      success: false,
      message: 'No leads found matching the filters',
      count: 0
    };
  }

  // Generate filename
  const finalFilters = withoutWebsiteOnly ? { ...filters, withoutWebsite: true } : filters;
  const exportFilename = filename || generateFilename('leads', finalFilters);
  const filePath = path.join(getExportDir(), exportFilename);

  // Define CSV columns
  const csvWriter = createObjectCsvWriter({
    path: filePath,
    header: [
      { id: 'name', title: 'Business Name' },
      { id: 'phone', title: 'Phone' },
      { id: 'email', title: 'Email' },
      { id: 'address', title: 'Address' },
      { id: 'city', title: 'City' },
      { id: 'state', title: 'State' },
      { id: 'zip_code', title: 'ZIP Code' },
      { id: 'category', title: 'Category' },
      { id: 'entity_type', title: 'Entity Type' },
      { id: 'date_registered', title: 'Date Registered' },
      { id: 'source', title: 'Source' },
      { id: 'has_website', title: 'Has Website' },
      { id: 'discovered_website', title: 'Discovered Website' },
      { id: 'created_at', title: 'Found Date' }
    ]
  });

  // Transform data for CSV
  const records = leads.map(lead => ({
    ...lead,
    has_website: lead.has_website ? 'Yes' : 'No'
  }));

  // Write CSV
  await csvWriter.writeRecords(records);

  // Mark as exported if requested
  if (shouldMark) {
    const leadIds = leads.map(l => l.id);
    markAsExported(leadIds);
  }

  // Record the export
  recordExport(exportFilename, leads.length, finalFilters);

  return {
    success: true,
    filename: exportFilename,
    filePath,
    count: leads.length,
    message: `Exported ${leads.length} leads to ${exportFilename}`
  };
}

/**
 * Export leads by state
 * @param {string} state - State code
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Export result
 */
export async function exportByState(state, options = {}) {
  return exportToCSV({
    ...options,
    filters: { ...options.filters, state }
  });
}

/**
 * Export leads by city
 * @param {string} city - City name
 * @param {string} state - State code (optional)
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Export result
 */
export async function exportByCity(city, state = null, options = {}) {
  const filters = { ...options.filters, city };
  if (state) filters.state = state;

  return exportToCSV({
    ...options,
    filters
  });
}

/**
 * Export new leads since last export
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Export result
 */
export async function exportNewLeads(options = {}) {
  return exportToCSV({
    ...options,
    filters: { ...options.filters, notExported: true }
  });
}

/**
 * Export leads found today
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Export result
 */
export async function exportTodaysLeads(options = {}) {
  const today = new Date().toISOString().split('T')[0];
  return exportToCSV({
    ...options,
    filters: { ...options.filters, sinceDate: today }
  });
}

/**
 * Quick export - no website leads from a specific state
 * @param {string} state - State code
 * @returns {Promise<Object>} Export result
 */
export async function quickExport(state) {
  return exportToCSV({
    filters: { state },
    withoutWebsiteOnly: true,
    markExported: true
  });
}

/**
 * Get list of previous exports
 * @returns {Array<Object>} Export history from database
 */
export function getExportHistory() {
  // Return files in export directory
  const exportDir = getExportDir();
  const files = fs.readdirSync(exportDir)
    .filter(f => f.endsWith('.csv'))
    .map(filename => {
      const filePath = path.join(exportDir, filename);
      const stats = fs.statSync(filePath);
      return {
        filename,
        filePath,
        size: stats.size,
        createdAt: stats.birthtime
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  return files;
}

/**
 * Export leads to JSON (alternative format)
 * @param {Object} options - Export options
 * @returns {Promise<Object>} Export result
 */
export async function exportToJSON(options = {}) {
  const {
    filters = {},
    filename = null,
    withoutWebsiteOnly = true
  } = options;

  const leads = withoutWebsiteOnly
    ? getLeadsWithoutWebsites(filters)
    : getLeads(filters);

  if (leads.length === 0) {
    return {
      success: false,
      message: 'No leads found',
      count: 0
    };
  }

  const exportFilename = filename || generateFilename('leads', filters).replace('.csv', '.json');
  const filePath = path.join(getExportDir(), exportFilename);

  fs.writeFileSync(filePath, JSON.stringify(leads, null, 2));

  return {
    success: true,
    filename: exportFilename,
    filePath,
    count: leads.length
  };
}

export default {
  exportToCSV,
  exportByState,
  exportByCity,
  exportNewLeads,
  exportTodaysLeads,
  quickExport,
  getExportHistory,
  exportToJSON
};
