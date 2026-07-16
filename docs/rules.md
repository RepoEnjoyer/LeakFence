# Rule reference

LeakFence reports the location and remediation but never the matched value.

| Rule | Severity | Detection |
| --- | --- | --- |
| LF001 | Critical | Locally configured private identity term |
| LF002 | Critical | PEM private-key header |
| LF003 | Critical | GitHub token pattern |
| LF004 | Critical | AWS access-key identifier |
| LF005 | Critical | Supported service API token |
| LF006 | Critical | Slack token |
| LF007 | High | Discord webhook |
| LF008 | High | Credential-like direct assignment |
| LF009 | Critical | Authenticated service connection string |
| LF100 | Medium | Personal email address |
| LF101 | Medium | Likely North American phone number |
| LF102 | High | Local user home-directory path |
| LF103 | Medium | Non-loopback, non-documentation IPv4 address |
| LF104 | Medium | Labelled geographic coordinate |
| LF105 | Medium | Multi-part personal package author |
| LF106 | High | Luhn-valid payment-card number |
| LF107 | High | Validly structured US Social Security number |
| LF108 | High | Labelled, checksum-valid Canadian SIN |
| LF109 | High | Personal-looking Git author name |
| LF200 | High | Sensitive credential or vault file type |
| LF201 | Medium | Backup, database, or dump file |
| LF202 | Medium | File not fully inspected because it was unreadable or exceeded a limit |
| LF203 | High | Unsafe, encrypted, malformed, or oversized archive entry |

## Severity approach

- **Critical:** likely live authentication material or an explicitly configured private identity term
- **High:** strong privacy risk, embedded credential, or content that should block normal publication
- **Medium:** contextual personal data, metadata, or incomplete scan coverage that requires review
- **Low and info:** reserved for future advisory rules

The default failure threshold is high.

## False positives

Use a narrow rule/path allowance in `.leakfence.json` when a value is intentionally public and safe:

```json
{
  "allow": [
    {
      "rule": "LF103",
      "path": "docs/network-example.md"
    }
  ]
}
```

Do not copy a sensitive matched value into configuration to suppress it.
