// Bundles the app and stamps in the version (from package.json) and the repository address (set by GitHub Actions).
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo } = process.env;

await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  outfile: 'www/app.js',
  define: {
    __VERSION__: JSON.stringify(version),
    __REPO_URL__: JSON.stringify(server && repo ? `${server}/${repo}` : '')
  }
});
