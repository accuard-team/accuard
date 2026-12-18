/**
 * The Accuard mark: three pieces turning around a centre. Drawn in the brand green on any
 * ground. The shapes are traced from the master artwork (1600 px PNG), in a 100-unit box.
 */
export const LOGO_PATH =
  'M28.31 95.67 36.55 95.79 63.07 77.91 70.30 78.03 60.53 84.88 97.95 84.88 77.53 71.18 41.88 71.18 28.18 80.44ZM28.05 23.74 27.55 24.00 23.49 30.72 25.52 62.81 21.84 68.90 20.82 56.85 1.92 89.20 24.25 78.29 42.01 47.97 40.87 31.23ZM46.32 4.08 44.67 28.82 62.18 59.13 77.53 66.62 90.47 59.01 86.41 51.78 57.48 37.57 54.44 32.24 54.31 31.48 65.10 36.55Z';

export const LOGO_GREEN = '#00dea3';

export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      focusable="false"
    >
      <path fill={LOGO_GREEN} d={LOGO_PATH} />
    </svg>
  );
}
