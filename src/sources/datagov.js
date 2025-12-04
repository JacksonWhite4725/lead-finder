/**
 * Data.gov Business Datasets Integration
 * Source: https://catalog.data.gov/dataset/?tags=business-registration
 *
 * 100% FREE - Open government data
 * Multiple state datasets available
 * Uses Socrata API (SODA) for most datasets
 */

import axios from 'axios';

// Data.gov endpoints for various states
const DATA_SOURCES = {
  // New York - All corporation filings
  newYork: {
    name: 'New York Corporations',
    url: 'https://data.ny.gov/resource/63wc-4exh.json',
    state: 'NY',
    fields: {
      name: 'entityname',
      id: 'dossfilingid',
      date: 'docfilingdate',
      type: 'doctypedesc'
    }
  },

  // Connecticut - Business Registry
  connecticut: {
    name: 'Connecticut Business Registry',
    url: 'https://data.ct.gov/resource/hpeu-7n2c.json',
    state: 'CT',
    fields: {
      name: 'businessname',
      id: 'businessid',
      date: 'formationdate',
      type: 'businesstype'
    }
  },

  // DC - Corporate Registration
  dc: {
    name: 'DC Corporate Registration',
    url: 'https://opendata.dc.gov/api/v3/datasets/78cae7e5-6f33-43c6-a68e-9a49b08d82d6/downloads/data',
    state: 'DC',
    format: 'geojson',
    fields: {
      name: 'TRADE_NAME',
      id: 'FILE_NUMBER',
      date: 'DATE_OF_REGISTRATION',
      status: 'STATUS'
    }
  },

  // Oregon - New Business Registrations (monthly)
  oregon: {
    name: 'Oregon New Business Registrations',
    url: 'https://data.oregon.gov/resource/ggw3-kgqj.json',
    state: 'OR',
    fields: {
      name: 'business_name',
      id: 'registry_number',
      date: 'registry_date',
      type: 'entity_type'
    }
  }
};

/**
 * Fetch businesses from New York State
 * @param {Object} options - Search options
 * @param {number} options.daysBack - Days to look back
 * @param {number} options.limit - Max results
 * @returns {Promise<Array>} Business leads
 */
export async function fetchNewYorkBusinesses(options = {}) {
  const { daysBack = 30, limit = 500, entityType = null } = options;

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysBack);
  const dateStr = startDate.toISOString().split('T')[0];

  let whereClause = `docfilingdate >= '${dateStr}'`;
  if (entityType) {
    whereClause += ` AND doctypedesc = '${entityType}'`;
  }

  try {
    const response = await axios.get(DATA_SOURCES.newYork.url, {
      params: {
        '$where': whereClause,
        '$limit': limit,
        '$order': 'docfilingdate DESC'
      },
      timeout: 30000
    });

    return response.data.map(record => ({
      source: 'datagov_ny',
      name: record.entityname,
      externalId: record.dossfilingid,
      dateRegistered: record.docfilingdate,
      entityType: record.doctypedesc,
      status: 'Active',
      address: null,
      city: null,
      state: 'NY',
      zipCode: null,
      phone: null,
      website: null,
      email: null,
      category: record.doctypedesc,
      rawData: record
    }));
  } catch (error) {
    console.error('Error fetching NY businesses:', error.message);
    return [];
  }
}

/**
 * Fetch businesses from Connecticut
 * @param {Object} options - Search options
 * @returns {Promise<Array>} Business leads
 */
export async function fetchConnecticutBusinesses(options = {}) {
  const { daysBack = 30, limit = 500, city = null } = options;

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysBack);
  const dateStr = startDate.toISOString().split('T')[0];

  let whereClause = `formationdate >= '${dateStr}'`;
  if (city) {
    whereClause += ` AND upper(businessaddresscity) = '${city.toUpperCase()}'`;
  }

  try {
    const response = await axios.get(DATA_SOURCES.connecticut.url, {
      params: {
        '$where': whereClause,
        '$limit': limit,
        '$order': 'formationdate DESC'
      },
      timeout: 30000
    });

    return response.data.map(record => ({
      source: 'datagov_ct',
      name: record.businessname,
      externalId: record.businessid,
      dateRegistered: record.formationdate,
      entityType: record.businesstype,
      status: record.status || 'Active',
      address: record.businessaddressline1,
      city: record.businessaddresscity,
      state: 'CT',
      zipCode: record.businessaddresszipcode,
      phone: null,
      website: null,
      email: null,
      category: record.businesstype,
      rawData: record
    }));
  } catch (error) {
    console.error('Error fetching CT businesses:', error.message);
    return [];
  }
}

/**
 * Fetch businesses from Oregon
 * @param {Object} options - Search options
 * @returns {Promise<Array>} Business leads
 */
export async function fetchOregonBusinesses(options = {}) {
  const { limit = 500, city = null } = options;

  try {
    let params = {
      '$limit': limit,
      '$order': 'registry_date DESC'
    };

    if (city) {
      params['$where'] = `upper(associated_name_city) = '${city.toUpperCase()}'`;
    }

    const response = await axios.get(DATA_SOURCES.oregon.url, {
      params,
      timeout: 30000
    });

    return response.data.map(record => ({
      source: 'datagov_or',
      name: record.business_name,
      externalId: record.registry_number,
      dateRegistered: record.registry_date,
      entityType: record.entity_type,
      status: 'Active',
      address: null,
      city: record.associated_name_city,
      state: 'OR',
      zipCode: null,
      phone: null,
      website: null,
      email: null,
      category: record.entity_type,
      rawData: record
    }));
  } catch (error) {
    console.error('Error fetching OR businesses:', error.message);
    return [];
  }
}

/**
 * Fetch businesses from DC
 * @param {Object} options - Search options
 * @returns {Promise<Array>} Business leads
 */
export async function fetchDCBusinesses(options = {}) {
  const { limit = 500 } = options;

  try {
    // DC uses ArcGIS format
    const response = await axios.get(DATA_SOURCES.dc.url, {
      params: {
        format: 'geojson'
      },
      timeout: 30000
    });

    const features = response.data.features || [];

    return features.slice(0, limit).map(feature => {
      const props = feature.properties || {};
      return {
        source: 'datagov_dc',
        name: props.TRADE_NAME || props.OWNER_NAME,
        externalId: props.FILE_NUMBER,
        dateRegistered: props.DATE_OF_REGISTRATION,
        entityType: props.ENTITY_TYPE,
        status: props.STATUS,
        address: props.PRINCIPAL_ADDRESS,
        city: 'Washington',
        state: 'DC',
        zipCode: props.PRINCIPAL_ZIP,
        phone: null,
        website: null,
        email: props.EMAIL,
        category: props.ENTITY_TYPE,
        rawData: props
      };
    });
  } catch (error) {
    console.error('Error fetching DC businesses:', error.message);
    return [];
  }
}

/**
 * Fetch from all available data.gov sources
 * @param {Object} options - Search options
 * @returns {Promise<Array>} Combined leads from all sources
 */
export async function fetchAllDataGovBusinesses(options = {}) {
  const results = await Promise.allSettled([
    fetchNewYorkBusinesses(options),
    fetchConnecticutBusinesses(options),
    fetchOregonBusinesses(options),
    fetchDCBusinesses(options)
  ]);

  const allLeads = [];

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      allLeads.push(...result.value);
    } else {
      const sources = ['NY', 'CT', 'OR', 'DC'];
      console.warn(`Failed to fetch from ${sources[index]}:`, result.reason?.message);
    }
  });

  return allLeads;
}

/**
 * Get available data sources
 * @returns {Object} Data source information
 */
export function getAvailableDataSources() {
  return Object.entries(DATA_SOURCES).map(([key, source]) => ({
    key,
    name: source.name,
    state: source.state,
    url: source.url
  }));
}

export default {
  fetchNewYorkBusinesses,
  fetchConnecticutBusinesses,
  fetchOregonBusinesses,
  fetchDCBusinesses,
  fetchAllDataGovBusinesses,
  getAvailableDataSources,
  DATA_SOURCES
};
