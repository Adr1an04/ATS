# ATS Resume Tester

`ats_resume_tester.py` is a local CLI for checking how a resume PDF survives a few common text extraction paths that approximate ATS parsing behavior.

It runs the PDF through:

- Poppler `pdftotext`
- Apache PDFBox
- Apache Tika
- `ocrmypdf` plus `pdftotext` as a scanned/OCR fallback

The script writes:

- `report.json`
- `report.md`
- one extracted `.txt` file per successful parser

## Why this is useful

This is a strong local proxy, not a perfect clone of every ATS. Different vendors use different and sometimes proprietary parsing stacks. The value here is catching the common failure modes before you apply:

- sparse or empty text extraction
- missing contact details
- broken reading order from multi-column layouts
- missing standard section headings
- weak keyword coverage
- disagreement across parsers

## Requirements

Python 3.10+ is enough for the script itself. The extraction tools are external dependencies:

- `pdftotext`
- `java`
- a PDFBox app jar if you want the PDFBox path
- a Tika app jar if you want the Tika path
- `ocrmypdf` if you want the OCR fallback path

On macOS, common install routes are:

```bash
brew install poppler ocrmypdf
brew install --cask temurin
```

For PDFBox and Tika, download the standalone app jars and point the CLI at them with `--pdfbox-jar` and `--tika-jar`.

## Usage

```bash
python3 ats_resume_tester.py /path/to/resume.pdf \
  --pdfbox-jar ./pdfbox-app.jar \
  --tika-jar ./tika-app.jar \
  --keywords "python,sql,aws,product management" \
  --outdir ./ats_results
```

## Output structure

Example output:

```text
ats_results/
  report.json
  report.md
  pdftotext.txt
  pdfbox.txt
  tika.txt
  ocrmypdf_pdftotext.txt
```

Each parser result includes:

- execution status
- the command used
- extracted text path when successful
- parser-specific score
- contact detection
- section heading detection
- reading-order fragmentation heuristics
- keyword coverage

The top-level report also includes pairwise similarity between parser outputs plus an overall score.

## Notes on scoring

The scoring is heuristic, not vendor-certified. It weights:

- basic extraction health
- contact info detection
- standard section detection
- likely reading-order fragmentation
- keyword coverage
- agreement between parser outputs

The most useful workflow is:

1. Run the tool on the resume you actually plan to submit.
2. Open the generated `.txt` files side by side.
3. Fix layout or wording issues when one parser loses content or scrambles order.
4. Re-run until the parser outputs are consistently clean.

## Exit behavior

The CLI does not fail just because one parser is unavailable. Missing tools or jar paths are reported as skipped or failed parsers, and the report still gets written with whatever succeeded.
