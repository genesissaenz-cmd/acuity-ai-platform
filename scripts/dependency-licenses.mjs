import { readFileSync } from 'node:fs';

const manifest=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const {packages}=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
const direct={...manifest.dependencies,...manifest.devDependencies};
const inventory=['Package path\tVersion\tLicense\tRelationship\tScope\tPlatform optional'];
for (const [path,details] of Object.entries(packages).sort(([first],[second])=>first.localeCompare(second,'en'))) {
  if (!path) continue;
  const name=path.split('node_modules/').at(-1);
  const topLevel=path==='node_modules/'+name;
  inventory.push([
    path,details.version,details.license ?? 'UNREVIEWED',topLevel && Object.hasOwn(direct,name)?'Direct':'Transitive',
    details.dev ? 'Build/test' : 'Runtime',details.optional ? 'Yes' : 'No'
  ].join('\t'));
}
const result=inventory.join('\n')+'\n';
if (process.argv.includes('--check')) {
  const current=readFileSync(new URL('../docs/dependency-licenses.tsv',import.meta.url),'utf8');
  if (result!==current || result.includes('\tUNREVIEWED\t')) throw new Error('Review licenses and regenerate the dependency inventory.');
} else process.stdout.write(result);
