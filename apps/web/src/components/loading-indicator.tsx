import Image from 'next/image';

type LoadingSize = 'inline' | 'section' | 'screen';

interface LoadingIndicatorProps {
  readonly label: string;
  readonly size?: LoadingSize;
}

const imageAssets: Record<LoadingSize, { readonly height: number; readonly src: string; readonly width: number }> = {
  inline: { height: 128, src: '/in-cash-out-loading-128.png', width: 128 },
  section: { height: 256, src: '/in-cash-out-loading-256.png', width: 256 },
  screen: { height: 1254, src: '/in-cash-out-loading.png', width: 1254 },
};

export function LoadingIndicator({ label, size = 'section' }: LoadingIndicatorProps) {
  const asset = imageAssets[size];
  return (
    <span aria-live="polite" aria-busy="true" className={`loading-indicator loading-indicator--${size}`} role="status">
      <Image alt="" aria-hidden="true" className="loading-indicator__image" height={asset.height} src={asset.src} unoptimized width={asset.width} />
      <span>{label}</span>
    </span>
  );
}
