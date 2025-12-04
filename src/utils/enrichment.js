/**
 * Contact Enrichment Module
 *
 * Enriches business leads with phone numbers and emails using FREE sources:
 * 1. Google Places API (10,000 free/month - best quality)
 * 2. OpenStreetMap Overpass API (unlimited, free, variable coverage)
 * 3. Foursquare Places API ($200/month free credits)
 *
 * All methods are 100% ToS compliant!
 */

import axios from 'axios';

// Rate limiting helpers
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * ===========================================
 * GOOGLE PLACES API (Best Quality)
 * ===========================================
 *
 * Get free API key at: https://console.cloud.google.com/
 * Free tier: 10,000 calls/month
 */

/**
 * Search for a business on Google Places and get contact info
 * @param {Object} business - Business object with name, address, city, state
 * @param {string} apiKey - Google Places API key
 * @returns {Promise<Object>} Enriched contact info
 */
export async function enrichWithGoogle(business, apiKey = process.env.GOOGLE_PLACES_API_KEY) {
  if (!apiKey) {
    return { success: false, error: 'Google Places API key not configured' };
  }

  const query = `${business.name} ${business.city || ''} ${business.state || ''}`.trim();

  try {
    // Step 1: Find the place
    const searchResponse = await axios.get('https://maps.googleapis.com/maps/api/place/findplacefromtext/json', {
      params: {
        input: query,
        inputtype: 'textquery',
        fields: 'place_id,name,formatted_address',
        key: apiKey
      },
      timeout: 10000
    });

    if (!searchResponse.data.candidates || searchResponse.data.candidates.length === 0) {
      return { success: false, error: 'Business not found on Google' };
    }

    const placeId = searchResponse.data.candidates[0].place_id;

    // Step 2: Get place details including phone
    const detailsResponse = await axios.get('https://maps.googleapis.com/maps/api/place/details/json', {
      params: {
        place_id: placeId,
        fields: 'formatted_phone_number,international_phone_number,website,name,formatted_address',
        key: apiKey
      },
      timeout: 10000
    });

    const details = detailsResponse.data.result;

    return {
      success: true,
      source: 'google_places',
      phone: details.formatted_phone_number || details.international_phone_number || null,
      website: details.website || null,
      verifiedName: details.name,
      verifiedAddress: details.formatted_address
    };

  } catch (error) {
    return { success: false, error: error.message };
  }
}


/**
 * ===========================================
 * OPENSTREETMAP OVERPASS API (Free & Unlimited)
 * ===========================================
 *
 * No API key needed! Completely free.
 * Coverage varies - best in urban areas.
 * Rate limit: 1 request per second on public instances
 */

/**
 * Search OpenStreetMap for business contact info
 * @param {Object} business - Business object
 * @returns {Promise<Object>} Enriched contact info
 */
export async function enrichWithOpenStreetMap(business) {
  const { name, city, state } = business;

  if (!name || !city) {
    return { success: false, error: 'Name and city required for OSM search' };
  }

  // Build Overpass query to find businesses by name in the area
  const query = `
    [out:json][timeout:25];
    area["name"="${city}"]->.searchArea;
    (
      node["name"~"${escapeRegex(name)}", i]["phone"](area.searchArea);
      way["name"~"${escapeRegex(name)}", i]["phone"](area.searchArea);
      node["name"~"${escapeRegex(name)}", i]["contact:phone"](area.searchArea);
      way["name"~"${escapeRegex(name)}", i]["contact:phone"](area.searchArea);
    );
    out body;
  `;

  try {
    const response = await axios.post(
      'https://overpass-api.de/api/interpreter',
      query,
      {
        headers: { 'Content-Type': 'text/plain' },
        timeout: 30000
      }
    );

    const elements = response.data.elements || [];

    if (elements.length === 0) {
      return { success: false, error: 'Business not found in OpenStreetMap' };
    }

    // Get the first match
    const match = elements[0];
    const tags = match.tags || {};

    return {
      success: true,
      source: 'openstreetmap',
      phone: tags.phone || tags['contact:phone'] || null,
      website: tags.website || tags['contact:website'] || null,
      email: tags.email || tags['contact:email'] || null,
      verifiedName: tags.name
    };

  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Helper to escape regex special chars
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


/**
 * ===========================================
 * FOURSQUARE PLACES API ($200/month free credits)
 * ===========================================
 *
 * Get free API key at: https://foursquare.com/developers/
 * ~10,000 free calls included
 */

/**
 * Search Foursquare for business contact info
 * @param {Object} business - Business object
 * @param {string} apiKey - Foursquare API key
 * @returns {Promise<Object>} Enriched contact info
 */
export async function enrichWithFoursquare(business, apiKey = process.env.FOURSQUARE_API_KEY) {
  if (!apiKey) {
    return { success: false, error: 'Foursquare API key not configured' };
  }

  const query = business.name;
  const near = `${business.city || ''}, ${business.state || ''}`.trim();

  try {
    // Search for the place
    const searchResponse = await axios.get('https://api.foursquare.com/v3/places/search', {
      headers: {
        'Authorization': apiKey,
        'Accept': 'application/json'
      },
      params: {
        query,
        near,
        limit: 1
      },
      timeout: 10000
    });

    const results = searchResponse.data.results || [];

    if (results.length === 0) {
      return { success: false, error: 'Business not found on Foursquare' };
    }

    const place = results[0];

    // Get detailed info if we have an fsq_id
    if (place.fsq_id) {
      const detailsResponse = await axios.get(`https://api.foursquare.com/v3/places/${place.fsq_id}`, {
        headers: {
          'Authorization': apiKey,
          'Accept': 'application/json'
        },
        params: {
          fields: 'tel,website,email,name,location'
        },
        timeout: 10000
      });

      const details = detailsResponse.data;

      return {
        success: true,
        source: 'foursquare',
        phone: details.tel || null,
        website: details.website || null,
        email: details.email || null,
        verifiedName: details.name,
        verifiedAddress: details.location?.formatted_address
      };
    }

    return {
      success: true,
      source: 'foursquare',
      phone: place.tel || null,
      website: place.website || null,
      verifiedName: place.name
    };

  } catch (error) {
    return { success: false, error: error.message };
  }
}


/**
 * ===========================================
 * YELP ENRICHMENT (Uses existing Yelp API key)
 * ===========================================
 *
 * If you already have a Yelp API key configured,
 * we can use it to get phone numbers!
 */

/**
 * Search Yelp for business contact info
 * @param {Object} business - Business object
 * @param {string} apiKey - Yelp API key
 * @returns {Promise<Object>} Enriched contact info
 */
export async function enrichWithYelp(business, apiKey = process.env.YELP_API_KEY) {
  if (!apiKey) {
    return { success: false, error: 'Yelp API key not configured' };
  }

  const term = business.name;
  const location = `${business.address || ''} ${business.city || ''}, ${business.state || ''} ${business.zipCode || ''}`.trim();

  try {
    const response = await axios.get('https://api.yelp.com/v3/businesses/search', {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      },
      params: {
        term,
        location,
        limit: 1
      },
      timeout: 10000
    });

    const businesses = response.data.businesses || [];

    if (businesses.length === 0) {
      return { success: false, error: 'Business not found on Yelp' };
    }

    const match = businesses[0];

    return {
      success: true,
      source: 'yelp',
      phone: match.phone || match.display_phone || null,
      website: null, // Yelp doesn't provide actual website in search results
      verifiedName: match.name,
      verifiedAddress: match.location?.display_address?.join(', '),
      yelpUrl: match.url
    };

  } catch (error) {
    return { success: false, error: error.message };
  }
}


/**
 * ===========================================
 * UNIFIED ENRICHMENT FUNCTION
 * ===========================================
 *
 * Tries multiple sources in order of reliability
 */

/**
 * Enrich a business with contact info from multiple sources
 * @param {Object} business - Business object
 * @param {Object} options - Enrichment options
 * @returns {Promise<Object>} Enriched business
 */
export async function enrichBusiness(business, options = {}) {
  const {
    useGoogle = true,
    useYelp = true,
    useFoursquare = true,
    useOSM = true,
    stopOnFirst = true  // Stop when we find a phone number
  } = options;

  const results = {
    phone: null,
    email: null,
    website: null,
    enrichmentSource: null,
    enrichmentAttempts: []
  };

  // Try sources in order of reliability
  const sources = [];

  // Yelp first (if configured) - most likely to have it already
  if (useYelp && process.env.YELP_API_KEY) {
    sources.push({ name: 'yelp', fn: () => enrichWithYelp(business) });
  }

  // Google Places (best quality)
  if (useGoogle && process.env.GOOGLE_PLACES_API_KEY) {
    sources.push({ name: 'google', fn: () => enrichWithGoogle(business) });
  }

  // Foursquare
  if (useFoursquare && process.env.FOURSQUARE_API_KEY) {
    sources.push({ name: 'foursquare', fn: () => enrichWithFoursquare(business) });
  }

  // OpenStreetMap (free, no key needed)
  if (useOSM) {
    sources.push({ name: 'osm', fn: () => enrichWithOpenStreetMap(business) });
  }

  for (const source of sources) {
    try {
      const enrichment = await source.fn();
      results.enrichmentAttempts.push({ source: source.name, ...enrichment });

      if (enrichment.success) {
        // Update results with any new data found
        if (enrichment.phone && !results.phone) {
          results.phone = enrichment.phone;
          results.enrichmentSource = source.name;
        }
        if (enrichment.email && !results.email) {
          results.email = enrichment.email;
        }
        if (enrichment.website && !results.website) {
          results.website = enrichment.website;
        }

        // Stop if we found a phone and stopOnFirst is true
        if (stopOnFirst && results.phone) {
          break;
        }
      }

      // Small delay between API calls
      await delay(50);

    } catch (error) {
      results.enrichmentAttempts.push({ source: source.name, error: error.message });
    }
  }

  return {
    ...business,
    phone: results.phone || business.phone,
    email: results.email || business.email,
    website: results.website || business.website,
    enrichmentSource: results.enrichmentSource,
    enriched: !!results.phone || !!results.email
  };
}


/**
 * Enrich multiple businesses with progress callback
 * @param {Array} businesses - Array of business objects
 * @param {Object} options - Enrichment options
 * @returns {Promise<Array>} Enriched businesses
 */
export async function enrichBusinesses(businesses, options = {}) {
  const {
    concurrency = 5,  // Process 5 at a time
    onProgress = null,
    ...enrichOptions
  } = options;

  const enriched = [];
  let successCount = 0;

  for (let i = 0; i < businesses.length; i += concurrency) {
    const batch = businesses.slice(i, i + concurrency);

    const batchResults = await Promise.all(
      batch.map(business => enrichBusiness(business, enrichOptions))
    );

    for (const result of batchResults) {
      enriched.push(result);
      if (result.enriched) successCount++;
    }

    if (onProgress) {
      onProgress(Math.min(i + concurrency, businesses.length), businesses.length, successCount);
    }

    // Small delay between batches
    if (i + concurrency < businesses.length) {
      await delay(100);
    }
  }

  return enriched;
}


/**
 * Get enrichment configuration status
 * @returns {Object} Configuration status
 */
export function getEnrichmentStatus() {
  return {
    yelp: {
      configured: !!process.env.YELP_API_KEY,
      freeLimit: '5,000 calls/day'
    },
    google: {
      configured: !!process.env.GOOGLE_PLACES_API_KEY,
      freeLimit: '10,000 calls/month',
      signupUrl: 'https://console.cloud.google.com/'
    },
    foursquare: {
      configured: !!process.env.FOURSQUARE_API_KEY,
      freeLimit: '$200/month credits (~10,000 calls)',
      signupUrl: 'https://foursquare.com/developers/'
    },
    openstreetmap: {
      configured: true,  // No key needed!
      freeLimit: 'Unlimited (1 req/sec)',
      note: 'Variable coverage - best in urban areas'
    }
  };
}


export default {
  enrichWithGoogle,
  enrichWithOpenStreetMap,
  enrichWithFoursquare,
  enrichWithYelp,
  enrichBusiness,
  enrichBusinesses,
  getEnrichmentStatus
};
