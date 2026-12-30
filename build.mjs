// Bundles the app and stamps in the version and repository address (both set by GitHub Actions).
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_NUMBER: run } = process.env;
const base = version.split('.').slice(0, 2).join('.');

await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  outfile: 'www/app.js',
  define: {
    __VERSION__: JSON.stringify(run ? `${base}.${run}` : version),
    __REPO_URL__: JSON.stringify(server && repo ? `${server}/${repo}` : '')
  }
});
