# Third-party notices

## PDF.js

Copyright 2024 Mozilla Foundation. Distributed under the [Apache License, Version 2.0](docs/vendor/LICENSE).

The source distribution includes the original minified browser and worker modules from pdfjs-dist 5.6.205 in `docs/vendor`. Upstream project [mozilla/pdf.js](https://github.com/mozilla/pdf.js).

The offline builder wraps the browser module in a private function and exposes only getDocument and PDFWorker to the viewer. It removes the worker module export, replaces import.meta.url with self.location.href and embeds the resulting classic worker as base64. The original copyright headers are retained. The standalone HTML includes the license in its pdfLicense template.
