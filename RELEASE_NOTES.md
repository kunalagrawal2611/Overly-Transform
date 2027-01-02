# Overleaf Transform 2.16.0

January 1, 2027 · Stable release

- **Edit pairs** now shows the original and adjusted pages side by side. A page without a partner shows **No page**. Blank pages remain visible as white sheets.
- **Previous** and **Next** visit uncertain **By order** and **Unpaired** rows in reading order. The editor skips text matches and manual choices, shows your position and keeps the active row in view.
- **Set pair** adds your choice to the draft. **Discard selection** restores the current row. Only **Apply & rescan** changes the comparison.
- Saved v2.15.0 corrections still work with the same PDFs. Previews stay in memory. The default page-number comparison, matching rules, Markdown fields and correction file format are unchanged.

# Overleaf Transform 2.16.0-rc.1

Private release candidate · January 1, 2027

- Preview the original and adjusted PDF pages side by side in **Edit pairs**. The editor distinguishes a missing page from a blank page. If a preview cannot render, page selection still works.
- Use **Previous** and **Next** to visit automatic **By order** and **Unpaired** rows in reading order, including visually identical pages. Text matches and manual choices are skipped.
- Changing a page selector pauses navigation. **Set pair** updates the draft. **Discard selection** returns to the selected row. **Apply & rescan** updates the comparison.
- Saved v2.15.0 corrections still require the same two PDFs. Preview images stay in memory. The default comparison, matching rules, report structure and correction file format are unchanged.
- This candidate keeps the application behavior of dev.2.

# Overleaf Transform 2.16.0-dev.2

Private development build · January 1, 2027

- **Previous** and **Next** in **Edit pairs** move between automatic **By order** and **Unpaired** rows. The draft table highlights the selected row and keeps it in view.
- Changes to a selector pause navigation until you set the pair, return to the selected row or choose **Discard selection**.
- Viewing a row preserves pending draft corrections and **Undo load**. The controls update after each correction, removal, reset, import or undo.
- The matching algorithm, report fields and corrections format are unchanged.

# Overleaf Transform 2.16.0-dev.1

Private development build · January 1, 2027

- **Edit pairs** shows the original and adjusted PDF pages as you change either page selector. A missing page has an explicit placeholder.
- Each side renders independently at up to 512 pixels on the long edge. Number controls remain available if a preview fails.
- **Set pair** updates the draft. **Apply & rescan** updates the active comparison. Saved v2.15.0 corrections remain compatible with the same PDFs.

# Overleaf Transform 2.15.0

January 1, 2027 · Stable build

- **Smart alignment** can match pages by distinctive text after a page is added or removed. Page-number comparison remains the default. Check **By order** rows when text repeats or pages have little selectable text.
- **Edit pairs** previews manual matches and pages without a partner. Apply several corrections together, remove one or restore automatic matching. Pages stay in reading order.
- The viewer and Markdown report show both PDF page numbers and the reason for each pairing. Manual choices preserve independent label warnings.
- **Save corrections** and **Load corrections** let you resume a comparison with a local JSON file. Keep this file private. It contains page choices, counts and document fingerprints. Renamed PDFs work if their bytes are unchanged. These controls require Web Crypto.
- The stable app preserves the behavior of 2.15.0-rc.1. Existing correction files from dev.3 and rc.1 remain compatible.

# Overleaf Transform 2.15.0-rc.1

December 31, 2026 · Private release candidate

- **Smart alignment** pairs pages by distinctive text after insertions or deletions. Page-number comparison remains the default.
- **Edit pairs** lets you correct an automatic match, keep pages separate or restore the automatic comparison. The viewer and Markdown report show both physical page numbers.
- **Save corrections** and **Load corrections** use local JSON files tied to the exact original and adjusted PDFs. Saved dev.3 choices remain compatible. Review imported pairings before applying them.
- This candidate preserves the dev.3 app behavior. Image-only pages and recurring text may need manual pairing. The viewer keeps pages in reading order and does not perform OCR.

# Overleaf Transform 2.15.0-dev.3

December 31, 2026 · Private preview

- **Save corrections** downloads the manual page decisions shown in the editor, including pages intentionally left alone.
- **Load corrections** checks both PDFs by their exact bytes and page counts, then previews the saved choices. Renamed copies work. Reversed or modified PDFs are rejected.
- Use **Undo load** to recover the preceding draft or **Cancel** to leave the current scan untouched. Invalid files leave existing edits in place.
- The JSON file contains document fingerprints and page numbers, with no filenames, excerpts or PDF content. Keep it private. There is no automatic storage.

# Overleaf Transform 2.15.0-dev.2

December 31, 2026 · Private preview

- **Edit pairs** opens a preview after a Smart alignment scan. Choose which pages belong together or leave a page on its own. The preview preserves reading order and blocks duplicate assignments.
- Apply multiple corrections in one scan. The viewer and Markdown report mark corrected rows as **Manual**. Label warnings remain independent of manual decisions.
- Remove individual corrections, restore all automatic pairs or cancel the preview. Corrections last only for the current scan. Ordinary page-number comparison remains the default.

# Overleaf Transform 2.15.0-dev.1

December 31, 2026 · Private preview

- Select **Smart alignment** in PDF review to match pages by distinctive text after insertions or deletions. Page-number comparison remains the default.
- The viewer and Markdown report show both page numbers, how they were paired and which sheets appear alone. Check pairs marked **By order** when text is sparse, repeated or rearranged.
- Region arrows and label inspection follow the aligned pages. A page shift alone no longer creates a text move within an aligned pair.
- Added synthetic tests for mixed additions and deletions, ambiguous matches, cancellation, limits and page coverage.

# Overleaf Transform 2.14.1

December 30, 2026

- The IEEE demo and PDF comparison report explain why pixel counts may vary between browsers.
- Release tests check both bundled PDFs, the exact cutoff for counting pixels and the downloaded Markdown. The browser tests compare standalone and web output at two viewport widths in Chromium, Firefox and WebKit. Each engine has its own reviewed pixel counts.
- Each browser run also checks the sample conversion and opens the downloaded ZIP. The three engines run in separate CI jobs.
- A changed section, moved label, incorrect percentage or shifted region fails verification. The reference mode also catches single-pixel deviations from the expected count for each setting.
- The PDF renderer, the 32-level threshold and the conversion logic are unchanged.

# Overleaf Transform 2.14.0

December 30, 2026

- Choose **Compare PDFs** and **Find differences** to highlight changed areas and jump between them. The page list shows the percentage of changed pixels and identifies extra pages and page size differences.
- Use **Compare text** to review a distinctive passage that may have moved to another page. Choose **Back to pages** to return to the pixel comparison.
- Use **Inspect labels** to locate numbered figures, tables and equations. The viewer flags possible omissions, changed captions and newly blank areas near stationary labels. It can recognize some page moves and numbering changes.
- Select **Download report** to save a Markdown summary. It includes page and object numbers and excludes manuscript excerpts, filenames, images, formulas and raw logs.
- Try the built-in synthetic IEEE example without an account. Table I moves from page 1 to page 2 in the spanning layout.

Comparison runs locally in the browser. The scanner pairs pages by number. Reflow can change large areas of a page. A matching label cannot verify the contents of a figure, table or equation. Check scans, unnumbered objects and complex layouts manually.

# Overleaf Transform 2.13.0

December 29, 2026

- Compare two local PDFs and navigate them together. An absent page leaves a labeled empty pane.
- Inspect the built-in IEEE example or load a verified layout and attach the corresponding PDF and optional SyncTeX file for each side.
- Record a visual review in the comparison report after confirming both PDFs. Manual decisions remain available separately.
- Compare pages by number. Content that moves between pages still needs human review. Source areas are estimates and may be unavailable for ambiguous, rotated or cropped content.
- The IEEE demo now uses matching SyncTeX coordinates from clean Overleaf builds. Selecting a marker centers the chosen pane, and map status appears before the filename on narrow screens.
- All six synthetic projects recompiled on Overleaf. The vertical spacing notices lack source lines and stay available for manual review.
- To locate warnings, download output.synctex.gz from **View logs → Other logs and files** on Overleaf. Keep each PDF with its matching map. This optional step runs locally in your browser.

# Overleaf Transform 2.12.0

December 29, 2026

## Compare compiled layouts

- Compare an original conversion with up to three adjusted copies. Add each layout after checking its compiler log, or reopen a recovery package and its matching log.
- See page totals, counted pages, overflows and warning changes side by side. Set a venue limit to get a recommendation. The original can win, and equal results share a rank.
- Review provisional recommendations when vertical spacing notices have the same severity and frequency or package warnings match at inferred source lines after edits. Inspect the PDFs and logs before choosing.
- Copies over the limit with unmatched warnings stay visible without a rank. Ranking pauses if one of those copies becomes eligible.
- Record your choice separately in a Markdown report. Choosing a layout leaves the manuscript unchanged. Keep recovery packages private because they contain both projects and the original log.

## Validation

All 159 automated test groups passed on the release candidate. Six synthetic IEEE projects compiled on Overleaf without errors. In both test sets, the fitted table stayed on one page and the spanning table moved to page two. The second set deliberately triggered a package warning and a vertical spacing notice. The fitted copy ranked first provisionally and the review counts remained visible.

# Overleaf Transform 2.11.0

December 28, 2026

## Venue page limits in layout comparisons

- Enter a limit once for the original and adjusted copies. The browser and Markdown report show whether each copy fits and how many pages it exceeds the limit by.
- Use the log totals or enter a count for each PDF if the venue excludes pages. A missing second count keeps the check incomplete.
- Save the limit and original count in a recovery ZIP. Check restored settings and enter a new adjusted count when needed. Older apps require a package saved without the limit.
- For an over-limit spanning table, try fitting it to one column and review readability. The checker leaves layout decisions to the author.

## Validation

The release candidate passed 140 automated test groups. All three IEEE examples compiled on Overleaf with zero errors. With a one-page test limit, the fitted table stayed on page one. The spanning table moved to page two and the checker flagged the extra page. Both copies retained two intentional overflow warnings.

Recovery checks accepted all 51 matching exports and rejected 2,550 mismatched logs. The checker uses the venue limit you enter. Review the PDF and current submission rules before choosing a layout.

# Overleaf Transform 2.10.0

December 28, 2026

## Resume a layout comparison with two files

- Choose **Save recovery package** after downloading an adjusted layout. The package contains both project ZIPs and the original compiler log.
- Compile the adjusted project separately. Open **Resume a layout comparison** and select the recovery package and the adjusted log. The app checks the files, reconstructs the edits and matches the log to the export ID.
- Use **Separate files** to reopen an existing v2.9.0 comparison and save it as a package. Older v2.8.0 downloads without a checksum still require explicit compatibility and four files.

The package is unencrypted and may include manuscript text, author details and local paths. Keep it private. Upload only the adjusted project ZIP to your compiler. Inspect the PDF for changes made outside the downloaded files.

## Validation

All 134 automated test groups passed. The release candidate compiled nine fictional projects on Overleaf with zero errors. Seven packages reproduced the four-file reports. The app rejected 56 incorrect log pairings and 98 package and log swaps between the candidate and development builds.

The combined article cleared all four overflows on one page. Both IEEE examples retained two intentional overflows, and the spanning table added a page.

# Overleaf Transform 2.9.0

December 28, 2026

## Resume saved comparisons

- Reopen a comparison using the two downloaded ZIPs and their full logs. The app rebuilds the selected changes locally, including two-column tables and edits in included files.
- Detect accidental changes to the downloads or original log with a checksum in the layout ZIP. Confirm the adjusted log carries the expected export ID.
- Opt in to compatibility for older v2.8.0 downloads. The screen and saved report explain when a checksum was unavailable.
- The original conversion remains unchanged. No account, remote storage or browser history of manuscripts is required.

Use the original downloads and keep the log used to choose edits. Changes made inside an external editor may leave the ID intact. Inspect the PDF before relying on the result.

## Validation

All 122 automated test groups passed. Nine fictional projects compiled successfully in Overleaf during final validation. Seven adjusted comparisons recovered in fresh offline sessions. The app rejected 56 wrong log pairings and 21 changed or swapped inputs. A separate check rejected 28 mixed sets from different builds.

The combined article cleared all four overflows on one page. Both IEEE variants retained two intentional overflows. The spanning table added a page. Review the PDF and remaining warnings before deciding which layout to keep.

# Overleaf Transform 2.8.0

December 28, 2026

## Compare recompiled layouts

- Download selected layout edits, compile that ZIP separately and import its full log in the same browser tab. The app compares the original and adjusted builds.
- Review resolved, remaining and new warnings alongside page counts. Uncertain locations are flagged for review. Save a Markdown summary without paths, source excerpts, raw diagnostic text or the export ID.
- Each layout download has a fresh ID. The app rejects missing, duplicate and mismatched IDs, including logs from a previous download of the same edits. The original conversion remains unchanged.

Keep the tab open. An ID match helps prevent accidental mix-ups. It cannot detect later edits to the ZIP or a copied marker. Inspect the PDF for readability, equation numbering and page limits.

## Validation

The release candidate compiled eight fictional projects on Overleaf with pdfLaTeX. All six matching logs passed and all 42 incorrect pairings were rejected. The combined article went from four overflows to zero. Spanning an IEEE table added one page and left two known overflows for manual review.

---

# Overleaf Transform 2.7.0

December 27, 2026 · Layout review and selective repairs

- Import a successful compiler log to locate overflows in the converted source. Filter by object type and export a grouped report that omits filenames, manuscript text and raw messages.
- Preview line breaks for supported equations, proportional resizing for tables and figures, and full-width placement for eligible IEEE tables. Choose individual changes and download a separate ZIP. The original conversion stays available.
- Check complete package names in grouped and option-bearing declarations before proposing a change. Similar package names no longer qualify as amsmath or graphicx.

## Validation and limits

All 19 fictional projects compiled on Overleaf during release testing. The six original logs reproduced all 13 adjusted projects. The combined Article example went from four overflows to zero. The equation numbers and references stayed intact.

Review the PDF after recompiling. Fitting a table can make its text small, and both full-width IEEE examples added a page. The layout examples deliberately retain a long label and an unsupported equation for manual review. A matching filename does not prove the log came from the current source.

---

# Overleaf Transform 2.6.0

December 27, 2026 · Log-guided LaTeX repairs

## Review and apply repairs

- Import the full compiler log from the converted ZIP. Review the file, line and proposed preamble edit for each supported error. Choose which changes to apply, save repair notes and download a separate adjusted ZIP. The original conversion stays available.
- Add missing booktabs, multirow or amsfonts declarations when the source and compiler log agree. A simple math alphabet macro can qualify when the definition, expansion and call site match. The existing microtype adjustment remains available for standard articles.
- Use standard article, the tested IEEEtran 1.8b conference and journal templates, or the tested ICLR 2027 template. The browser checks venue support files locally. Unknown templates and ambiguous errors require manual review. Selected LNCS inputs qualify for article and ICLR repairs.
- Compile the adjusted ZIP separately and inspect its PDF, citations and layout. Check that your venue permits each package. The original readiness checklist describes the original conversion.

## IEEE conversion fixes

NeurIPS and ICLR inputs that inherit citation commands from their source style can now retain numeric citation support in IEEEtran output. Named author blocks separated by standalone venue commands are paired in rows. Inspect the final byline, affiliations, footnotes and reference formatting.

## Validation

- Three fictional projects reproduced ten missing-command errors on Overleaf. All three adjusted projects compiled with zero errors and warnings.
- Five archived manuscripts produced 14 successful local baseline builds. After deliberate package removals, eight adjusted copies matched their converted baselines on 119 pages at 108 dpi. Six experimental cases required manual review. Some baseline layouts still have overflow warnings.

---

# Overleaf Transform 2.5.1

December 26, 2026 · Accuracy and reliability

## Review checks

- Anonymous review recognizes some role descriptions and neutral software citations. It still flags a mismatched repository owner, another personal link on the same line or a matching byline name. Verify third-party references and self-citations manually.
- The log reader recognizes underfull boxes, missing characters, common Biber messages and additional wrapped diagnostics. Inspect each affected PDF. Loose spacing may be harmless. A missing glyph can change the meaning of a formula.
- A missing bibliography database now triggers review even when both inventories contain zero keys.

## Conversion fixes

- Support complete classic BibTeX lists prefixed by the standard alpha style's `\etalchar` definition. Keep the supplied reference bytes intact. In ICLR output, review the numeric citation fallback and supply a bibliography database for author–year formatting.
- Package referenced local TikZ libraries and remove obsolete ICLR, ICCV and LNCS switches in supported conversions. Recognize older NIPS submission styles. Protect supported conference abbreviations in moving captions.

## Validation

Four additional public manuscripts generated 16 article and ICLR drafts across anonymous and named modes. All compiled locally after the fixes. The new checks reported spacing, float and font warnings that still require visual review. The test set is limited and these results do not certify a submission.

---

# Overleaf Transform 2.5.0

December 24, 2026 · Stable release

## Submission readiness

Open the standalone HTML, convert the source and template ZIPs, then compile the exported project. Import its latest LaTeX or BibTeX log to update the checklist. The app processes manuscripts and logs in your browser. It leaves the converted project unchanged during review.

- **Project and build** flags preservation differences, missing dependencies and compiler errors. A generated PDF can still contain errors.
- **Page limit** compares a limit you supply with the PDF total or a manual count. A manual count takes priority until cleared or a new conversion starts. Check the venue's exclusions yourself.
- **Anonymity** screens anonymous output for names, contact details, disclosures and identifying links. It also compares up to 32 simple names from the beginning of the original main file with the converted TeX text. This comparison runs in memory and excludes bibliography files.
- **Citations and references** combines source checks with compiler messages.
- **Equations, tables and figures** highlights oversized content and overfull boxes. File and line hints can help locate issues across included files. Check estimates against the rendered page.
- **Template and formatting** highlights margin overrides, tight spacing, placeholders, required disclosures and inferred layouts.

Select **Download readiness report** for a separate Markdown checklist. It uses file numbers and line numbers and omits paths, source excerpts and raw diagnostic text. Full conversion reports and project files can contain identifying details.

## Known limits

The checker cannot certify anonymity or venue compliance. A job title can resemble a name, and a third-party repository link can look personal. Inspect figures, file metadata, self-citations, complex author macros and supplements manually. The checker cannot verify that an imported log belongs to the current revision. Recheck any separately adjusted ZIP.

The source scan reads .tex, .ltx, .bib and .bbl text files up to 2 MiB each, 12 MiB combined and 100,000 newlines per file. It reports skipped files. Each section lists up to 40 details. The log reader retains up to 100 diagnostics and groups repeats.

## Validation

The release candidate was tested on five fresh Overleaf builds. Four compiled without errors. The fifth deliberately produced both a PDF and an undefined-command error, which the checker marked **Fix first**. The stable build retains the tested conversion and review logic.

---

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
