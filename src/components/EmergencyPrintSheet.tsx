import React from 'react';
import type { CredentialEntry } from '../types/vault';

interface EmergencyPrintSheetProps {
  entries: CredentialEntry[];
  active: boolean;
}

export const EmergencyPrintSheet: React.FC<EmergencyPrintSheetProps> = ({ entries, active }) => {
  if (!active) return null;

  return (
    <div className="print-only p-8 bg-white text-black font-sans">
      <header className="border-b-2 border-black pb-4 mb-6">
        <h1 className="text-2xl font-bold">CipherBox Emergency Credential Sheet</h1>
        <p className="text-xs text-gray-600 mt-1">
          Generated locally on {new Date().toLocaleString()} · {entries.length} entries · Store in a locked physical safe.
        </p>
      </header>

      <div className="space-y-6">
        {entries.map((entry) => (
          <div key={entry.id} className="border-b border-gray-300 pb-4 break-inside-avoid">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-bold">{entry.title}</h2>
              <span className="text-xs text-gray-600">{entry.category}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
              <div>
                <strong>User ID:</strong> <span className="font-mono">{entry.username || '—'}</span>
              </div>
              <div>
                <strong>Password:</strong> <span className="font-mono">{entry.password || '—'}</span>
              </div>
              {entry.url && (
                <div className="col-span-2">
                  <strong>URL:</strong> <span>{entry.url}</span>
                </div>
              )}
            </div>

            {entry.oldPasswords.length > 0 && (
              <div className="mt-2 text-xs">
                <strong>Old Passwords:</strong>{' '}
                <span className="font-mono">
                  {entry.oldPasswords.map((o) => `${o.value} (${o.changedAt.slice(0, 10)})`).join(', ')}
                </span>
              </div>
            )}

            {entry.securityQuestions.length > 0 && (
              <div className="mt-2 text-xs space-y-0.5">
                <strong>Security Questions:</strong>
                {entry.securityQuestions.map((q) => (
                  <div key={q.id} className="pl-2">
                    {q.question} — <span className="font-mono">{q.answer}</span>
                  </div>
                ))}
              </div>
            )}

            {entry.notes && (
              <div className="mt-2 text-xs">
                <strong>Notes:</strong> {entry.notes}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
