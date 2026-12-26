interface ClinicalPacketBadgeProps {
  stage: string;
  size?: 'sm' | 'md';
}

const STAGE_STYLES: Record<string, string> = {
  NO_PACKET: 'border-[#41657a] bg-[#0d2b40] text-[#a9c2d0]',
  DRAFT: 'border-[#41657a] bg-[#0d2b40] text-[#c6dce8]',
  SUBMITTED: 'border-[#27e8f2]/50 bg-[#00d5e8]/15 text-[#7ef2ff]',
  UNDER_REVIEW: 'border-[#a78bfa]/50 bg-[#7c5cfc]/20 text-[#ddd6fe]',
  CLARIFICATION_REQUESTED: 'border-[#ffb547]/55 bg-[#ffb547]/15 text-[#ffd38f]',
  UPDATED_BY_CREW: 'border-[#27e8f2]/60 bg-[#00a99d]/20 text-[#99f6e4]',
  REVIEWED: 'border-[#00c99a]/55 bg-[#00c99a]/15 text-[#7ef2d4]',
  HANDOVER_READY: 'border-[#00c99a]/70 bg-[#00c99a]/25 text-[#a7f3d0]',
  CLOSED: 'border-[#41657a] bg-[#0d2b40] text-[#96b3c4]',
};

export function ClinicalPacketBadge({ stage, size = 'sm' }: ClinicalPacketBadgeProps) {
  const style = STAGE_STYLES[stage] ?? STAGE_STYLES['NO_PACKET']!;
  const label = stage.replaceAll('_', ' ');
  return (
    <span
      className={`inline-flex items-center rounded-full border font-mono font-bold uppercase ${style} ${
        size === 'md' ? 'px-3 py-1 text-[11px]' : 'px-2 py-0.5 text-[9px]'
      }`}
    >
      {label}
    </span>
  );
}
