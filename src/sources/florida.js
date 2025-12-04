/**
 * Florida Division of Corporations - Sunbiz Data
 * Source: https://dos.fl.gov/sunbiz/other-services/data-downloads/
 *
 * 100% FREE - Public FTP access
 * Daily files with new filings
 * Quarterly complete snapshots
 *
 * FTP: sftp.floridados.gov
 * Username: Public
 * Password: PubAccess1845!
 */

import axios from 'axios';
import { promisify } from 'util';

// Florida doesn't have a REST API, but we can use their HTML search
// For bulk data, you'd download from FTP - this module provides a web-based alternative

const FLORIDA_SEARCH_URL = 'https://search.sunbiz.org/Inquiry/CorporationSearch/SearchResults';

/**
 * Note: Florida's bulk data is available via FTP. For production use,
 * download the daily files from: sftp.floridados.gov
 *
 * This module provides a lightweight search alternative.
 * For full bulk access, use the downloadFloridaData() function guidance.
 */

/**
 * Get Florida FTP download instructions
 * @returns {Object} FTP connection details and file information
 */
export function getFloridaFTPInfo() {
  return {
    host: 'sftp.floridados.gov',
    username: 'Public',
    password: 'PubAccess1845!',
    protocol: 'SFTP',
    directories: {
      daily: '/daily',
      quarterly: '/quarterly'
    },
    fileTypes: {
      corporate: 'Corp data (corporations, LLCs, limited partnerships)',
      fictitious: 'Fictitious name registrations',
      trademark: 'Trademark and service marks'
    },
    notes: [
      'Daily files are added each workday with new filings',
      'Quarterly files contain complete active data snapshots',
      'Files are in text (.txt) format',
      'Use an SFTP client like FileZilla or command line sftp'
    ],
    example: `
# Connect via command line:
sftp Public@sftp.floridados.gov
# Password: PubAccess1845!

# List daily files:
cd daily
ls -la

# Download a file:
get filename.txt
    `
  };
}

/**
 * Fetch new Florida corporations from the Sunbiz website
 * Note: This is a lightweight alternative to FTP bulk download
 * @param {Object} options - Search options
 * @param {string} options.searchType - 'name' or 'number'
 * @param {string} options.query - Search query
 * @returns {Promise<Array>} Array of business leads
 */
export async function searchFloridaBusiness(options = {}) {
  const { query = '' } = options;

  if (!query) {
    console.log('Florida search requires a query. For bulk data, use FTP download.');
    console.log(getFloridaFTPInfo());
    return [];
  }

  // Florida's search is session-based, so we provide FTP instructions instead
  console.log('For bulk Florida data, use SFTP download:');
  console.log(getFloridaFTPInfo());

  return [];
}

/**
 * Parse Florida bulk data file (for use after FTP download)
 * @param {string} filePath - Path to downloaded Florida data file
 * @returns {Promise<Array>} Parsed business records
 */
export async function parseFloridaDataFile(filePath) {
  const fs = await import('fs');
  const readline = await import('readline');

  return new Promise((resolve, reject) => {
    const leads = [];

    const fileStream = fs.createReadStream(filePath);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    rl.on('line', (line) => {
      // Florida data is fixed-width format
      // Adjust field positions based on the specific file type
      try {
        const record = parseFloridaLine(line);
        if (record) {
          leads.push(record);
        }
      } catch (e) {
        // Skip malformed lines
      }
    });

    rl.on('close', () => resolve(leads));
    rl.on('error', reject);
  });
}

/**
 * Parse a single line from Florida data file
 * Note: Field positions vary by file type - this is for corporate data
 * @param {string} line - Raw line from data file
 * @returns {Object|null} Parsed business record
 */
function parseFloridaLine(line) {
  // Florida corporate data format (approximate - verify with actual files)
  // This is a simplified parser - adjust based on actual file format
  if (line.length < 50) return null;

  return {
    source: 'florida_sunbiz',
    name: line.substring(0, 100).trim(),
    externalId: line.substring(100, 120).trim(),
    dateRegistered: null, // Parse from appropriate field
    entityType: 'Corporation',
    status: 'Active',
    address: null,
    city: null,
    state: 'FL',
    zipCode: null,
    phone: null,
    website: null,
    email: null,
    category: 'Corporation',
    rawData: { rawLine: line }
  };
}

/**
 * Get list of Florida cities for filtering
 * @returns {Array<string>} Major Florida cities
 */
export function getFloridaCities() {
  return [
    'Miami', 'Orlando', 'Tampa', 'Jacksonville', 'Fort Lauderdale',
    'St. Petersburg', 'Hialeah', 'Tallahassee', 'Port St. Lucie',
    'Cape Coral', 'Pembroke Pines', 'Hollywood', 'Gainesville',
    'Miramar', 'Coral Springs', 'Clearwater', 'Palm Bay',
    'Pompano Beach', 'West Palm Beach', 'Lakeland', 'Davie',
    'Boca Raton', 'Sunrise', 'Deltona', 'Plantation'
  ];
}

export default {
  getFloridaFTPInfo,
  searchFloridaBusiness,
  parseFloridaDataFile,
  getFloridaCities
};
