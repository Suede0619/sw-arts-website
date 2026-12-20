// Serve the reader and fonts from the guide's own origin. No third-party scripts
// or remote services receive completed review fields.
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const source = 'node_modules/pdfjs-dist';
const dest = 'dist/team-review/vendor';
await mkdir(dest, { recursive: true });
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs', 'pdf.renderer.min.mjs']) {
  await cp(join(source, 'legacy/build', name), join(dest, name));
}
for (const name of ['pdf_viewer.css', 'images']) {
  await cp(join(source, 'legacy/web', name), join(dest, name), { recursive: true });
}
for (const name of ['LICENSE', 'standard_fonts']) {
  await cp(join(source, name), join(dest, name), { recursive: true });
}
