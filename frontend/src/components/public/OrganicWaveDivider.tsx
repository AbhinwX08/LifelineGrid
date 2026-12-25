interface OrganicWaveDividerProps {
  fill?: string;
  accentOpacity?: number;
}

export function OrganicWaveDivider({
  fill = '#FFFFFF',
  accentOpacity = 0.12,
}: OrganicWaveDividerProps) {
  return (
    <svg
      viewBox="0 0 1440 84"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-12 w-full sm:h-16 lg:h-[76px]"
    >
      <path
        d="M0,32 C360,96 1080,-22 1440,42 L1440,84 L0,84 Z"
        fill="#00A99D"
        fillOpacity={accentOpacity}
      />
      <path
        d="M0,52 C420,104 1020,8 1440,56 L1440,84 L0,84 Z"
        fill={fill}
      />
    </svg>
  );
}
