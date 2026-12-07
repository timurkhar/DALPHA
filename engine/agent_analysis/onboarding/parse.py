import re
from dataclasses import dataclass, field, replace

URL_RE = re.compile(
    r"https?://(?:x|twitter)\.com/((?:(?!https?://)[A-Za-z0-9_])+)",
    re.IGNORECASE,
)
NON_TWITTER_RE = re.compile(
    r"https?://(?:t\.me|discord\.gg|discord\.com|t\.co)/([A-Za-z0-9_/-]+)",
    re.IGNORECASE,
)
BROKEN_STAR_RE = re.compile(
    r"https?://(?:x|twitter)\.com/([A-Za-z0-9_]*\*\*[A-Za-z0-9_]*)",
    re.IGNORECASE,
)
ANNOTATION_RE = re.compile(r"\(([^)]+)\)")
MAX_HANDLE_LEN = 15

KNOWN_BARE_SECTIONS = {
    "follows",
    "unfollows",
    "follow",
    "unfollow",
    "unfolow",
    "followers",
    "alpha & tools",
    "musthave",
    "must have",
    "notiffi",
}


@dataclass(frozen=True)
class RawMention:
    handle: str
    display_handle: str
    source_file: str
    source_section: str
    line_number: int
    raw_text: str
    notes: str = ""
    is_non_twitter: bool = False


@dataclass
class ParseResult:
    mentions: list[RawMention]
    warnings: list[str] = field(default_factory=list)


def _detect_section(line: str, current: str) -> str:
    """Return new section name if `line` is a section header, else `current`."""
    stripped = line.strip()
    if not stripped:
        return current
    # Markdown header: "## MustHave" or "## Alpha & Tools"
    if stripped.startswith("## "):
        body = stripped[3:].strip()
        return body
    # Markdown thematic break ("---", "***", "___") resets to main
    if set(stripped) <= {"-", "*", "_"} and len(stripped) >= 3:
        return "main"
    # Bare line marker (one short word/phrase, no URL, no markdown)
    if "http" in stripped or stripped.startswith(("[", "-", "|", "`", "*")):
        return current
    if len(stripped) > 32:
        return current
    if stripped.lower() in KNOWN_BARE_SECTIONS:
        # Canonicalize casing
        return _canonicalize_section(stripped)
    # Community tags (FEG, FLUFFI, NEIRO, SCF, etc.) — short ALL-CAPS or single word
    if stripped.isupper() and len(stripped) <= 12:
        return stripped
    return current


def _canonicalize_section(s: str) -> str:
    table = {
        "musthave": "MustHave",
        "must have": "MustHave",
        "follows": "Follows",
        "unfollows": "Unfollows",
        "follow": "Follows",
        "unfollow": "Unfollows",
        "unfolow": "Unfollows",
        "followers": "Followers",
        "alpha & tools": "Alpha & Tools",
        "notiffi": "NOTIFFI",
    }
    return table.get(s.lower(), s)


def _extract_annotation(line: str, handle_end: int) -> str:
    """Pull '(alert)' or similar from text immediately after the URL."""
    tail = line[handle_end:]
    m = ANNOTATION_RE.search(tail)
    return m.group(1) if m else ""


def parse_markdown_with_warnings(
    text: str,
    *,
    source_file: str,
) -> ParseResult:
    """Extended parser. Detects sections, non-Twitter URLs, edge cases."""
    seen: dict[str, RawMention] = {}
    warnings: list[str] = []
    current_section = "main"
    lines = text.splitlines()

    # Pre-pass: collect all valid handles to enable sibling-recovery for **-broken URLs.
    valid_handles_lower: set[str] = set()
    for line in lines:
        for m in URL_RE.finditer(line):
            h = m.group(1)
            if 0 < len(h) <= MAX_HANDLE_LEN:
                valid_handles_lower.add(h.lower())

    for line_idx, line in enumerate(lines, start=1):
        new_section = _detect_section(line, current_section)
        if new_section != current_section:
            current_section = new_section
            continue  # section-marker line carries no handles

        # Broken-star URL: try sibling recovery; track spans to suppress
        # the partial URL_RE match that would otherwise produce a stray handle.
        broken_spans: list[tuple[int, int]] = []
        for bm in BROKEN_STAR_RE.finditer(line):
            broken = bm.group(1)
            recovered = broken.replace("**", "__")
            broken_spans.append(bm.span())
            if recovered.lower() in valid_handles_lower and len(recovered) <= MAX_HANDLE_LEN:
                # Real mention will be picked up by the URL_RE pass elsewhere; skip here.
                continue
            warnings.append(
                f"{source_file}:{line_idx}: broken markdown stars in handle '{broken}', "
                f"no sibling recovery available"
            )

        # Twitter URLs
        for match in URL_RE.finditer(line):
            # Skip matches that fall inside a broken-star span — those are
            # partial captures (URL_RE stops at the first '*'), not real handles.
            if any(s <= match.start() < e for s, e in broken_spans):
                continue
            display = match.group(1)
            if len(display) > MAX_HANDLE_LEN:
                warnings.append(
                    f"{source_file}:{line_idx}: handle '{display}' exceeds 15-char length"
                )
                continue
            if not display:
                continue
            handle = display.lower()
            note = _extract_annotation(line, match.end())
            if current_section == "Unfollows":
                note = (note + "; in_unfollows").strip("; ") if note else "in_unfollows"

            existing = seen.get(handle)
            if existing is None:
                seen[handle] = RawMention(
                    handle=handle,
                    display_handle=display,
                    source_file=source_file,
                    source_section=current_section,
                    line_number=line_idx,
                    raw_text=line.strip(),
                    notes=note,
                )
            else:
                # Preserve first-seen line/section but merge in any
                # newly-discovered notes (e.g. 'in_unfollows' on a later line).
                merged_notes = existing.notes
                if note and note not in merged_notes:
                    merged_notes = f"{merged_notes}; {note}".strip("; ") if merged_notes else note
                seen[handle] = replace(
                    existing,
                    display_handle=display,
                    notes=merged_notes,
                )

        # Non-Twitter URLs (t.me / discord)
        for nm in NON_TWITTER_RE.finditer(line):
            tail = nm.group(1)
            display = tail.split("/")[0]
            handle = display.lower()
            if handle in seen:
                continue
            seen[handle] = RawMention(
                handle=handle,
                display_handle=display,
                source_file=source_file,
                source_section=current_section,
                line_number=line_idx,
                raw_text=line.strip(),
                notes="",
                is_non_twitter=True,
            )

    return ParseResult(mentions=list(seen.values()), warnings=warnings)


def parse_markdown(
    text: str,
    *,
    source_file: str,
) -> list[RawMention]:
    """Backwards-compatible thin wrapper used by simple tests."""
    return parse_markdown_with_warnings(text, source_file=source_file).mentions
