/**
 * Yelp Fusion API Integration
 * Source: https://www.yelp.com/developers/v3/manage_app
 *
 * FREE TIER: 5,000 API calls per day
 * Requires API key (free to obtain)
 *
 * Perfect for finding businesses by category + location
 * Can filter for businesses without websites!
 */

import axios from 'axios';

const YELP_API_BASE = 'https://api.yelp.com/v3';

/**
 * Search Yelp for businesses
 * @param {Object} options - Search options
 * @param {string} options.term - Search term (e.g., "restaurants", "plumber")
 * @param {string} options.location - Location string (city, state, zip)
 * @param {number} options.radius - Search radius in meters (max 40000)
 * @param {number} options.limit - Results per request (max 50)
 * @param {number} options.offset - Pagination offset
 * @param {string} options.categories - Yelp category filter
 * @param {string} options.apiKey - Yelp API key
 * @returns {Promise<Array>} Array of business leads
 */
export async function searchYelpBusinesses(options = {}) {
  const {
    term = '',
    location,
    latitude,
    longitude,
    radius = 16093, // ~10 miles in meters
    limit = 50,
    offset = 0,
    categories = '',
    apiKey = process.env.YELP_API_KEY
  } = options;

  if (!apiKey) {
    throw new Error('Yelp API key required. Get one free at: https://www.yelp.com/developers/v3/manage_app');
  }

  if (!location && !latitude) {
    throw new Error('Either location or latitude/longitude required');
  }

  try {
    const params = {
      term,
      limit,
      offset,
      radius: Math.min(radius, 40000) // Yelp max is 40km
    };

    if (location) {
      params.location = location;
    } else {
      params.latitude = latitude;
      params.longitude = longitude;
    }

    if (categories) {
      params.categories = categories;
    }

    const response = await axios.get(`${YELP_API_BASE}/businesses/search`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      },
      params,
      timeout: 30000
    });

    // Transform to standard lead format
    const leads = response.data.businesses.map(business => ({
      source: 'yelp',
      name: business.name,
      externalId: business.id,
      dateRegistered: null, // Yelp doesn't provide this
      entityType: null,
      status: business.is_closed ? 'Closed' : 'Active',
      address: business.location?.address1,
      city: business.location?.city,
      state: business.location?.state,
      zipCode: business.location?.zip_code,
      phone: business.phone || business.display_phone,
      website: business.url ? null : null, // Yelp URL is not their website
      email: null,
      category: business.categories?.map(c => c.title).join(', ') || null,
      yelpUrl: business.url,
      rating: business.rating,
      reviewCount: business.review_count,
      coordinates: business.coordinates,
      // Key field: does this business have a website?
      hasWebsite: false, // We'll check this separately
      rawData: business
    }));

    return {
      leads,
      total: response.data.total,
      hasMore: offset + leads.length < response.data.total
    };
  } catch (error) {
    if (error.response?.status === 401) {
      throw new Error('Invalid Yelp API key');
    }
    if (error.response?.status === 429) {
      throw new Error('Yelp API rate limit exceeded (5,000/day)');
    }
    console.error('Error searching Yelp:', error.message);
    throw error;
  }
}

/**
 * Get detailed business information
 * @param {string} businessId - Yelp business ID
 * @param {string} apiKey - Yelp API key
 * @returns {Promise<Object>} Detailed business info
 */
export async function getYelpBusinessDetails(businessId, apiKey = process.env.YELP_API_KEY) {
  if (!apiKey) {
    throw new Error('Yelp API key required');
  }

  try {
    const response = await axios.get(`${YELP_API_BASE}/businesses/${businessId}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      },
      timeout: 30000
    });

    return response.data;
  } catch (error) {
    console.error('Error getting Yelp business details:', error.message);
    throw error;
  }
}

/**
 * Search for businesses likely without professional websites
 * These are often newer, smaller businesses
 * @param {Object} options - Search options
 * @returns {Promise<Array>} Filtered leads
 */
export async function findBusinessesNeedingWebsites(options = {}) {
  const results = await searchYelpBusinesses(options);

  // Filter for businesses more likely to need websites:
  // - Lower review counts (newer/smaller businesses)
  // - Certain categories that often lack websites
  const filtered = results.leads.filter(lead => {
    // Businesses with fewer reviews are often newer/smaller
    const isSmaller = lead.reviewCount < 50;
    return isSmaller;
  });

  return {
    leads: filtered,
    total: filtered.length,
    originalTotal: results.total
  };
}

/**
 * Get Yelp business categories
 * @returns {Array<Object>} Popular categories for web design clients
 */
export function getTargetCategories() {
  return [
    { alias: 'contractors', title: 'Contractors' },
    { alias: 'plumbing', title: 'Plumbers' },
    { alias: 'electricians', title: 'Electricians' },
    { alias: 'hvac', title: 'HVAC' },
    { alias: 'landscaping', title: 'Landscaping' },
    { alias: 'autorepair', title: 'Auto Repair' },
    { alias: 'restaurants', title: 'Restaurants' },
    { alias: 'cafes', title: 'Cafes' },
    { alias: 'salons', title: 'Hair Salons' },
    { alias: 'spas', title: 'Spas' },
    { alias: 'dentists', title: 'Dentists' },
    { alias: 'lawyers', title: 'Lawyers' },
    { alias: 'accountants', title: 'Accountants' },
    { alias: 'realestate', title: 'Real Estate' },
    { alias: 'fitness', title: 'Fitness & Gyms' },
    { alias: 'veterinarians', title: 'Veterinarians' },
    { alias: 'cleaning', title: 'Cleaning Services' },
    { alias: 'movers', title: 'Movers' },
    { alias: 'petservices', title: 'Pet Services' },
    { alias: 'eventplanning', title: 'Event Planning' },
    { alias: 'photographers', title: 'Photographers' },
    { alias: 'florists', title: 'Florists' },
    { alias: 'bakeries', title: 'Bakeries' },
    { alias: 'jewelery', title: 'Jewelry' },
    { alias: 'homeservices', title: 'Home Services' }
  ];
}

/**
 * Paginate through all Yelp results for a search
 * Note: Yelp limits to 1000 results max per search
 * @param {Object} options - Search options
 * @param {number} maxResults - Maximum results to fetch
 * @returns {Promise<Array>} All leads
 */
export async function getAllYelpResults(options = {}, maxResults = 200) {
  const allLeads = [];
  let offset = 0;
  const limit = 50;

  while (allLeads.length < maxResults) {
    const results = await searchYelpBusinesses({
      ...options,
      limit,
      offset
    });

    allLeads.push(...results.leads);

    if (!results.hasMore || allLeads.length >= maxResults) {
      break;
    }

    offset += limit;

    // Rate limiting - be nice to the API
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  return allLeads.slice(0, maxResults);
}

export default {
  searchYelpBusinesses,
  getYelpBusinessDetails,
  findBusinessesNeedingWebsites,
  getTargetCategories,
  getAllYelpResults
};
