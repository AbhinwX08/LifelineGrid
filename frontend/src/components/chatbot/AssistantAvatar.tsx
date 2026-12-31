import { useEffect, useState } from 'react';

interface AssistantAvatarProps {
  src: string | null;
  initials: string;
  alt: string;
  accentHex: string;
  sizeClass?: string;
  textSizeClass?: string;
  ring?: boolean;
  decorative?: boolean;
}

/**
 * Circular portrait renderer for all six Lifeline Grid AI assistants.
 * - Preserves original face proportions with sharp `object-cover object-top` cropping.
 * - Gracefully falls back to crisp initials if missing (e.g., HAVEN pending upload) or load error.
 * - NEVER substitutes another assistant's face as a fallback.
 */
export function AssistantAvatar({
  src,
  initials,
  alt,
  accentHex,
  sizeClass = 'h-9 w-9',
  textSizeClass = 'text-xs',
  ring = false,
  decorative = false,
}: AssistantAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [src]);
  const showImage = Boolean(src) && !imgFailed;

  const ringStyle = ring
    ? {
        borderColor: `${accentHex}aa`,
        boxShadow: `0 0 0 2px ${accentHex}2a, 0 8px 22px -6px ${accentHex}66`,
      }
    : { borderColor: `${accentHex}88` };

  if (!showImage) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full border font-extrabold tracking-wide text-[#041421] select-none ${sizeClass} ${textSizeClass}`}
        style={{ backgroundColor: accentHex, ...ringStyle }}
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : alt}
        aria-hidden={decorative ? true : undefined}
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden rounded-full border bg-[#0b2338] ${sizeClass}`}
      style={ringStyle}
      aria-hidden={decorative ? true : undefined}
    >
      <picture className="h-full w-full">
        {src!.startsWith('/assets/chatbot-avatars/') && src!.endsWith('.png') ? (
          <source srcSet={src!.replace(/\.png$/i, '.webp')} type="image/webp" />
        ) : null}
        <img
          src={src!}
          alt={decorative ? '' : alt}
          loading="eager"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-top transition-opacity duration-200 motion-reduce:transition-none"
        />
      </picture>
    </span>
  );
}
