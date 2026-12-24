# Overleaf Transform 2.4.0

December 23, 2026

[Open the converter](https://kunalagrawal2611.github.io/Overly-Transform/) or download the standalone HTML from the release. Load the original project and template ZIPs, choose the main files and submission mode, then review the report. Compile the exported copy separately. The app does not upload projects or run TeX.

## Layout

The converter can split adjacent matrix expressions in a recognized amsmath align macro and use a smaller local font for certain long vector expressions. It can also adjust column padding in dense tabulary tables, grouped subfigures, large fixed-width images and spacing before algorithm comments. Equation fitting and table or figure fitting have separate controls.

## Anonymous exports

The converter withholds simple acknowledgment and funding sections by default in anonymous mode. Authors can opt out for venues requiring disclosures. Complex blocks with citations, mathematics or unfamiliar markup may remain and need manual review. Rebuild named output from the original source.

Supported metadata cleanup includes direct PDF information commands, certain author macros, PNG text and uncompressed PDF figure author and local path fields in simple classic files. PDF offsets stay fixed. Unsupported metadata, signed or encrypted files, images of text, repository references, prose, file names and bibliographies can identify an author. Inspect the actual ZIP and compiled PDF before sharing.

## Review tools

The log analyzer can offer a separate adjusted ZIP for a recognized pdfTeX font expansion error. It preserves the original export. The optional local PDF comparison script highlights page-level changes. See the README for dependencies and usage.

## Validation

The stable build regenerated 28 conversions from seven papers. Their extracted files matched the tested projects byte for byte. Those projects compiled locally across 413 pages, with no compilation errors or overfull boxes. Four builds were repeated after the PDF cleanup. Every page rendered identically before and after that change. Fourteen Overleaf compilations covered 12 distinct cases. All reported zero errors and no overfull boxes. The automated suite passed 38 groups and the 48 regression fixtures retained their extracted contents.

The browser test used a 509-file synthetic project. All 11 preservation checks passed with default anonymity, optional disclosure retention and named output. We checked bylines and disclosures in the three downloaded ZIPs. The sample also passed at a width of 390 pixels and in the standalone HTML. The ZIP reader accepted 3,000 entries and rejected 3,001.

## Compatibility

Version 2.4.0 carries complete job-name bibliography lists in collision-safe TeX inputs for ZIP import. It also addresses legacy ACM metadata, empty captions left by spacing removal, forwarding citation definitions and numeric plainnat for some narrative citations. A finished PDF wrapper requires the editable manuscript. Review bibliography style, disclosures and venue requirements.
