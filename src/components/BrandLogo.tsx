import pingloomLogo from '../assets/images/pingloom_logo_1798783761333.jpg';

export const BRAND_NAME = 'Pingloom';

interface BrandLogoProps {
  showText?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, { img: string; text: string }> = {
  sm: { img: 'h-7 w-7', text: 'text-base' },
  md: { img: 'h-8 w-8', text: 'text-lg' },
  lg: { img: 'h-9 w-9', text: 'text-xl' },
};

export function BrandLogo({
  showText = true,
  size = 'md',
  tone = 'light',
  className = '',
}: BrandLogoProps) {
  const s = SIZE_CLASSES[size];
  const textColor = tone === 'dark' ? 'text-white' : 'text-slate-900';
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
      <img
        src={pingloomLogo}
        alt={`${BRAND_NAME} logo`}
        referrerPolicy="no-referrer"
        className={`${s.img} rounded-lg object-cover shrink-0`}
      />
      {showText && (
        <span className={`font-display ${s.text} font-bold tracking-tight ${textColor}`}>
          {BRAND_NAME}
        </span>
      )}
    </span>
  );
}
