import { createRoot } from 'react-dom/client';
import { SpatialOverview } from './main.js';

const root = document.getElementById('acuity-spatial-overview');
if (!root) throw new Error('Spatial preview mount point is missing.');
createRoot(root).render(<SpatialOverview />);
