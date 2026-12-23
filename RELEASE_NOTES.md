# Overleaf Transform 2.3.0

Stable release

## Using the release

Convert a source ZIP with its target template. Review **Compilation diagnostics** for missing files, circular inputs, unmatched environments, duplicate labels and unresolved citations. After compiling, open **Analyze a LaTeX or BibTeX log**. Paste the latest output or choose a log file to see errors, warnings, locations and suggested fixes. An available PDF can still contain compiler errors.

The converter works in browser memory. It does not run TeX or check which revision produced an imported log. Clear the log before sharing a report that could include sensitive paths or excerpts. Separate log imports do not enter the project ZIP.

## Changes since 2.2.0

- Added source checks and log analysis, including PDF page counts, overfull boxes and suggested fixes.
- Corrected package ordering for CVPR and Elsevier. ACM loads the source AMS symbol package only when the math font package has not already supplied those symbols.
- Corrected direct appendix references when converting to Elsevier and when converting from Elsevier back to ACM. The adjustment requires the relevant class definition and a directly labeled appendix section in the main file.
- Improved full-width float placement and Springer table handling. Narrow ICML 2027 verbatim blocks with 40–43 printable ASCII characters on the longest line use the template's small type size. Code text is preserved.
- Adjusted progress labels and download controls for narrow screens.
- Added a reproducible standalone HTML builder and regression tests for archive handling and multi-file conversions.

## Archive checks and round trips

The reader checks local records against the ZIP directory, verifies descriptors written after file data and rejects overlapping entries, ambiguous paths and unsupported entry types. Oversized inputs are rejected before the browser reads the entire file. The Elsevier-to-ACM regression test checks that the appendix reference retains its wording.

## Validation and remaining review

All 25 automated test groups passed, including 27 rejected archive inputs. All 48 synthetic conversions passed 11 preservation checks each. The 16 stress cases and all 10 changed legacy cases compiled locally without errors, unresolved references or overfull boxes on their final passes. Earlier Overleaf tests cover the same 16 stress project payloads. The 10 changed legacy outputs were verified locally.

- Review ACM figure descriptions and bibliography fields. The synthetic proceedings entry lacks publisher and address values. Supply accurate information where required.
- Check font substitutions and column balance in the intended compiler. The anonymous Elsevier example occupied 12 pages locally and 11 on Overleaf.
- Inspect ICML link anchors and Springer PDF bookmarks. Confirm that table and code sizing fits venue rules.
- Check author and affiliation placeholders, declarations, acknowledgments, citations, filenames, PDF metadata and assets before submission. References remain intact in anonymous mode. The checks cannot certify anonymity or venue compliance.

## Reproduce

Use Node.js 22 or later to run `npm test`. Build the offline copy with `python3 scripts/build-offline.py` and open the resulting file under `output/` in a recent browser. The web version lives in `docs/`. Neither version requires a server-side conversion service.
