import type { CredentialCategory, CredentialEntry, VaultEnvelope } from '../types/vault';
import { CREDENTIAL_CATEGORIES } from '../types/vault';
import { generateId } from '../crypto/vaultCrypto';

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEncryptedBackupFile(envelope: VaultEnvelope, customLabel?: string): void {
  const safeLabel = customLabel ? `-${customLabel.replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
  const filename = `cipherbox-backup${safeLabel}-${dateStamp()}.cipherbox`;
  triggerFileDownload(JSON.stringify(envelope, null, 2), filename, 'application/json');
}

function escapeCsvCell(value: string): string {
  // Neutralize spreadsheet formula injection when opened in Excel/Sheets
  let sanitized = value ?? '';
  if (/^[=+\-@\t\r]/.test(sanitized)) {
    sanitized = `'${sanitized}`;
  }
  const escaped = sanitized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportPlaintextCSV(entries: CredentialEntry[]): void {
  const headers = [
    'Title',
    'Category',
    'Username',
    'Password',
    'URL',
    'Favorite',
    'Old Passwords',
    'Security Questions',
    'Notes',
    'Updated At',
  ];

  const rows = entries.map((e) => {
    const oldPw = e.oldPasswords.map((o) => `${o.value} (${o.changedAt.slice(0, 10)})`).join(' | ');
    const secQ = e.securityQuestions.map((q) => `Q: ${q.question} => A: ${q.answer}`).join(' | ');
    return [
      escapeCsvCell(e.title),
      escapeCsvCell(e.category),
      escapeCsvCell(e.username),
      escapeCsvCell(e.password),
      escapeCsvCell(e.url ?? ''),
      escapeCsvCell(e.favorite ? 'yes' : 'no'),
      escapeCsvCell(oldPw),
      escapeCsvCell(secQ),
      escapeCsvCell(e.notes ?? ''),
      escapeCsvCell(e.updatedAt),
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\r\n');
  triggerFileDownload(csv, `cipherbox-export-${dateStamp()}.csv`, 'text/csv;charset=utf-8');
}

export function exportPlaintextJSON(entries: CredentialEntry[]): void {
  const payload = {
    exportedFrom: 'CipherBox',
    exportedAt: new Date().toISOString(),
    warning: 'Unencrypted plaintext export. Store securely and delete after importing.',
    entries,
  };
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `cipherbox-export-${dateStamp()}.json`,
    'application/json'
  );
}

/**
 * Simple RFC-4180 compliant CSV parser for importing standard credential CSV files.
 */
function parseCSVRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function unescapeFormulaPrefix(val: string): string {
  if (/^'[=+\-@\t\r]/.test(val)) return val.slice(1);
  return val;
}

export function importCredentialsFromCSV(csvText: string): CredentialEntry[] {
  const rows = parseCSVRows(csvText).filter((r) => r.some((cell) => cell.trim().length > 0));
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one credential row.');
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const findIdx = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const titleIdx = findIdx(['title', 'name', 'service', 'site']);
  const catIdx = findIdx(['category', 'folder', 'group']);
  const userIdx = findIdx(['username', 'user', 'email', 'login']);
  const passIdx = findIdx(['password', 'pass']);
  const urlIdx = findIdx(['url', 'website', 'uri']);
  const notesIdx = findIdx(['notes', 'note', 'comment']);
  const oldPwIdx = findIdx(['old password']);
  const secQIdx = findIdx(['security question']);

  const now = new Date().toISOString();
  const entries: CredentialEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const title = unescapeFormulaPrefix(r[titleIdx]?.trim() || r[urlIdx]?.trim() || `Imported #${i}`);
    const rawCat = unescapeFormulaPrefix(r[catIdx]?.trim() || 'Logins');
    const category: CredentialCategory = CREDENTIAL_CATEGORIES.includes(rawCat as CredentialCategory)
      ? (rawCat as CredentialCategory)
      : 'Logins';

    const oldPasswords =
      oldPwIdx >= 0 && r[oldPwIdx]?.trim()
        ? r[oldPwIdx]
            .split('|')
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => {
              const match = part.match(/^(.*?)\s*\((\d{4}-\d{2}-\d{2})\)$/);
              return {
                id: generateId(),
                value: unescapeFormulaPrefix(match ? match[1] : part),
                changedAt: match ? `${match[2]}T00:00:00.000Z` : now,
              };
            })
        : [];

    const securityQuestions =
      secQIdx >= 0 && r[secQIdx]?.trim()
        ? r[secQIdx]
            .split('|')
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => {
              const cleaned = part.replace(/^Q:\s*/i, '');
              const [q, a] = cleaned.split(/\s*=>\s*A:\s*/i);
              return {
                id: generateId(),
                question: unescapeFormulaPrefix(q ?? cleaned),
                answer: unescapeFormulaPrefix(a ?? ''),
              };
            })
        : [];

    entries.push({
      id: generateId(),
      title,
      category,
      username: unescapeFormulaPrefix(r[userIdx]?.trim() ?? ''),
      password: unescapeFormulaPrefix(r[passIdx] ?? ''),
      url: unescapeFormulaPrefix(r[urlIdx]?.trim() ?? '') || undefined,
      notes: unescapeFormulaPrefix(r[notesIdx]?.trim() ?? '') || undefined,
      favorite: false,
      oldPasswords,
      securityQuestions,
      createdAt: now,
      updatedAt: now,
      passwordChangedAt: now,
    });
  }

  return entries;
}

export function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
