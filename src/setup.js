#!/usr/bin/env node

/**
 * Lead Finder Setup Script
 *
 * Creates necessary directories and configuration files
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

console.log(chalk.bold.blue('\n🔍 Lead Finder Setup\n'));

// Create directories
const dirs = ['data', 'exports'];
dirs.forEach(dir => {
  const dirPath = path.join(rootDir, dir);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(chalk.green(`✓ Created ${dir}/ directory`));
  } else {
    console.log(chalk.gray(`  ${dir}/ already exists`));
  }
});

// Create .env file if it doesn't exist
const envPath = path.join(rootDir, '.env');
const envExamplePath = path.join(rootDir, '.env.example');

if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log(chalk.green('✓ Created .env from .env.example'));
} else if (!fs.existsSync(envPath)) {
  const defaultEnv = `# Lead Finder Configuration

# Yelp API Key (Optional but recommended)
# Get yours free at: https://www.yelp.com/developers/v3/manage_app
YELP_API_KEY=

# Default settings
DEFAULT_STATE=CO
DEFAULT_RADIUS_MILES=25

# Schedule (cron format)
MORNING_SCHEDULE=0 7 * * *
EVENING_SCHEDULE=0 20 * * *

# Paths
EXPORT_DIR=./exports
DATABASE_PATH=./data/leads.db
`;
  fs.writeFileSync(envPath, defaultEnv);
  console.log(chalk.green('✓ Created .env file'));
} else {
  console.log(chalk.gray('  .env already exists'));
}

// Create .gitignore if it doesn't exist
const gitignorePath = path.join(rootDir, '.gitignore');
if (!fs.existsSync(gitignorePath)) {
  const gitignore = `node_modules/
.env
data/*.db
data/*.db-journal
exports/*.csv
.DS_Store
*.log
`;
  fs.writeFileSync(gitignorePath, gitignore);
  console.log(chalk.green('✓ Created .gitignore'));
}

console.log('\n' + chalk.bold('Setup complete!'));
console.log('\n' + chalk.bold('Next steps:'));
console.log(`  1. ${chalk.cyan('npm install')}           - Install dependencies`);
console.log(`  2. Edit ${chalk.cyan('.env')} file        - Add your Yelp API key (optional)`);
console.log(`  3. ${chalk.cyan('npm run pull')}          - Pull your first leads`);
console.log(`  4. ${chalk.cyan('npm run scheduler')}     - Start automatic pulls`);

console.log('\n' + chalk.bold('Commands:'));
console.log(`  ${chalk.cyan('node src/cli.js pull --state CO --city Denver')}`);
console.log(`  ${chalk.cyan('node src/cli.js export --state CO')}`);
console.log(`  ${chalk.cyan('node src/cli.js stats')}`);
console.log(`  ${chalk.cyan('node src/cli.js categories')}`);
console.log(`  ${chalk.cyan('node src/cli.js sources')}`);

console.log('\n' + chalk.bold('Yelp API (Optional):'));
console.log('  For business category search, get a free API key:');
console.log(`  ${chalk.blue('https://www.yelp.com/developers/v3/manage_app')}`);
console.log('  Then add it to your .env file.');

console.log();
