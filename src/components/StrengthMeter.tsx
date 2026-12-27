import React from 'react';
import { evaluatePasswordStrength } from '../utils/passwordGenerator';

interface StrengthMeterProps {
  password: string;
  showEntropy?: boolean;
}

export const StrengthMeter: React.FC<StrengthMeterProps> = ({
  password,
  showEntropy = true,
}) => {
  const strength = evaluatePasswordStrength(password);
  const labelColor =
    strength.score === 1
      ? 'text-rose-600 dark:text-rose-400'
      : strength.score === 2
      ? 'text-amber-700 dark:text-amber-400'
      : strength.score === 3
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-emerald-600 dark:text-emerald-300';

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors duration-200 ${
              password && step <= strength.score
                ? strength.barColor
                : 'bg-slate-200 dark:bg-white/[0.08]'
            }`}
          />
        ))}
      </div>
      {password && (
        <div className="flex items-center justify-between text-xs">
          <span className={`font-medium ${labelColor}`}>{strength.label}</span>
          {showEntropy && (
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {strength.entropyBits} bits
            </span>
          )}
        </div>
      )}
    </div>
  );
};
