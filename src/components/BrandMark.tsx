import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Square KOMMU emblem with shield + keyhole and bold KOMMU wordmark integrated
 * inside the badge. Used for standalone slots (splash screen, empty state).
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-14 h-14' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    role="img"
    aria-label="KOMMU logo"
    className={className}
  >
    <rect
      x="1"
      y="1"
      width="62"
      height="62"
      rx="16"
      className="fill-slate-100 stroke-slate-200 dark:fill-[#111720] dark:stroke-white/10"
      strokeWidth="2"
    />
    <path
      d="M32 9L17 14.8V26.2C17 35.4 23.2 43.2 32 46C40.8 43.2 47 35.4 47 26.2V14.8L32 9Z"
      className="fill-emerald-50 stroke-emerald-600 dark:fill-[#16202A] dark:stroke-[#10B981]"
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <circle cx="32" cy="24.2" r="4" className="fill-emerald-600 dark:fill-[#10B981]" />
    <path
      d="M30.2 26.8H33.8L35 35.2H29L30.2 26.8Z"
      className="fill-emerald-600 dark:fill-[#10B981]"
    />
    <circle cx="32" cy="24.2" r="1.4" className="fill-emerald-50 dark:fill-[#111720]" />
    <text
      x="32"
      y="56.5"
      textAnchor="middle"
      fontFamily="'Space Grotesk', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
      fontSize="9.8"
      fontWeight="800"
      letterSpacing="0.9"
      className="fill-slate-900 dark:fill-slate-100"
    >
      KOMMU
    </text>
  </svg>
);

interface BrandShieldIconProps {
  className?: string;
}

/**
 * Compact shield icon without embedded text for pairing next to the KOMMU
 * wordmark in horizontal header lockups.
 */
export const BrandShieldIcon: React.FC<BrandShieldIconProps> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="0.75"
      y="0.75"
      width="38.5"
      height="38.5"
      rx="10"
      className="fill-slate-100 stroke-slate-200 dark:fill-[#111720] dark:stroke-white/10"
      strokeWidth="1.5"
    />
    <path
      d="M20 7.5L10.5 11.2V19.3C10.5 25.9 14.5 31.8 20 33.8C25.5 31.8 29.5 25.9 29.5 19.3V11.2L20 7.5Z"
      className="fill-emerald-50 stroke-emerald-600 dark:fill-[#16202A] dark:stroke-[#10B981]"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cx="20" cy="18.2" r="2.7" className="fill-emerald-600 dark:fill-[#10B981]" />
    <path
      d="M18.8 20.1H21.2L21.9 25.8H18.1L18.8 20.1Z"
      className="fill-emerald-600 dark:fill-[#10B981]"
    />
    <circle cx="20" cy="18.2" r="1" className="fill-emerald-50 dark:fill-[#111720]" />
  </svg>
);

interface BrandLogoProps {
  compact?: boolean;
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Horizontal brand lockup featuring the shield mark and crisp KOMMU wordmark.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  showSubtitle = false,
  className = '',
}) => (
  <div className={`flex items-center gap-2.5 min-w-0 ${className}`}>
    <BrandShieldIcon className={`${compact ? 'w-7 h-7' : 'w-8 h-8'} shrink-0`} />
    <div className="flex flex-col leading-tight min-w-0 w-fit">
      <span
        className={`font-display font-extrabold tracking-[0.08em] text-slate-900 dark:text-slate-100 whitespace-nowrap ${
          compact ? 'text-sm' : 'text-[15px]'
        }`}
      >
        KOMMU
      </span>
      {showSubtitle && (
        <span
          className={`font-display font-semibold tracking-normal text-emerald-700 dark:text-emerald-400 whitespace-nowrap ${
            compact ? 'text-[9.5px]' : 'text-[10.5px]'
          }`}
        >
          Cipher Vault
        </span>
      )}
    </div>
  </div>
);
