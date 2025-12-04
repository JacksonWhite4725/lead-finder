/**
 * Website Existence Checker
 *
 * Checks if a business has a website by:
 * 1. DNS lookup (fast, no HTTP request)
 * 2. HTTP HEAD request (confirms website is live)
 *
 * This is 100% legal - we're just checking if a domain exists
 */

import dns from 'dns';
import { promisify } from 'util';
import axios from 'axios';

const dnsLookup = promisify(dns.lookup);
const dnsResolve = promisify(dns.resolve);

/**
 * Check if a domain/URL has an active website
 * @param {string} urlOrDomain - URL or domain to check
 * @param {Object} options - Check options
 * @param {boolean} options.checkHttp - Also do HTTP check (slower but more accurate)
 * @param {number} options.timeout - Timeout in ms
 * @returns {Promise<Object>} Check result
 */
export async function checkWebsite(urlOrDomain, options = {}) {
  const { checkHttp = true, timeout = 5000 } = options;

  if (!urlOrDomain) {
    return { hasWebsite: false, reason: 'no_url_provided' };
  }

  // Normalize the URL/domain
  let domain = urlOrDomain
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .toLowerCase()
    .trim();

  if (!domain || domain.length < 4) {
    return { hasWebsite: false, reason: 'invalid_domain' };
  }

  const result = {
    domain,
    hasWebsite: false,
    dnsExists: false,
    httpReachable: false,
    httpStatus: null,
    reason: null,
    checkedAt: new Date().toISOString()
  };

  // Step 1: DNS check
  try {
    await dnsLookup(domain);
    result.dnsExists = true;
  } catch (error) {
    result.reason = 'dns_not_found';
    return result;
  }

  // Step 2: HTTP check (if enabled)
  if (checkHttp) {
    try {
      const response = await axios.head(`https://${domain}`, {
        timeout,
        maxRedirects: 3,
        validateStatus: () => true // Accept any status
      });
      result.httpReachable = true;
      result.httpStatus = response.status;
      result.hasWebsite = response.status < 500;
      result.reason = result.hasWebsite ? 'website_exists' : 'server_error';
    } catch (httpsError) {
      // Try HTTP fallback
      try {
        const response = await axios.head(`http://${domain}`, {
          timeout,
          maxRedirects: 3,
          validateStatus: () => true
        });
        result.httpReachable = true;
        result.httpStatus = response.status;
        result.hasWebsite = response.status < 500;
        result.reason = result.hasWebsite ? 'website_exists_http' : 'server_error';
      } catch (httpError) {
        result.reason = 'http_unreachable';
        // DNS exists but HTTP fails - might be internal only or parked
        result.hasWebsite = false;
      }
    }
  } else {
    // DNS only check
    result.hasWebsite = true;
    result.reason = 'dns_exists';
  }

  return result;
}

/**
 * Check multiple domains in parallel
 * @param {Array<string>} domains - Array of domains to check
 * @param {Object} options - Check options
 * @param {number} options.concurrency - Max concurrent checks
 * @returns {Promise<Map>} Map of domain -> result
 */
export async function checkMultipleWebsites(domains, options = {}) {
  const { concurrency = 10, ...checkOptions } = options;
  const results = new Map();

  // Process in batches
  for (let i = 0; i < domains.length; i += concurrency) {
    const batch = domains.slice(i, i + concurrency);
    const batchResults = await Promise.allSettled(
      batch.map(domain => checkWebsite(domain, checkOptions))
    );

    batch.forEach((domain, index) => {
      const result = batchResults[index];
      if (result.status === 'fulfilled') {
        results.set(domain, result.value);
      } else {
        results.set(domain, {
          domain,
          hasWebsite: false,
          reason: 'check_failed',
          error: result.reason?.message
        });
      }
    });

    // Small delay between batches to be nice
    if (i + concurrency < domains.length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  return results;
}

/**
 * Generate possible website domains from a business name
 * @param {string} businessName - Business name
 * @param {string} city - Optional city for local domain patterns
 * @returns {Array<string>} Possible domains
 */
export function generatePossibleDomains(businessName, city = null) {
  if (!businessName) return [];

  // Normalize the business name
  const normalized = businessName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '')
    .trim();

  const withDashes = businessName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .trim();

  const domains = [];
  const tlds = ['com', 'net', 'org', 'co', 'io', 'biz'];

  // Common patterns
  tlds.forEach(tld => {
    domains.push(`${normalized}.${tld}`);
    domains.push(`${withDashes}.${tld}`);
  });

  // With city
  if (city) {
    const cityNorm = city.toLowerCase().replace(/\s+/g, '');
    tlds.slice(0, 2).forEach(tld => {
      domains.push(`${normalized}${cityNorm}.${tld}`);
      domains.push(`${cityNorm}${normalized}.${tld}`);
    });
  }

  // Remove duplicates and return
  return [...new Set(domains)];
}

/**
 * Enrich leads with website existence check
 * @param {Array<Object>} leads - Array of lead objects
 * @param {Object} options - Options
 * @returns {Promise<Array>} Enriched leads
 */
export async function enrichLeadsWithWebsiteCheck(leads, options = {}) {
  const { concurrency = 10 } = options;
  const enrichedLeads = [];

  for (let i = 0; i < leads.length; i += concurrency) {
    const batch = leads.slice(i, i + concurrency);

    const batchPromises = batch.map(async (lead) => {
      // If lead already has a known website, check it
      if (lead.website) {
        const result = await checkWebsite(lead.website, { checkHttp: true, timeout: 5000 });
        return {
          ...lead,
          websiteCheck: result,
          hasWebsite: result.hasWebsite
        };
      }

      // Otherwise, try to find a website by business name
      const possibleDomains = generatePossibleDomains(lead.name, lead.city);
      let foundWebsite = null;

      for (const domain of possibleDomains.slice(0, 4)) {
        const result = await checkWebsite(domain, { checkHttp: true, timeout: 3000 });
        if (result.hasWebsite) {
          foundWebsite = { domain, ...result };
          break;
        }
      }

      return {
        ...lead,
        websiteCheck: foundWebsite || { hasWebsite: false, reason: 'no_website_found' },
        hasWebsite: foundWebsite?.hasWebsite || false,
        discoveredWebsite: foundWebsite?.domain || null
      };
    });

    const batchResults = await Promise.allSettled(batchPromises);

    batchResults.forEach((result) => {
      if (result.status === 'fulfilled') {
        enrichedLeads.push(result.value);
      } else {
        // Keep original lead if check failed
        enrichedLeads.push(batch[batchResults.indexOf(result)]);
      }
    });

    // Progress indicator
    if (options.onProgress) {
      options.onProgress(Math.min(i + concurrency, leads.length), leads.length);
    }
  }

  return enrichedLeads;
}

/**
 * Filter leads to only those WITHOUT websites
 * @param {Array<Object>} leads - Array of enriched leads
 * @returns {Array<Object>} Leads without websites
 */
export function filterLeadsWithoutWebsites(leads) {
  return leads.filter(lead => !lead.hasWebsite);
}

export default {
  checkWebsite,
  checkMultipleWebsites,
  generatePossibleDomains,
  enrichLeadsWithWebsiteCheck,
  filterLeadsWithoutWebsites
};
