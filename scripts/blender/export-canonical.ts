import fs from 'node:fs';
import path from 'node:path';
import { createSeedDatabase } from '../../src/mocks/fixtures/seedData';
import { buildCanonicalSpatialFacility } from '../../src/widgets/facility-viewer/spatial/model/canonicalFacility';

const seed = createSeedDatabase();
const canonical = buildCanonicalSpatialFacility(seed.areas, seed.equipment);
const outPath = path.resolve('scripts/blender/kinetiq_canonical.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(canonical, null, 2), 'utf8');
console.log(
  `[KINETIQ Spatial Export] Exported ${canonical.zones.length} zones, ${canonical.walls.length} walls, ${canonical.fixtures.length} fixtures, ${canonical.equipment.length} equipment nodes -> ${outPath}`,
);
