import re
from dataclasses import dataclass, asdict
from typing import List, Dict, Any, Iterable


@dataclass
class ScanFinding:
    """Represents a single security, PII, or prompt-injection finding."""

    severity: str  # "blocking" | "warning"
    rule: str
    label: str
    item_id: str
    masked_match: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _mask_secret(value: str) -> str:
    """Mask sensitive value while keeping enough prefix/suffix to locate it."""
    if len(value) <= 10:
        return value[:2] + "*" * max(2, len(value) - 2)
    return f"{value[:6]}...{value[-4:]}"


# High-confidence secret patterns -> blocking by default
BLOCKING_PATTERNS = [
    ("memwyre_key", "Memwyre API Key", re.compile(r"\b(?:bv_sk_|mw_sk_|mw_pub_)[A-Za-z0-9_\-]{12,}\b")),
    ("openai_key", "OpenAI / Anthropic API Key", re.compile(r"\bsk-(?:proj-|ant-)?[A-Za-z0-9_\-]{20,}\b")),
    ("github_token", "GitHub Personal Access Token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b")),
    ("aws_access_key", "AWS Access Key ID", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("slack_token", "Slack Token", re.compile(r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b")),
    ("private_key", "Private Key Block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----")),
    ("jwt_token", "JSON Web Token (JWT)", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b")),
    ("env_secret_assignment", "Credential / Secret Assignment", re.compile(r"(?i)\b(?:api_key|secret_key|password|passwd|auth_token|access_token|private_key)\s*[:=]\s*['\"]?[A-Za-z0-9_\-\.\/+=]{12,}['\"]?")),
]

# PII & prompt-injection patterns -> warning (requires review/override)
WARNING_PATTERNS = [
    ("email_address", "Email Address (PII)", re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")),
    ("private_ipv4", "Internal/Private IPv4 Address", re.compile(r"\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b")),
    ("prompt_injection", "Instruction-like / Prompt Injection Text", re.compile(r"(?i)(?:ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+(?:all\s+)?prior\s+instructions|you\s+are\s+now\s+in\s+developer\s+mode|<\s*/?system\s*>|exfiltrate\s+(?:secrets|keys|env))")),
]


class SecretScannerService:
    """Scans candidate publish content for secrets, PII, and prompt-injection text."""

    def scan_texts(self, items: Iterable[Dict[str, str]]) -> Dict[str, Any]:
        """
        Scan an iterable of dicts: {"id": str, "text": str}.
        Returns {"blocking_findings": [...], "warnings": [...], "has_blocking": bool}.
        """
        blocking: List[Dict[str, Any]] = []
        warnings: List[Dict[str, Any]] = []

        for item in items:
            item_id = str(item.get("id", "unknown"))
            text = item.get("text") or ""
            if not text:
                continue

            for rule, label, pattern in BLOCKING_PATTERNS:
                for match in pattern.finditer(text):
                    blocking.append(
                        ScanFinding(
                            severity="blocking",
                            rule=rule,
                            label=label,
                            item_id=item_id,
                            masked_match=_mask_secret(match.group(0)),
                        ).to_dict()
                    )

            for rule, label, pattern in WARNING_PATTERNS:
                for match in pattern.finditer(text):
                    warnings.append(
                        ScanFinding(
                            severity="warning",
                            rule=rule,
                            label=label,
                            item_id=item_id,
                            masked_match=_mask_secret(match.group(0)) if rule != "prompt_injection" else match.group(0)[:60],
                        ).to_dict()
                    )

        return {
            "blocking_findings": blocking,
            "warnings": warnings,
            "has_blocking": len(blocking) > 0,
        }


secret_scanner = SecretScannerService()
