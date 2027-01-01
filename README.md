# Overleaf Transform

A browser-based utility for converting research manuscripts between LaTeX venue templates while preserving scientific content. The converter takes a source project ZIP and a target template ZIP and produces a separate LaTeX project ready to inspect and compile.

[Open the published version of Overleaf Transform](https://kunalagrawal2611.github.io/Overly-Transform/)

**Version 2.16.0** · [Published releases and offline downloads](https://github.com/kunalagrawal2611/Overly-Transform/releases)

To use the offline app, extract the ZIP and open `Overleaf_Transform_v2.16.0.html` in a recent browser. Conversion and log analysis run locally in your browser.

## Find differences in compiled PDFs

Select **Try IEEE example** to run the difference scan on two synthetic papers. To review your own work, select **Compare PDFs**, open the original and adjusted files, then click **Find differences**. The page selector lists each result. **Show differences** controls the purple overlay independently of the compiler warning outlines.

By default, page 1 is compared with page 1, page 2 with page 2, and so on. If a page was inserted or removed, select **Smart alignment** and run the scan. Changing the checkbox after a scan runs it again. The pair selector and report show both PDF page numbers. An empty pane indicates a page with no partner. Clearing a scan restores page navigation, and loading a new PDF resets the checkbox.

**Text match** means both pages shared distinctive phrases and each was the other's strongest match. **By order** means the viewer paired the remaining pages sequentially between matches. Check these pairs and any unpaired sheets visually. When confident matches conflict in reading order, the whole comparison uses page order. Scans, sparse text, repeated sections and major rewrites can defeat matching. No OCR is performed. The matcher samples up to 384 three-word phrases from the first 16,000 characters per page and falls back to page order if the combined text budget of four million characters runs out.

### Correct a page match

In **Edit pairs**, use **Previous** and **Next** to visit **By order** and **Unpaired** rows in reading order. The counter shows the current position or the total to review when a text match or manual row is selected. Controls stop at the ends and disappear when no uncertain rows remain. Visiting a row does not mark it complete. You can confirm the current pairing with **Set pair**. To keep a different selection, set it before navigating, or use **Discard selection** to return to the current row. Navigation preserves the draft and **Undo load**.

After a **Smart alignment** scan, select **Edit pairs**. Choose an original page and an adjusted page. Compare the two local previews, then select **Set pair** to update the draft. A blank PDF page appears as a white sheet. A missing page displays **No page**. If rendering fails, use the page numbers. Previewing a choice leaves the comparison and report unchanged. Choose **No page** on one side to keep a sheet separate. The preview updates the surrounding matches. Each page can appear only once, and pairs must follow reading order. Remove an existing correction before reassigning either of its pages.

Select **Apply & rescan** to recalculate visual differences and labels. The viewer and Markdown report mark your corrections as **Manual**. A corrected pairing does not resolve duplicate or missing object labels. Check those separately. To return to automatic matching, use **Edit pairs → Reset all → Apply & rescan**. **Cancel** discards only the edits made since opening the preview. Clearing or stopping the scan, replacing either PDF, changing modes or closing the viewer clears the active corrections. Saved files remain available.

### Save or restore corrections

In **Edit pairs**, select **Set pair** for each choice you want to keep. **Save corrections** downloads the manual rows in the preview as `page-corrections.json`. You can save before applying or reopen the editor after rescanning. Keep the file with the two PDFs. The app does not autosave.

To resume, open the same original and adjusted PDFs in the same roles and run **Smart alignment**. Select **Edit pairs → Load corrections** and choose the JSON file. Loading replaces the preview. **Undo load** restores the previous draft before you make another edit. Review the rows, then select **Apply & rescan**. If the preview already matches the active scan, no rescan is necessary. **Cancel** leaves the active scan unchanged.

The file contains a format version, both page counts, SHA-256 fingerprints of the exact PDF bytes and the manual assignments. It excludes filenames, PDF content and rendered images. A fingerprint can identify a known document, so treat the file as private. Renaming a PDF works. Recompiling or modifying it can change its bytes even when the page count and appearance stay the same. Load the original files or make new corrections for the updated PDFs. The checks identify the PDFs but do not authenticate the person who made the edits. Review imported choices before applying them.

Only automatic rows are recomputed from the current scan. A blank side is saved as JSON null. Each corrections file can be at most 32 KiB. Saving and loading require browser support for Web Crypto. If unavailable, manual editing still works.

### Review the comparison

Use the region arrows to jump between changed areas across the document. When a distinctive passage appears on a different page, **Compare text** opens both pages and outlines matching text in teal. Scroll each pane independently, then select **Back to pages** to return to the original comparison.

Open **Inspect labels** to find a numbered figure, table or equation. Blue outlines show the detected labels. A missing label or newly blank area can indicate a lost object. Confirm each finding visually, especially after reflow. The check depends on selectable text and can miss objects in scans or without recognizable labels.

For common two-column layouts, the viewer uses repeated lines on both sides of the page to estimate where the columns divide. It joins wrapped caption fragments and limits blank-area checks to the likely column. References in prose, multi-line equations and unusual layouts can still confuse the check. A moved label, a matched number or an empty warning list does not establish that the contents survived.

Choose **Download report** after the scan to save a Markdown summary of page changes, possible moves and label findings. It includes object numbers and page locations. Filenames, excerpts, formulas and images stay out of the report.

For each pair, the engine compares equal-size pages rendered at up to 108 dpi with a two-million-pixel cap per page. A pixel counts once when any RGB channel changes by at least 32 levels. The percentages refer to the entire raster, including margins. The viewer shades matching positions on both sides in 8 × 8 pixel tiles. A purple area on blank paper can mean the other copy has visible content at that location.

Browsers can position letters and smooth thin lines differently. A shade near the cutoff can change the pixel count. For repeatable counts, use the same browser version and rendering settings. Check page counts, changed regions, moved text and object labels separately.

A moved paragraph or a font substitution can produce changes. Small or low-contrast edits may fall below the threshold. Extra pages, page size differences and render failures receive separate labels. A text match can suggest a move but cannot establish that an entire figure, table or paragraph survived. Image-only content requires manual review. It has no effect on recommendations, decisions or exported projects.

Run `npm test` for the core checks. The files `docs/pdfdiff.mjs`, `docs/regions.mjs`, `docs/pdfobjects.mjs` and `docs/diffview.mjs` implement comparison, region grouping, text matching, label review, reporting and display. The offline builder bundles all four.

## Review PDFs side by side

Select **Try IEEE example**. Page 2 shows the extra page caused by the spanning table. Switch to **Show fitted table** to see the one-page alternative. The numbered outlines come from the matching Overleaf SyncTeX maps. They estimate a typeset area for each overflow.

**Compare PDFs** opens two local documents with shared page or pair navigation, zoom and optional linked scrolling. For a recorded decision, add a verified layout under **Compare compiled layouts**, select **Review PDFs** and open both PDFs. Check the files against their builds before confirming your choice. Page counts catch some mismatches but cannot prove that a PDF belongs to a particular export.

For verified layouts, **Add map** accepts an optional SyncTeX v1 file from each build. In Overleaf use **View logs → Other logs and files → output.synctex.gz**. Keep each file with the PDF from the same compile. Matching source lines can show approximate areas for overflows and spacing warnings. Review any unmarked warnings manually. The viewer limits each PDF to 32 MiB and 500 pages. Each map is limited to 8 MiB on input and 16 MiB expanded. See [third-party notices](THIRD_PARTY_NOTICES.md) for the bundled renderer.

## Compare compiled layouts

1. Open the web app or the standalone HTML. Compile two or three adjusted copies from one original conversion. Keep each matching log. With a saved package, open **Resume a layout comparison**, load the recovery ZIP and its adjusted log, then choose **Verify and compare**.
2. Select **Add to comparison** after each verified build. The same action is available directly after checking a new layout export. Reuse exactly the same original ZIP and original log. Older copies without recovery checksums can still be reviewed individually.
3. Set a shared venue page limit. For exclusions, enter counted pages for every copy, including the original. Each column shows the last added snapshot. Remove a column and add its export again to update it.
4. Inspect the PDFs. Match the short ZIP code in the column to your download. **Choose** records your preference in the Markdown comparison report. You can choose a different copy from the recommendation. No files are modified. Adding, removing or recounting resets this decision.

The app ranks copies by pages over the limit, new notices, worsened groups, remaining overflows, other warnings, loose spacing, counted pages and total pages, in that order. Equal outcomes share a rank. The original is eligible. A recommendation requires a unique first place within the limit, complete counts and no detected new or worsened warnings in the recommended copy.

**Provisional recommendation** means the app used indirect evidence for a copy within the limit. For vertical spacing notices without line numbers, it requires the same number at each severity. Check page breaks in both PDFs because the locations can differ. For package warnings, it requires the same message and frequency at the same inferred file and unchanged line after mapping edits. Check those messages in the logs. The review count includes notices from both logs.

**Ranking is paused** when a copy within the limit still has unmatched warnings. A copy over the limit with unmatched warnings stays visible without a rank. Raising or removing the limit, or changing counted pages, immediately rechecks which copies need review.

The comparison keeps summaries, page inputs, local identifiers and source filenames for matching SyncTeX records in the current tab. Closing the viewer clears the loaded PDFs and their maps. Clearing input files preserves those snapshots. Use **Clear comparison** to discard them. Reports omit names of files, export IDs, manuscript text and raw log lines. ZIP checksums detect accidental mismatches. They cannot establish what was compiled remotely or assess readability.

## Check the venue page limit

1. Enter the current venue limit in **Submission readiness** or the comparison panel. After compiling the adjusted copy, load its full log. The comparison checks each PDF against the same limit, including cases where both PDFs already exceed it.
2. If the venue excludes any material, count the applicable pages in **each** PDF and enter both counts. The app keeps the PDF totals visible and waits for both counts before giving a verdict. Clear both counts to use the totals again.
3. Review the result and save the Markdown report. When a spanning table adds a page beyond the limit, try the one-column option and inspect the recompiled PDF for readability. The app does not infer venue rules or change the manuscript to meet a limit.

A package saved with a limit includes the limit and optional original count. Use v2.11.0 or a later compatible build to reopen it. A new adjusted log always needs its own manual count if exclusions apply. Settings are editable, protected by the ZIP integrity check and separate from project verification. Verify them against the current call for papers. Leave the limit blank to save a package compatible with v2.10.0. Older packages still open with the limit blank.

## Save a layout comparison for later

You can resume with two files. The recovery package keeps both projects and the original compiler log together. You only need to add the log from compiling the adjusted copy.

1. Download an adjusted layout ZIP. Choose **Save recovery package** in the comparison panel before closing the tab. Both filenames share the first eight characters of the export ID.
2. Compile the adjusted project ZIP. Keep the full compiler log from that exact download. Keep the recovery package on your device, outside the compiler.
3. Reopen the app and expand **Resume a layout comparison**. Choose **Recovery package**, select the unopened recovery ZIP and the adjusted log, then choose **Verify and compare**.
4. Review the page count, warning groups and PDF. You can save a summary and then **Clear files**. Clearing the form leaves your downloaded files on disk. Recovery is read-only and does not repeat the original preservation checks.

The unencrypted package contains both exact project ZIPs and the original log text encoded as UTF-8. It may include confidential manuscript content, author details and local paths. Keep it private. Each project ZIP can be up to 180 MiB and each log up to 4 MiB. Large files can require substantial browser memory. The app keeps no persistent history.

### Separate files and older downloads

Choose **Separate files** to select both project ZIPs and their full logs. Use the original downloads and the log used to select the edits. A rename is fine. Recompiling, repacking or repeating a conversion can change the log or archive bytes. If you pasted the log, save the same text in UTF-8. After a successful check of a v2.9.0 comparison, choose **Save recovery package** to simplify future comparisons.

For an unmodified v2.8.0 layout ZIP, enable compatibility explicitly. The app can verify the reconstructed project and export ID, but cannot check an absent checksum. These downloads remain separate. A present checksum must always match.

### What gets checked

A comment in the adjusted project ZIP holds a version and a combined SHA-256 checksum over both project archives and the original log text. The calculation normalizes log line endings, trims trailing whitespace and excludes the comment itself. The app checks the package structure and each entry’s CRC, reconstructs the selected edits, checks every project file and matches the adjusted log to the ID in the layout source. Use the offline HTML or HTTPS for Web Crypto support.

These checks detect accidental changes. They cannot authenticate a file or prove what an external compiler read. Inspect the resulting PDF.

## Compare a recompiled layout copy

1. Convert the source ZIP with its target template. Compile the original output and import the full successful log in **Compilation diagnostics**.
2. In **Preview layout repairs**, select at least one supported equation, table or figure edit. Download the adjusted ZIP. The comparison panel shows its filename with the first eight characters of its ID. Leave this browser tab open with the same choices for a quick comparison.
3. Compile that exact ZIP separately using the same compiler. In **Compare the recompiled copy**, choose or paste its full log. Keep the original log above.
4. Check page count, overflow, loose spacing and other warnings. **Save comparison report** exports all groups to Markdown using file numbers from the original project. It omits the export ID, source paths, excerpts and raw compiler messages.

**Resolved** means a notice no longer appears at the mapped location. **Remaining** means it still appears, even if its width changed. **New** means the adjusted build has an unmatched notice. A larger measured excess gets a separate flag. Uncertain locations can require manual review on either side. Repeated groups show the largest excess. The original checklist and ZIP stay unchanged.

The app compares successful layout exports. It does not compare package repair builds that start with errors. The app uses the selected changes to account for shifted lines and treats a rewritten block as one location. It checks the root, engine, class, detected inputs and resizing setup. The full log must also contain one matching export ID. Every layout download gets a fresh random 128-bit ID, even if the selections are unchanged. The ZIP writes it to the compiler log on the existing document boundary line. Original conversion and preamble repair ZIPs stay unmarked.

**Quick comparison** remembers the latest ID until the tab closes. Unmarked logs and logs from previous downloads cannot serve as the adjusted log for this check. An ID alone cannot detect later edits or a copied marker. Use the recovery panel to verify saved files. Always check the PDF, equation meaning, readability and venue page limit.

A new conversion, changed baseline log, different edit selection or fresh layout export clears the earlier comparison. Each log is limited to 4 MiB and 150,000 lines. The comparison supports up to 2,000 layout groups and 2,000 distinct other warnings per log. It cannot detect every compiler diagnostic.

## Review and fix layout overflows

1. Convert a project, download its ZIP and compile it separately. Import the full successful log for that exact conversion in **Compilation diagnostics**.
2. In **Layout review**, filter warnings and inspect their source lines. A line number can identify the end of a display. Confirm the revision and location before editing.
3. In **Preview layout repairs**, expand the before and after views. Select only the changes you want. All layout choices start unchecked.
4. Download the adjusted ZIP. The comparison panel shows its filename with the first eight characters of its ID. Recompile and inspect readability, page count, equation numbering and references. Keep the original ZIP as the baseline. The diagnostic panel still describes that original.

A matching log is required for suggestions. The browser checks the root, compiler summary and template, but cannot establish log completeness or the exact source revision. Use the complete log from one run. Mixed runs and mismatched roots pause source matching.

### Equation line breaks

Compile the converted ZIP and import the full successful log from that exact version. In **Preview layout repairs**, inspect the suggested LaTeX and select each change separately. When at least one equation is selected, **Download layout ZIP** exports a separate copy. You can combine these changes with table and figure edits.

The planner keeps the display environment and inserts an amsmath gathered block. It places independent definitions on separate lines or continues an expression at a top-level operator without scaling the formula. It requires an explicit amsmath import. The existing conversion option for wide matrix and vector displays is independent of this log-based review.

Complex alignments, manually tagged displays, ambiguous locations and unsupported constructs can still be inspected in Layout review. Check mathematical meaning, numbering, cross-references and page count after compiling. The preview cannot measure the typeset width or verify a log's exact revision.

### Fit tables and figures

1. Convert the project, compile the converted ZIP and import that exact build’s full log in **Compilation diagnostics**.
2. Under **Preview layout repairs**, inspect the shared preamble addition and the before and after source for each candidate. All choices start unchecked. Select the objects to change. For eligible two-column IEEE tables, you can choose **Use both columns** to allow more space.
3. Choose **Download resized ZIP** and compile that copy separately. The original conversion and its diagnostics remain available. Compare both PDFs for readability, page count, figure labels and venue requirements.

LaTeX measures the selected content once and scales it proportionally to 98% of the line width only when it overflows. Captions stay outside the wrapper. Using both columns changes an eligible table to a starred float and may add a page. Fitting a wide table into one column can make text too small.

A supported project must pass all 11 preservation checks. The planner requires a complete successful log and a matching root, class and supported template. A filename cannot verify the exact revision. At most 40 objects are offered. Simple centered tables, single images and certain boxed panel rows are eligible. Check complex objects, nonstandard environments and ambiguous lines manually. Return to the original conversion to revise your selection.

### Layout report

The layout report is read-only. Resizing requires a separate selection and download.

1. Convert a project and compile the exported ZIP. In **Compilation diagnostics**, import that build’s full log.
2. When the log contains overfull boxes, oversized floats or underfull boxes, **Layout review** groups repeated notices by type and location. The numbers in the filter count groups. The summary counts individual notices. The largest measured excess appears first. Underfull boxes indicate loose spacing and may be harmless.
3. Filter by object type and choose **Inspect converted source**. Highlighting follows the compiler’s line numbers, which can point to the end of a block. Inferred filenames come from nested TeX inputs. Verify the block in the PDF before editing.
4. Choose **Save layout report** to export the grouped review with file numbers. The report omits filenames, source text and raw log messages. The general conversion report may contain those details.

Source matching pauses for mixed runs or a different main file. A matching filename alone cannot establish the revision. Output-routine notices without a source location stay unassigned. Group details are limited to 2,000 groups. The source scan skips unsupported files, files over 2 MiB, files above 100,000 lines and data beyond the 12 MiB scan budget. Saving the report leaves the project unchanged.

## Automated LaTeX error repair

1. Convert a manuscript to a standard article, a supported IEEEtran template or the tested ICLR 2027 template. Download the ZIP.
2. Compile it and import the current compiler log in **Compilation diagnostics**. Review the file, line and exact proposed preamble changes.
3. Select the changes you want and choose **Download adjusted ZIP**. **Save repair notes** records the selected edits separately without filenames, manuscript excerpts or raw log text.
4. Compile the adjusted copy separately. Inspect the new log, fonts, tables, equations, line breaks and PDF. The app keeps the original conversion and its checklist unchanged.

The repair workflow can add booktabs for table rules, multirow for cells spanning rows, or amsfonts for mathbb and mathfrak. The microtype font-expansion adjustment remains limited to standard articles. Each edit comes from a fixed rule. The browser does not execute TeX or install packages. Input tracking can infer a file from a traditional TeX log. Confirm it before downloading.

Automatic edits require passing preservation checks, a supported preamble and matching evidence. For IEEEtran and ICLR, use the complete log. The browser checks the local class or style files against the exact versions tested. It uses Web Crypto locally. Modified or unknown editions stay available for manual review.

| Repair profile | Tested setup |
| --- | --- |
| Standard article | Standard article class, no local replacement |
| IEEEtran 1.8b | Bundled IEEEtran.cls, conference or journal option |
| ICLR 2027 | Tested iclr2027_conference style with its bundled fancyhdr and natbib files |

The log must name the matching document class for venue-specific edits. The chosen template can still impose package restrictions. Unknown commands, unsupported templates and ambiguous input need manual review. Tooling cannot verify the log belongs to an identical project revision. Clear it after changing files.

The repair engine also recognizes a simple math alphabet macro when its source definition, expansion in the log and call site agree. A limited exception allows an LNCS manuscript converted to a standard article or verified ICLR template when all preservation checks pass and a complete log is available. Other experimental conversions still need manual review.

## Submission readiness

After conversion, **Submission readiness** brings together six checks for the build, page limit, anonymity, references, layout and template settings. Download the checklist to keep review notes separate from the manuscript. Compile your project in Overleaf or with a local TeX installation.

The checker distinguishes underfull boxes (loose spacing) from overfull boxes (content extending outside its allotted space). Missing characters prompt a font and symbol check. Repeated messages are counted together. The log reader also recognizes common Biber diagnostics. Verify the rendered text, equations, figures and bibliography before submitting.

For the best location hints, paste the complete raw LaTeX log from the matching build. An explicit file and line take priority. For unqualified overfull boxes, the checker uses nested TeX input markers and known equation, table and figure environments. It labels estimates and leaves ambiguous locations unresolved. Repeated PDF page group warnings share one checklist entry. Inspect the figures and transparency in the compiled PDF.

In anonymous mode, the checker compares simple names from the original byline with the converted TeX text in memory. It also screens for authorship and correspondence statements, affiliation fields, masked email addresses, PDF author dictionaries and personal or project links. A flag points to a line for inspection. The checklist does not edit the ZIP. Inspect self-citations, unusual links, figures and file metadata manually. Third-party links and job titles can still trigger warnings.

1. Convert the original ZIP with the venue template. Check the selected main files, mode and any required statements.
2. Compile the exported ZIP separately. Expand **Analyze a LaTeX or BibTeX log** and load the latest log for this revision. A pasted excerpt may omit errors. Each new analysis replaces the previous one.
3. In **Submission readiness**, set **Venue page limit**. The default is the entire PDF length reported by LaTeX. If a venue counts only part of the manuscript, enter that number in **Counted pages**. Leave the field empty to return to the log total. A manual count remains until edited or a new conversion starts.
4. Expand flagged rows to locate issues. **Fix first** marks build errors, preservation differences and over-limit page counts. **Review** calls for judgment. **Needs input** indicates missing evidence. **Checked** applies only to the available automated checks. Inspect the rendered PDF and official instructions.
5. Choose **Download readiness report** to save a separate Markdown checklist. File numbers follow the **Included project files** list. The checklist excludes raw names, paths, titles, excerpts and log messages. The full conversion report can contain identifying information.

## Layout and anonymity changes in v2.4.0

See [the release notes](RELEASE_NOTES.md) for equation and table fitting, acknowledgment handling, figure metadata and review limits. The app runs in the browser. After conversion, paste the latest compiler output under **Analyze a LaTeX or BibTeX log**. A matching pdfTeX expansion error may enable **Download adjusted ZIP**. Compile that copy separately.

### Review copies

Select **Anonymous review** to withhold simple acknowledgments and funding statements. Uncheck **Withhold acknowledgments and funding** if the venue requires them during review. Complex material, including cited acknowledgments, may remain. Check the report, the exported files and the compiled PDF. Keep the original manuscript to generate the named version.

**Fit wide equations** changes supported align macros in single-column article and ICLR drafts. **Fit tables and grouped figures** adjusts eligible tables, grouped images and algorithm comments. Review small print, equation numbering, margins and the venue's minimum font size. The converter does not run a TeX compiler.

### Compare local PDFs

Use Python 3.10 or later with PyMuPDF and Pillow installed. Run the following command from the project directory. Use a fresh output path.

```sh
python3 scripts/compare-pdfs.py before.pdf after.pdf comparison.html
```

The report pairs pages by ordinal position, embeds the rendered pages and highlights changes of 32 or more levels in any RGB channel at 72 dpi. Different page dimensions and unmatched pages are shown separately. Reflow, new line breaks and font rendering all affect the result. The percentage measures changed page pixels, not accuracy. Keep reports private. The script accepts unlocked PDFs up to 100 pages and 100 MiB each.

## v2.3.0 changes

The ZIP reader checks paths, file types, matching local and central records, streaming descriptors, sizes and checksums. It accepts conventional ZIP32 with stored or raw DEFLATE entries. Each uploaded archive and its expanded contents are limited to 180 MiB each, with at most 3,000 entries including folders and 80 MiB per expanded entry. Re-export inconsistent files as standard unencrypted ZIP32 archives. Keep a copy of the original.

An Elsevier-to-ACM conversion now restores the word “Appendix” when the original class supplied it for a direct section reference. Check differently formatted labels, macros and appendix references in other languages manually.

This build checks which math package acmart loaded at compile time. It uses the appendix prefix supplied by compatible elsarticle classes and applies the template’s small size to standalone ICML 2027 verbatim blocks with 40–43 ASCII characters on the longest line. Inspect the rendered code and verify venue typography before submission. Narrow screens stack progress labels and download controls.

After conversion, **Compilation diagnostics** lists likely errors with paths, line numbers and suggested fixes. The scan follows included files and checks missing dependencies, circular inputs, environment nesting, labels, citations, duplicate database keys and selected package conflicts. The results are heuristic because classes and macros may supply definitions at runtime.

Compile the exported project in Overleaf or a local TeX installation. Open **Analyze a LaTeX or BibTeX log** and choose the latest .log or .blg file, or paste compiler output and select **Analyze log**. The reader distinguishes errors from warnings, including overfull boxes, and shows the PDF page count when present. A PDF can be generated even when compilation reports errors.

Logs stay in memory. Only the current log's diagnostic summaries go into the downloaded report. Clear the log before sharing the report if filenames or error messages contain private information. The project ZIP never includes the imported log. File selection, pasted text changes and new conversions invalidate prior log results. Limits are 4 MiB of UTF-8 text and 150,000 lines. The reader shows up to 100 findings, prioritizes errors and groups repeated messages. It cannot verify that the log matches the current revision or detect every TeX diagnostic.

This release addresses CVPR deferred cleveref options, Elsevier numerical hyperlink package ordering, full-width floats in two-column layouts and the Springer Nature native threeparttable wrapper. With table reflow enabled, the converter may remove an incompatible scaling wrapper around a complex Springer table while retaining the original tabular content. Inspect the resulting width. The reader never applies arbitrary edits from a compiler log.

The automated tests include synthetic projects with 24 and 120 station files, nested inputs, custom macros, multiple bibliography files, grouped tables, cross-references and literal code. The tests require no TeX installation. For independent compilation, use a suitably isolated TeX environment.

## v2.2.0 changes

This release adds template-native draft generation tested with the actual CVPR 2027, ICML 2027, ACM acmart 2.19 (proceedings), Springer LNCS 2.25 and Elsevier elsarticle 3.4c (numerical, author-year and numbered-name bibliography examples) templates. Twenty-two fictional source-to-template layouts and both ICML-to-LNCS round-trips compiled on Overleaf with zero LaTeX errors after fixes. Ten selected cross-template round-trip layouts compiled (eight locally, two on Overleaf). These tests are not a universal compatibility guarantee.

The new adapters remain explicitly experimental. Named ACM output uses an incomplete `nonacm` draft with placeholders for missing author and rights information. Elsevier named output retains the uploaded preprint layout; it is not a typeset publisher final. LNCS uses generic anonymous front matter when no native review mode is present. The latest LNCS round-trip fix uses the template’s native theorem/proof machinery and newtxmath AMS symbols instead of conflicting source packages. Custom amsthm theorem declarations require manual migration; review mathematical glyphs and remaining nonfatal compiler warnings. Some source formats and rich metadata require manual verification. Follow the supplied venue's specific instructions before submitting.

## v2.1.1 changes

- ICLR conversion keeps the title page free of top-positioned floats before the title, without changing float content or later placement specifiers.
- Standard article conversion removes a recognized redundant IEEE corresponding-author asterisk while retaining affiliation notes and TeX comment line breaks.
- A fictional manuscript was converted into ICLR 2027, Springer Nature December 2024, standard article, and an unfamiliar synthetic class in named and anonymous modes: all eight ZIPs imported and compiled on Overleaf with no compilation errors. Springer produced nonfatal font-substitution warnings. This is a tested fixture, not a guarantee for every manuscript or template.

## Getting started

1. Export your source paper as a ZIP with its `.tex`, bibliography, figures and dependencies.
2. Download the desired venue's LaTeX template as a ZIP, including its sample `.tex` document and style files.
3. Open the converter, select the two archives, and choose anonymous review or named/final mode.
4. Review the detected conversion plan; explicitly approve the experimental mode if the template has no established adapter.
5. If a target AI-use disclosure is detected, review the uploaded template instructions and exact editable LaTeX snippet. Explicitly choose whether to include it or omit it.
6. Convert the manuscript, review the preservation checks and download the output ZIP and report.
7. Import the converted ZIP into Overleaf or another LaTeX editor. Compile and inspect the result before submitting.

Use the built-in synthetic examples to try adapter or unfamiliar-template conversion without supplying any research files.

### Run locally

No web service, account, API key, build step or npm dependencies are required. Serve the static application with Python 3:

```sh
python -m http.server 8000 --directory docs
```

Open <http://localhost:8000> in a recent browser that supports raw DEFLATE streams. If your Python executable is named `python3`, use that instead.

### Build the standalone HTML

Run `python3 scripts/build-offline.py` from the project root. Open the resulting HTML in `output/` in a recent browser. The builder uses the Python standard library and packages the same modules and styles with content security policy hashes. An optional first argument sets the output directory.

### Host on GitHub Pages

The `docs/` directory contains the complete static site, including a `.nojekyll` file. Configure GitHub Pages for the repository's default branch with `/docs` as the publishing folder.

## Supported templates and template-driven drafts

| Mode | Template families |
| --- | --- |
| Established adapter | IEEEtran, standard article, ICLR, NeurIPS |
| Experimental template-driven | Springer LNCS (`llncs`), Springer Nature (`sn-jnl`), Elsevier (`elsarticle`, CAS), ACM, CVPR/ICML and other custom classes |

The converter inspects the selected template's actual class, packages, title and author commands, abstract form, keyword declarations, bibliography style and column indicators. It retains the supplied class/style files instead of recreating them. Unique nested bibliography styles are relocated when needed by the class; legacy encoding is normalized only in recognized full-line comments, and non-UTF-8 active code is not silently reinterpreted. Established adapters remain the default for known layouts. Experimental conversion is explicitly opt-in and is always marked for review.

Springer Nature December 2024 (sn-jnl v3.1 example package, Math and Physical Sciences numbered references) has been tested against the actual journal template, including class-managed bibliography, legacy comment encoding, structured authors, named affiliation groups and URL-safe references. Springer LNCS 2.25, Elsevier elsarticle 3.4c, CVPR 2027, ICML 2027 and ACM acmart 2.19 have also been exercised using their actual uploaded templates and synthetic manuscripts in both named and anonymous modes. Other journal-specific class versions, citation styles and policies need verification. Generic conversion uses literal front matter, and does not execute macros or guess unprovided affiliations. For Springer Nature, explicitly named IEEE affiliation-note groups may be mapped using unique name/initial matches; ordered email lists are associated by position and flagged for verification. Names without explicit given-name/surname tags are split heuristically and must be checked. Unmapped affiliation/contact details are kept as separate text for named drafts, and the original metadata declarations are retained in named-only comments. Unknown preamble definitions may require manual migration. The generated output is a draft, not a guarantee that arbitrary TeX will compile. BibLaTeX/Biber workflows remain unsupported.

### Table layout review

Supported full-width resizebox tables with simple columns are reflowed into content-aware wrapping columns. Long descriptive cells receive flexible space, citation-bearing headings retain minimum widths, and numeric cells retain compact alignment. Row spacing is applied locally without altering table-cell text or numerical values. Whole-table group headings are preserved; partial spans, multirow, nested or unusual-width tables are retained for manual review. Disable table reflow to keep the original tabular structure. Optionally hide colored hyperlink borders while keeping citations and URLs clickable. Check the rendered tables in the compiled target PDF before submitting.

### AI-use disclosure review

When a supported target example contains a recognizable AI-use statement, the converter shows the supplied template instructions and an editable LaTeX starter before conversion. Choose **Include this text** to insert the exact edited snippet or **Do not include** to leave it out. A required-but-omitted declaration is recorded as a warning; no assumptions about actual AI use are made. An existing source disclosure is preserved instead of duplicated, including statements in reachable input files. Detection is heuristic, so verify the venue requirements and disclosure accuracy manually.

## Privacy and safety

Archive processing and conversion take place in browser memory. The application does not upload manuscripts, persist them to local storage, or execute LaTeX. It checks archive paths, size limits, checksums and dependencies. No real manuscripts or third-party venue template files are bundled in the repository.

Anonymous mode removes recognized author metadata and can withhold repository links. It does **not** guarantee full anonymity: inspect the manuscript text, acknowledgments, references, filenames, supplemental materials and embedded asset metadata yourself.

## ZIP export and upload troubleshooting

The exported project uses conventional ZIP32 headers, DEFLATE compression where useful, and explicit folder entries. Every exported file is compared byte-for-byte after reopening the generated archive. Warnings cover published Overleaf upload limits and potentially unsupported editable text characters; these are advisory, not a guarantee of acceptance.

Download the ZIP (not the separate report) and use Overleaf's **New Project → Upload Project**. If it still fails, consult the [Overleaf upload troubleshooting guide](https://docs.overleaf.com/managing-projects-and-files/uploading-a-project). For a large project, import a smaller starter project and add files separately. Do not remove referenced assets without checking dependencies.

## Validation

The converter compares citations, labels, cross-references, figure references and files, figure/table environments, literal tabular cell blocks, display equations, BibTeX files and bibliography keys. The report identifies preservation issues and other items that require attention.

Passing the static checks does not establish compilation success, page-limit compliance, identical scientific meaning, or venue-policy compliance. Always compile and inspect the output.

## Development

```sh
npm test
```

Node.js 22 or newer is required to run the tests. The automated test suite uses synthetic fixtures to exercise template adapters, anonymous and final modes, dependency selection, and ZIP validation.

### IEEE rendering checks

Run `npm run test:reports` with Python 3.10 or later to test the report checker without a browser. For the complete release suite, install Python Playwright 1.62.0 in a dedicated environment and install its browser engines. You can select compatible binaries with `CHROMIUM_PATH`, `FIREFOX_PATH` and `WEBKIT_PATH`.

```sh
python3 -m pip install playwright==1.62.0
python3 -m playwright install chromium firefox webkit
npm run test:release
```

The suite builds the standalone app and serves the web app on loopback. Each profile runs both builds at 1280 and 360 CSS pixels. The four cases must produce byte-identical Markdown within that profile. Every run checks the six region boundaries, cross-page text match, three labels, report content and sample conversion ZIP. The app has no runtime dependency on Playwright.

| Linux reference engine | Setting | Page 1 changed pixels |
| --- | --- | ---: |
| Chromium 158.0.8127.0 | Default or full hinting | 20,868 |
| Chromium 158.0.8127.0 | No hinting | 21,012 |
| Chromium 158.0.8127.0 | Slight hinting | 21,028 |
| Firefox 153.0 | Default | 20,940 |
| WebKit 26.5 | Default | 20,940 |

- `npm run test:render` runs all 24 cases. Use `npm run test:render -- --engine firefox` to run one engine. CI runs each engine independently. Each engine accepts only reviewed counts for the exact PDF pair. Chromium also recognizes two reviewed live counts, 21,027 and 21,029. The latter came from five line-edge pixels crossing the 32-level cutoff relative to slight hinting. Three entered the count and two dropped out. Unknown counts stop the run for review.
- `npm run test:render -- --pinned --output output/ieee` requires the reference browser versions and the exact count for each setting. Supply a new output directory for each run.
- `python3 tests/ieee/verify_ieee.py --engine webkit pdf-comparison.md` compares a download with the selected engine’s default reference. Exit code 0 means an exact match. Code 1 flags a pixel-only difference. Code 2 indicates malformed input, a structural change or a read error. Without an engine argument the checker uses Chromium. Only the browser tests can check on-screen geometry.
- Use `python3 tests/ieee/verify_ieee.py --engine chromium --allow-reviewed pdf-comparison.md` to check a download against all reviewed counts for Chromium. A known variation prints `REVIEWED_VARIANT` and returns 0. The default count still prints `EXACT`. Unknown counts return 1, and changes outside the two pixel measurements or inconsistent percentages return 2. For multiple files, the highest exit code wins. This option does not change the pinned browser tests.

The reference values apply to the built-in example only. When changing the version or report copy, review the reference Markdown and its SHA-256 together. Independently inspect an unfamiliar pixel count before updating the appropriate engine’s fixtures. WebKit on Linux does not establish Safari compatibility on Apple devices.

To test additional manuscripts locally, keep the paths **outside** the repository.

```sh
node tests/test-engine.mjs /path/source.zip /path/template.zip /path/converted.zip
```

### Source layout

- `docs/index.html` — conversion workspace.
- `docs/styles.css` — responsive interface.
- `docs/app.mjs` — archive input, settings, display and downloads.
- `docs/pdfview.mjs` and `docs/pdfengine.mjs` handle side-by-side PDF review and rendering.
- `docs/pdfmap.mjs` matches SyncTeX lines to estimated regions. The IEEE example in `docs/pdfsample.mjs` includes synthetic PDFs and derived coordinates.
- `docs/vendor/` contains PDF.js and its license.
- `docs/engine.mjs` — template adapters, LaTeX transformations and integrity checks.
- `docs/exportid.mjs` — generate the per-download ID and check the compiler log for a unique match.
- `docs/comparison.mjs` — match warnings across a layout export and format the comparison report.
- `docs/layout.mjs` — grouping, measurement, source matching and layout report.
- `docs/repairs.mjs` — compiler evidence, bounded package rules and copy-only repairs.
- `docs/readiness.mjs` — submission checks, page comparisons and checklist export.
- `docs/diagnostics.mjs` — static findings, compiler log analysis and suggested fixes.
- `docs/zip.mjs` — ZIP32 reading, safety bounds, decompression and export.
- `tests/test-engine.mjs` — synthetic conversion and archive tests.
- `tests/test-reliability.mjs` and `tests/stress-fixture.mjs` — stress cases and log-reader regressions.
- `tests/test-comparison.mjs` — line shifts, changed widths, missing evidence and privacy.
- `tests/test-layout.mjs` — layout location, grouping, privacy and long logs.
- `tests/test-repairs.mjs` — repair selection, output integrity and rejection cases.
- `tests/test-readiness.mjs` — source, privacy, log, layout and export cases.
- `tests/test-archives.mjs` — ZIP32 validation and streaming archive tests.
- `scripts/build-offline.py` — standalone HTML builder.

## Roadmap

- Expand the experimental ACM, Springer LNCS, Elsevier, CVPR and ICML mappings to additional versions, template variants and sources.
- More robust LaTeX parsing and package compatibility detection.
- Broader compiler log coverage and rendered layout checks.
- Page-limit-aware reflow.
- Additional synthetic regression tests.

## License

Released under the [MIT License](LICENSE).

## Disclaimer

Overleaf Transform is an independent LaTeX utility. It is not affiliated with Overleaf or any conference, journal, publisher or template provider. Always use the official target venue template and verify its current submission requirements.
