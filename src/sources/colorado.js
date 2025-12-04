/**
 * Colorado Secretary of State - Business Entity Data
 * Source: https://data.colorado.gov/Business/Business-Entities-in-Colorado/4ykn-tg5h
 *
 * 100% FREE - Uses Socrata Open Data API (SODA)
 * No authentication required
 * Over 1 million business records
 */

import axios from 'axios';

const COLORADO_API_BASE = 'https://data.colorado.gov/resource/4ykn-tg5h.json';

// Entity types that are likely to need websites
const RELEVANT_ENTITY_TYPES = [
  'Limited Liability Company',
  'Corporation',
  'Nonprofit Corporation',
  'Limited Liability Partnership',
  'Limited Partnership',
  'Limited Liability Limited Partnership',
  'Cooperative'
];

/**
 * Fetch new businesses from Colorado Secretary of State
 * @param {Object} options - Search options
 * @param {number} options.daysBack - How many days back to search (default: 30)
 * @param {string} options.city - Filter by city (optional)
 * @param {string} options.county - Filter by county (optional)
 * @param {number} options.limit - Max results (default: 500)
 * @returns {Promise<Array>} Array of business leads
 */
export async function fetchColoradoBusinesses(options = {}) {
  const {
    daysBack = 30,
    city = null,
    county = null,
    limit = 500
  } = options;

  // Calculate date range
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysBack);
  const dateStr = startDate.toISOString().split('T')[0];

  // Build SoQL query
  let whereClause = `entityformdate >= '${dateStr}' AND entitystatus = 'Good Standing'`;

  if (city) {
    whereClause += ` AND upper(principalcity) = '${city.toUpperCase()}'`;
  }

  if (county) {
    whereClause += ` AND upper(principalcountry) LIKE '%${county.toUpperCase()}%'`;
  }

  try {
    const response = await axios.get(COLORADO_API_BASE, {
      params: {
        '$where': whereClause,
        '$limit': limit,
        '$order': 'entityformdate DESC',
        '$select': 'entityname,entityid,entityformdate,entitytype,entitystatus,principaladdress1,principaladdress2,principalcity,principalstate,principalzipcode,principalcountry,agentfirstname,agentlastname'
      },
      timeout: 30000
    });

    // Transform to standard lead format
    const leads = response.data.map(business => ({
      source: 'colorado_sos',
      name: business.entityname,
      externalId: business.entityid,
      dateRegistered: business.entityformdate,
      entityType: business.entitytype,
      status: business.entitystatus,
      address: formatAddress(business),
      city: business.principalcity,
      state: business.principalstate || 'CO',
      zipCode: business.principalzipcode,
      phone: null, // State registry doesn't include phone
      website: null, // We'll check this separately
      email: null,
      category: mapEntityTypeToCategory(business.entitytype),
      agentName: [business.agentfirstname, business.agentlastname].filter(Boolean).join(' ') || null,
      rawData: business
    }));

    return leads;
  } catch (error) {
    console.error('Error fetching Colorado businesses:', error.message);
    throw error;
  }
}

/**
 * Search Colorado businesses by name keyword
 * @param {string} keyword - Business name to search for
 * @param {Object} options - Additional options
 * @returns {Promise<Array>} Array of business leads
 */
export async function searchColoradoByName(keyword, options = {}) {
  const { limit = 100 } = options;

  try {
    const response = await axios.get(COLORADO_API_BASE, {
      params: {
        '$where': `upper(entityname) LIKE '%${keyword.toUpperCase()}%' AND entitystatus = 'Good Standing'`,
        '$limit': limit,
        '$order': 'entityformdate DESC'
      },
      timeout: 30000
    });

    return response.data.map(business => ({
      source: 'colorado_sos',
      name: business.entityname,
      externalId: business.entityid,
      dateRegistered: business.entityformdate,
      entityType: business.entitytype,
      status: business.entitystatus,
      address: formatAddress(business),
      city: business.principalcity,
      state: business.principalstate || 'CO',
      zipCode: business.principalzipcode,
      phone: null,
      website: null,
      email: null,
      category: mapEntityTypeToCategory(business.entitytype),
      rawData: business
    }));
  } catch (error) {
    console.error('Error searching Colorado businesses:', error.message);
    throw error;
  }
}

/**
 * Get businesses by city in Colorado
 * @param {string} city - City name
 * @param {Object} options - Additional options
 * @returns {Promise<Array>} Array of business leads
 */
export async function getColoradoBusinessesByCity(city, options = {}) {
  return fetchColoradoBusinesses({ ...options, city });
}

/**
 * Get entity type statistics
 * @returns {Promise<Object>} Count by entity type
 */
export async function getColoradoEntityStats() {
  try {
    const response = await axios.get(COLORADO_API_BASE, {
      params: {
        '$select': 'entitytype, count(*) as count',
        '$group': 'entitytype',
        '$order': 'count DESC',
        '$where': "entitystatus = 'Good Standing'"
      },
      timeout: 30000
    });
    return response.data;
  } catch (error) {
    console.error('Error fetching Colorado stats:', error.message);
    throw error;
  }
}

// Helper functions
function formatAddress(business) {
  const parts = [
    business.principaladdress1,
    business.principaladdress2
  ].filter(Boolean);
  return parts.join(', ') || null;
}

function mapEntityTypeToCategory(entityType) {
  // Map legal entity types to general business categories
  const mapping = {
    'Limited Liability Company': 'LLC',
    'Corporation': 'Corporation',
    'Nonprofit Corporation': 'Nonprofit',
    'Limited Liability Partnership': 'Partnership',
    'Limited Partnership': 'Partnership',
    'Limited Liability Limited Partnership': 'Partnership',
    'Cooperative': 'Cooperative'
  };
  return mapping[entityType] || 'Other';
}

export default {
  fetchColoradoBusinesses,
  searchColoradoByName,
  getColoradoBusinessesByCity,
  getColoradoEntityStats
};
