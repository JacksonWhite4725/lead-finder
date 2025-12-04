/**
 * Data Sources Index
 * Central export for all data source modules
 */

export * from './colorado.js';
export * from './florida.js';
export * from './yelp.js';
export * from './datagov.js';

import colorado from './colorado.js';
import florida from './florida.js';
import yelp from './yelp.js';
import datagov from './datagov.js';

export default {
  colorado,
  florida,
  yelp,
  datagov
};
