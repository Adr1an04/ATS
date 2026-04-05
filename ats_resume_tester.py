#!/usr/bin/env python3
"""Local ATS resume extraction tester.

This CLI runs a resume PDF through multiple local extraction paths, scores the
results with ATS-focused heuristics, and writes a JSON + Markdown report.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from difflib import SequenceMatcher
from itertools import combinations
from pathlib import Path
from typing import Iterable


SECTION_PATTERNS = {
    "summary": re.compile(r"^\s*(professional\s+summary|summary|profile)\s*$", re.I),
    "experience": re.compile(
        r"^\s*(work\s+experience|professional\s+experience|experience|employment)\s*$",
        re.I,
    ),
    "education": re.compile(r"^\s*(education|academic\s+background)\s*$", re.I),
    "skills": re.compile(r"^\s*(skills|technical\s+skills|core\s+competencies)\s*$", re.I),
    "projects": re.compile(r"^\s*(projects|selected\s+projects)\s*$", re.I),
    "certifications": re.compile(r"^\s*(certifications|licenses)\s*$", re.I),
}

EMAIL_RE = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
PHONE_RE = re.compile(
    r"(?:(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4})"
)
URL_RE = re.compile(r"\b(?:https?://|www\.)\S+\b", re.I)
LINKEDIN_RE = re.compile(r"\blinkedin\.com/\S+\b", re.I)
GITHUB_RE = re.compile(r"\bgithub\.com/\S+\b", re.I)
WORD_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9+/#.&-]*")
KEYWORD_ALIAS_MAP = {
    "ai-assisted coding": [
        "cursor",
        "claude",
        "windsurf",
        "opencode",
        "copilot",
        "ai developer-tooling",
        "developer-tooling",
    ],
    "ai-assisted development": [
        "cursor",
        "claude",
        "windsurf",
        "opencode",
        "copilot",
        "ai developer-tooling",
        "developer-tooling",
    ],
    "web application": [
        "web app",
        "production app",
        "production apps",
        "application",
        "applications",
        "next.js",
        "react",
        "full stack",
        "full-stack",
    ],
    "web applications": [
        "web application",
        "web app",
        "production apps",
        "next.js",
        "react",
        "full stack",
        "full-stack",
    ],
    "backend": [
        "back-end",
        "backend",
        "api",
        "apis",
        "rest api",
        "restful api",
        "microservices",
        "spring boot",
        "fastapi",
        "flask",
        "express",
        "node.js",
        "axum",
    ],
    "back-end": [
        "backend",
        "api",
        "apis",
        "rest api",
        "restful api",
        "microservices",
        "spring boot",
        "fastapi",
        "flask",
        "express",
        "node.js",
        "axum",
    ],
    "frontend": [
        "front-end",
        "frontend",
        "react",
        "vue",
        "svelte",
        "next.js",
    ],
    "front end": [
        "front-end",
        "frontend",
        "react",
        "vue",
        "svelte",
        "next.js",
    ],
    "systems design": [
        "system design",
        "architecture",
        "architecture diagrams",
        "distributed systems",
        "data modeling",
    ],
    "design systems": [
        "design system",
        "component library",
        "ui system",
    ],
    "interaction design": [
        "interaction design",
        "ux",
        "user experience",
        "ui/ux",
    ],
    "edge computing": [
        "edge",
        "serverless",
    ],
    "git": [
        "gitlab",
        "github",
        "monorepo",
        "shared codebase",
        "shared codebases",
        "meaningful commits",
        "commits",
    ],
}


@dataclass
class ParserResult:
    name: str
    label: str
    status: str
    text_path: str | None = None
    text: str = ""
    error: str | None = None
    command: list[str] = field(default_factory=list)
    score: float = 0.0
    metrics: dict[str, object] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Test a resume PDF across multiple local ATS extraction paths."
    )
    parser.add_argument("pdf", type=Path, help="Path to the resume PDF.")
    parser.add_argument(
        "--pdfbox-jar",
        type=Path,
        help="Path to a PDFBox app jar. If omitted, the PDFBox path is skipped.",
    )
    parser.add_argument(
        "--tika-jar",
        type=Path,
        help="Path to a Tika app jar. If omitted, the Tika path is skipped.",
    )
    parser.add_argument(
        "--keywords",
        default="",
        help='Comma-separated keywords or phrases, e.g. "python,sql,aws".',
    )
    parser.add_argument(
        "--outdir",
        type=Path,
        default=Path("ats_results"),
        help="Directory for reports and extracted text files.",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=120,
        help="Per-command timeout in seconds. Default: 120.",
    )
    parser.add_argument(
        "--java-bin",
        default="java",
        help="Java executable to use for PDFBox and Tika. Default: java.",
    )
    parser.add_argument(
        "--pdftotext-bin",
        default="pdftotext",
        help="pdftotext executable. Default: pdftotext.",
    )
    parser.add_argument(
        "--ocrmypdf-bin",
        default="ocrmypdf",
        help="ocrmypdf executable. Default: ocrmypdf.",
    )
    return parser.parse_args()


def clean_extracted_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\x0c", "\n")
    text = text.replace("\u00a0", " ")
    text = "\n".join(line.rstrip() for line in text.splitlines())
    text = re.sub(r"\n{4,}", "\n\n\n", text)
    return text.strip()


def normalize_for_analysis(text: str) -> str:
    text = clean_extracted_text(text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def normalize_for_keyword_match(text: str) -> str:
    text = text.lower()
    text = text.replace("&", " and ")
    text = text.replace("/", " ")
    text = text.replace("-", " ")
    text = re.sub(r"[^a-z0-9+#.\s]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return f" {text.strip()} "


def singularize_phrase(phrase: str) -> str:
    words = phrase.split()
    if not words:
        return phrase
    last = words[-1]
    if len(last) > 3 and last.endswith("s") and not last.endswith("ss"):
        words[-1] = last[:-1]
    return " ".join(words)


def keyword_aliases(keyword: str) -> list[str]:
    normalized = keyword.strip().lower()
    aliases = [normalized]
    if normalized in KEYWORD_ALIAS_MAP:
        aliases.extend(KEYWORD_ALIAS_MAP[normalized])
    singular = singularize_phrase(normalized)
    plural = normalized if normalized.endswith("s") else f"{normalized}s"
    aliases.extend([singular, plural])
    return [alias for alias in dict.fromkeys(aliases) if alias]


def matches_keyword(text: str, keyword: str) -> bool:
    normalized_text = normalize_for_keyword_match(text)
    for alias in keyword_aliases(keyword):
        normalized_alias = normalize_for_keyword_match(alias).strip()
        if not normalized_alias:
            continue
        if f" {normalized_alias} " in normalized_text:
            return True
    return False


def shell_join(parts: Iterable[str]) -> str:
    return " ".join(json.dumps(part) if re.search(r"\s", part) else part for part in parts)


def run_command(command: list[str], timeout: int) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )


def which_or_none(binary: str) -> str | None:
    return shutil.which(binary)


def write_text(path: Path, text: str) -> None:
    cleaned = clean_extracted_text(text)
    path.write_text(cleaned + ("\n" if cleaned else ""), encoding="utf-8")


def extract_with_pdftotext(
    pdf_path: Path, outdir: Path, pdftotext_bin: str, timeout: int
) -> ParserResult:
    output_path = outdir / "pdftotext.txt"
    binary = which_or_none(pdftotext_bin)
    if not binary:
        return ParserResult(
            name="pdftotext",
            label="Poppler pdftotext",
            status="skipped",
            error=f"Binary not found: {pdftotext_bin}",
        )

    command = [binary, "-layout", str(pdf_path), "-"]
    try:
        completed = run_command(command, timeout=timeout)
    except subprocess.TimeoutExpired:
        return ParserResult(
            name="pdftotext",
            label="Poppler pdftotext",
            status="failed",
            error=f"Timed out after {timeout}s",
            command=command,
        )

    if completed.returncode != 0:
        return ParserResult(
            name="pdftotext",
            label="Poppler pdftotext",
            status="failed",
            error=(completed.stderr or completed.stdout).strip() or "pdftotext failed",
            command=command,
        )

    text = clean_extracted_text(completed.stdout)
    write_text(output_path, text)
    return ParserResult(
        name="pdftotext",
        label="Poppler pdftotext",
        status="ok",
        text=text,
        text_path=str(output_path),
        command=command,
    )


def extract_with_pdfbox(
    pdf_path: Path,
    outdir: Path,
    java_bin: str,
    pdfbox_jar: Path | None,
    timeout: int,
) -> ParserResult:
    output_path = outdir / "pdfbox.txt"
    if not pdfbox_jar:
        return ParserResult(
            name="pdfbox",
            label="Apache PDFBox",
            status="skipped",
            error="No --pdfbox-jar provided",
        )
    if not pdfbox_jar.exists():
        return ParserResult(
            name="pdfbox",
            label="Apache PDFBox",
            status="skipped",
            error=f"Jar not found: {pdfbox_jar}",
        )
    binary = which_or_none(java_bin)
    if not binary:
        return ParserResult(
            name="pdfbox",
            label="Apache PDFBox",
            status="skipped",
            error=f"Binary not found: {java_bin}",
        )

    candidate_commands = [
        [binary, "-jar", str(pdfbox_jar), "export:text", "-i", str(pdf_path), "-o", str(output_path)],
        [binary, "-jar", str(pdfbox_jar), "ExtractText", str(pdf_path), str(output_path)],
    ]

    errors: list[str] = []
    for command in candidate_commands:
        try:
            completed = run_command(command, timeout=timeout)
        except subprocess.TimeoutExpired:
            errors.append(f"{shell_join(command)} -> timed out after {timeout}s")
            continue

        if completed.returncode == 0 and output_path.exists():
            text = clean_extracted_text(output_path.read_text(encoding="utf-8", errors="ignore"))
            write_text(output_path, text)
            return ParserResult(
                name="pdfbox",
                label="Apache PDFBox",
                status="ok",
                text=text,
                text_path=str(output_path),
                command=command,
            )

        stderr = (completed.stderr or completed.stdout).strip() or "command failed"
        errors.append(f"{shell_join(command)} -> {stderr}")

    return ParserResult(
        name="pdfbox",
        label="Apache PDFBox",
        status="failed",
        error=" | ".join(errors),
        command=candidate_commands[0],
    )


def extract_with_tika(
    pdf_path: Path,
    outdir: Path,
    java_bin: str,
    tika_jar: Path | None,
    timeout: int,
) -> ParserResult:
    output_path = outdir / "tika.txt"
    if not tika_jar:
        return ParserResult(
            name="tika",
            label="Apache Tika",
            status="skipped",
            error="No --tika-jar provided",
        )
    if not tika_jar.exists():
        return ParserResult(
            name="tika",
            label="Apache Tika",
            status="skipped",
            error=f"Jar not found: {tika_jar}",
        )
    binary = which_or_none(java_bin)
    if not binary:
        return ParserResult(
            name="tika",
            label="Apache Tika",
            status="skipped",
            error=f"Binary not found: {java_bin}",
        )

    candidate_commands = [
        [binary, "-jar", str(tika_jar), "--text", str(pdf_path)],
        [binary, "-jar", str(tika_jar), "-t", str(pdf_path)],
    ]

    errors: list[str] = []
    for command in candidate_commands:
        try:
            completed = run_command(command, timeout=timeout)
        except subprocess.TimeoutExpired:
            errors.append(f"{shell_join(command)} -> timed out after {timeout}s")
            continue

        if completed.returncode == 0 and completed.stdout.strip():
            text = clean_extracted_text(completed.stdout)
            write_text(output_path, text)
            return ParserResult(
                name="tika",
                label="Apache Tika",
                status="ok",
                text=text,
                text_path=str(output_path),
                command=command,
            )

        stderr = (completed.stderr or completed.stdout).strip() or "command failed"
        errors.append(f"{shell_join(command)} -> {stderr}")

    return ParserResult(
        name="tika",
        label="Apache Tika",
        status="failed",
        error=" | ".join(errors),
        command=candidate_commands[0],
    )


def extract_with_ocrmypdf(
    pdf_path: Path,
    outdir: Path,
    pdftotext_bin: str,
    ocrmypdf_bin: str,
    timeout: int,
) -> ParserResult:
    output_path = outdir / "ocrmypdf_pdftotext.txt"
    pdftotext_binary = which_or_none(pdftotext_bin)
    ocrmypdf_binary = which_or_none(ocrmypdf_bin)
    if not pdftotext_binary:
        return ParserResult(
            name="ocrmypdf_pdftotext",
            label="OCRmyPDF + pdftotext",
            status="skipped",
            error=f"Binary not found: {pdftotext_bin}",
        )
    if not ocrmypdf_binary:
        return ParserResult(
            name="ocrmypdf_pdftotext",
            label="OCRmyPDF + pdftotext",
            status="skipped",
            error=f"Binary not found: {ocrmypdf_bin}",
        )

    with tempfile.TemporaryDirectory(prefix="ats_resume_ocr_") as temp_dir:
        ocr_pdf = Path(temp_dir) / "ocr_output.pdf"
        ocr_commands = [
            [
                ocrmypdf_binary,
                "--skip-text",
                "--deskew",
                "--clean",
                str(pdf_path),
                str(ocr_pdf),
            ],
            [ocrmypdf_binary, "--skip-text", str(pdf_path), str(ocr_pdf)],
        ]
        ocr_errors: list[str] = []
        selected_ocr_command: list[str] | None = None
        for ocr_command in ocr_commands:
            try:
                completed = run_command(ocr_command, timeout=timeout)
            except subprocess.TimeoutExpired:
                ocr_errors.append(f"{shell_join(ocr_command)} -> timed out after {timeout}s")
                continue

            if completed.returncode == 0 and ocr_pdf.exists():
                selected_ocr_command = ocr_command
                break

            message = (completed.stderr or completed.stdout).strip() or "ocrmypdf failed"
            ocr_errors.append(f"{shell_join(ocr_command)} -> {message}")

        if not selected_ocr_command:
            return ParserResult(
                name="ocrmypdf_pdftotext",
                label="OCRmyPDF + pdftotext",
                status="failed",
                error=" | ".join(ocr_errors),
                command=ocr_commands[0],
            )

        text_command = [pdftotext_binary, "-layout", str(ocr_pdf), "-"]
        try:
            text_completed = run_command(text_command, timeout=timeout)
        except subprocess.TimeoutExpired:
            return ParserResult(
                name="ocrmypdf_pdftotext",
                label="OCRmyPDF + pdftotext",
                status="failed",
                error=f"pdftotext OCR extraction timed out after {timeout}s",
                command=text_command,
            )

        if text_completed.returncode != 0:
            return ParserResult(
                name="ocrmypdf_pdftotext",
                label="OCRmyPDF + pdftotext",
                status="failed",
                error=(text_completed.stderr or text_completed.stdout).strip()
                or "pdftotext on OCR output failed",
                command=text_command,
            )

        text = clean_extracted_text(text_completed.stdout)
        write_text(output_path, text)
        return ParserResult(
            name="ocrmypdf_pdftotext",
            label="OCRmyPDF + pdftotext",
            status="ok",
            text=text,
            text_path=str(output_path),
            command=selected_ocr_command + ["&&"] + text_command,
        )


def tokenize(text: str) -> list[str]:
    return WORD_RE.findall(text.lower())


def short_line_ratio(lines: list[str]) -> float:
    non_empty = [line.strip() for line in lines if line.strip()]
    if not non_empty:
        return 1.0
    short = sum(1 for line in non_empty if len(line.split()) <= 3)
    return short / len(non_empty)


def stray_symbol_ratio(text: str) -> float:
    if not text:
        return 1.0
    meaningful = re.findall(r"[^\s]", text)
    if not meaningful:
        return 1.0
    noisy = sum(1 for char in meaningful if not re.match(r"[\w@&+/#:.,()%'-]", char))
    return noisy / len(meaningful)


def sentence_fragment_ratio(lines: list[str]) -> float:
    non_empty = [line.strip() for line in lines if line.strip()]
    if not non_empty:
        return 1.0
    fragments = 0
    for line in non_empty:
        words = line.split()
        if len(words) >= 2 and len(words) <= 8 and line[-1].isalnum():
            fragments += 1
    return fragments / len(non_empty)


def extract_metrics(text: str, keywords: list[str]) -> tuple[dict[str, object], list[str], float]:
    cleaned = clean_extracted_text(text)
    lines = cleaned.splitlines()
    tokens = tokenize(cleaned)
    word_count = len(tokens)
    unique_words = len(set(tokens))
    char_count = len(cleaned)

    emails = EMAIL_RE.findall(cleaned)
    phones = PHONE_RE.findall(cleaned)
    urls = URL_RE.findall(cleaned)
    linkedin = LINKEDIN_RE.findall(cleaned)
    github = GITHUB_RE.findall(cleaned)

    sections_found = [
        name
        for name, pattern in SECTION_PATTERNS.items()
        if any(pattern.match(line.strip()) for line in lines)
    ]

    keyword_hits = {}
    for keyword in keywords:
        normalized_keyword = keyword.strip().lower()
        if not normalized_keyword:
            continue
        keyword_hits[keyword] = matches_keyword(cleaned, normalized_keyword)

    extracted_cleanly = char_count >= 300 and word_count >= 50
    short_lines = short_line_ratio(lines)
    fragment_ratio = sentence_fragment_ratio(lines)
    symbol_noise = stray_symbol_ratio(cleaned)
    likely_fragmented = short_lines > 0.45 or fragment_ratio > 0.55 or symbol_noise > 0.08

    extraction_score = 100.0
    if not extracted_cleanly:
        extraction_score -= 50
    extraction_score -= min(short_lines, 0.5) * 25
    extraction_score -= min(fragment_ratio, 0.6) * 20
    extraction_score -= min(symbol_noise, 0.2) * 150
    extraction_score = max(0.0, min(100.0, extraction_score))

    contact_score = 0.0
    if emails:
        contact_score += 45
    if phones:
        contact_score += 35
    if linkedin or github or urls:
        contact_score += 20
    contact_score = min(100.0, contact_score)

    section_score = min(100.0, len(sections_found) * (100.0 / 5.0))
    keyword_score = 100.0 if not keyword_hits else 100.0 * (
        sum(1 for matched in keyword_hits.values() if matched) / len(keyword_hits)
    )
    reading_order_score = 100.0 - (short_lines * 45.0 + fragment_ratio * 35.0 + min(symbol_noise, 0.2) * 100.0)
    reading_order_score = max(0.0, min(100.0, reading_order_score))

    overall_score = (
        extraction_score * 0.30
        + contact_score * 0.15
        + section_score * 0.20
        + reading_order_score * 0.20
        + keyword_score * 0.15
    )

    warnings: list[str] = []
    if not extracted_cleanly:
        warnings.append("Text extraction looks sparse; the PDF may be image-based or parser-hostile.")
    if not emails:
        warnings.append("No email detected in extracted text.")
    if not phones:
        warnings.append("No phone number detected in extracted text.")
    if len(sections_found) < 3:
        warnings.append("Few standard resume section headings were detected.")
    if likely_fragmented:
        warnings.append("Reading order looks fragmented; multi-column or positioned text may be breaking flow.")
    if keyword_hits and not all(keyword_hits.values()):
        missing = [kw for kw, matched in keyword_hits.items() if not matched]
        warnings.append(f"Missing target keywords in extracted text: {', '.join(missing)}")

    metrics = {
        "char_count": char_count,
        "word_count": word_count,
        "line_count": len(lines),
        "unique_word_count": unique_words,
        "emails": sorted(set(emails)),
        "phones": sorted(set(phones)),
        "urls": sorted(set(urls)),
        "linkedin_urls": sorted(set(linkedin)),
        "github_urls": sorted(set(github)),
        "sections_found": sections_found,
        "keyword_hits": keyword_hits,
        "keyword_coverage": keyword_score,
        "extracted_cleanly": extracted_cleanly,
        "likely_fragmented": likely_fragmented,
        "short_line_ratio": round(short_lines, 4),
        "fragment_ratio": round(fragment_ratio, 4),
        "symbol_noise_ratio": round(symbol_noise, 4),
        "component_scores": {
            "extraction": round(extraction_score, 2),
            "contact": round(contact_score, 2),
            "sections": round(section_score, 2),
            "reading_order": round(reading_order_score, 2),
            "keywords": round(keyword_score, 2),
        },
    }
    return metrics, warnings, round(overall_score, 2)


def pairwise_similarity(results: list[ParserResult]) -> dict[str, float]:
    similarities: dict[str, float] = {}
    for left, right in combinations(results, 2):
        key = f"{left.name}__vs__{right.name}"
        if not left.text.strip() or not right.text.strip():
            similarities[key] = 0.0
            continue
        matcher = SequenceMatcher(
            None, normalize_for_analysis(left.text), normalize_for_analysis(right.text)
        )
        similarities[key] = round(matcher.ratio() * 100.0, 2)
    return similarities


def summarize_results(
    pdf_path: Path, outdir: Path, keywords: list[str], results: list[ParserResult]
) -> dict[str, object]:
    ok_results = [result for result in results if result.status == "ok"]

    for result in ok_results:
        metrics, warnings, score = extract_metrics(result.text, keywords)
        result.metrics = metrics
        result.warnings = warnings
        result.score = score

    similarities = pairwise_similarity(ok_results)
    similarity_values = list(similarities.values())
    average_similarity = round(statistics.mean(similarity_values), 2) if similarity_values else 0.0
    parser_scores = [result.score for result in ok_results]
    average_parser_score = round(statistics.mean(parser_scores), 2) if parser_scores else 0.0
    if not ok_results:
        overall_score = 0.0
    elif len(ok_results) == 1:
        overall_score = average_parser_score
    else:
        overall_score = round(average_parser_score * 0.8 + average_similarity * 0.2, 2)

    best_parser = max(ok_results, key=lambda item: item.score).name if ok_results else None
    weakest_parser = min(ok_results, key=lambda item: item.score).name if ok_results else None

    return {
        "pdf_path": str(pdf_path.resolve()),
        "outdir": str(outdir.resolve()),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "keywords": keywords,
        "overall_score": overall_score,
        "average_parser_score": average_parser_score,
        "average_similarity": average_similarity,
        "best_parser": best_parser,
        "weakest_parser": weakest_parser,
        "parsers": [asdict(result) for result in results],
        "comparisons": {
            "pairwise_similarity": similarities,
        },
    }


def build_markdown_report(report: dict[str, object]) -> str:
    lines: list[str] = []
    lines.append("# ATS Resume Tester Report")
    lines.append("")
    lines.append(f"- PDF: `{report['pdf_path']}`")
    lines.append(f"- Generated: `{report['generated_at']}`")
    lines.append(f"- Overall score: **{report['overall_score']:.2f}/100**")
    lines.append(f"- Average parser score: **{report['average_parser_score']:.2f}/100**")
    lines.append(f"- Average similarity: **{report['average_similarity']:.2f}%**")
    if report.get("best_parser"):
        lines.append(f"- Best parser: `{report['best_parser']}`")
    if report.get("weakest_parser"):
        lines.append(f"- Weakest parser: `{report['weakest_parser']}`")
    keywords = report.get("keywords") or []
    if keywords:
        lines.append(f"- Keywords: {', '.join(f'`{kw}`' for kw in keywords)}")
    lines.append("")

    lines.append("## Parser Results")
    lines.append("")
    for parser in report["parsers"]:
        lines.append(f"### {parser['label']}")
        lines.append("")
        lines.append(f"- Status: `{parser['status']}`")
        if parser.get("text_path"):
            lines.append(f"- Text file: `{parser['text_path']}`")
        if parser.get("command"):
            lines.append(f"- Command: `{shell_join(parser['command'])}`")
        if parser["status"] == "ok":
            lines.append(f"- Score: **{parser['score']:.2f}/100**")
            metrics = parser["metrics"]
            lines.append(f"- Word count: `{metrics['word_count']}`")
            lines.append(f"- Emails detected: `{len(metrics['emails'])}`")
            lines.append(f"- Phones detected: `{len(metrics['phones'])}`")
            lines.append(f"- Sections found: `{', '.join(metrics['sections_found']) or 'none'}`")
            lines.append(
                f"- Keyword coverage: **{metrics['keyword_coverage']:.2f}%**"
            )
            lines.append(
                f"- Likely fragmented reading order: `{metrics['likely_fragmented']}`"
            )
            component_scores = metrics["component_scores"]
            lines.append(
                "- Component scores: "
                f"extraction `{component_scores['extraction']}`, "
                f"contact `{component_scores['contact']}`, "
                f"sections `{component_scores['sections']}`, "
                f"reading order `{component_scores['reading_order']}`, "
                f"keywords `{component_scores['keywords']}`"
            )
            if parser["warnings"]:
                lines.append("- Warnings:")
                for warning in parser["warnings"]:
                    lines.append(f"  - {warning}")
        else:
            lines.append(f"- Error: `{parser.get('error') or 'n/a'}`")
        lines.append("")

    lines.append("## Similarity")
    lines.append("")
    similarity_map = report["comparisons"]["pairwise_similarity"]
    if similarity_map:
        for pair_name, similarity in similarity_map.items():
            lines.append(f"- `{pair_name}`: **{similarity:.2f}%**")
    else:
        lines.append("- Not enough successful parser outputs to compare.")
    lines.append("")

    lines.append("## Interpretation")
    lines.append("")
    overall_score = float(report["overall_score"])
    if overall_score >= 85:
        lines.append(
            "Extraction looks robust across the tested local parsers. Review the text outputs anyway for subtle formatting breaks."
        )
    elif overall_score >= 65:
        lines.append(
            "The resume is probably usable, but at least one parser is losing structure or content. Compare the `.txt` files before applying broadly."
        )
    else:
        lines.append(
            "This resume is risky for ATS ingestion. The extracted outputs likely show missing text, broken reading order, or weak keyword capture."
        )
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    args = parse_args()
    pdf_path = args.pdf.expanduser().resolve()
    if not pdf_path.exists():
        print(f"error: PDF not found: {pdf_path}", file=sys.stderr)
        return 2
    if pdf_path.suffix.lower() != ".pdf":
        print(f"error: input is not a PDF: {pdf_path}", file=sys.stderr)
        return 2

    outdir = args.outdir.expanduser().resolve()
    outdir.mkdir(parents=True, exist_ok=True)
    keywords = [item.strip() for item in args.keywords.split(",") if item.strip()]

    results = [
        extract_with_pdftotext(pdf_path, outdir, args.pdftotext_bin, args.timeout),
        extract_with_pdfbox(pdf_path, outdir, args.java_bin, args.pdfbox_jar, args.timeout),
        extract_with_tika(pdf_path, outdir, args.java_bin, args.tika_jar, args.timeout),
        extract_with_ocrmypdf(
            pdf_path, outdir, args.pdftotext_bin, args.ocrmypdf_bin, args.timeout
        ),
    ]

    report = summarize_results(pdf_path, outdir, keywords, results)
    report_json = outdir / "report.json"
    report_md = outdir / "report.md"
    report_json.write_text(json.dumps(report, indent=2), encoding="utf-8")
    report_md.write_text(build_markdown_report(report), encoding="utf-8")

    print(f"Wrote {report_json}")
    print(f"Wrote {report_md}")
    for parser in results:
        if parser.text_path:
            print(f"Wrote {parser.text_path}")
        elif parser.status != "ok":
            print(f"{parser.label}: {parser.status} ({parser.error})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
