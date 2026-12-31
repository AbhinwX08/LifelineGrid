import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface TypographyProps<T extends ElementType = 'p'> extends HTMLAttributes<HTMLElement> {
  as?: T;
  children: ReactNode;
  className?: string;
  id?: string;
}

/**
 * Selective signature display heading (Spanik slot → approved Manrope fallback).
 * Use ONLY for hero headlines and carefully selected major landing-page display
 * headings. NEVER use for body copy, tables, forms, nav, chatbots, or operational data.
 */
export function DisplayHeading({
  as: Tag = 'h2',
  children,
  className,
  ...rest
}: TypographyProps<'h1' | 'h2' | 'h3' | 'p' | 'span'>) {
  return (
    <Tag className={cn('type-display-signature', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Primary landing-page hero heading (Spanik slot, balanced wrapping, never clipped). */
export function HeroHeading({
  children,
  className,
  ...rest
}: Omit<TypographyProps<'h1'>, 'as'>) {
  return (
    <h1 className={cn('type-hero', className)} {...rest}>
      {children}
    </h1>
  );
}

/** Standard readable section heading (Manrope). */
export function SectionHeading({
  as: Tag = 'h2',
  children,
  className,
  ...rest
}: TypographyProps<'h1' | 'h2' | 'h3'>) {
  return (
    <Tag className={cn('type-h2', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Consistent card title (Manrope). */
export function CardTitle({
  as: Tag = 'h3',
  children,
  className,
  ...rest
}: TypographyProps<'h2' | 'h3' | 'h4'>) {
  return (
    <Tag className={cn('type-h3', className)} {...rest}>
      {children}
    </Tag>
  );
}

export interface BodyTextProps extends Omit<TypographyProps<'p' | 'div' | 'span'>, 'children'> {
  variant?: 'default' | 'muted';
  children: ReactNode;
}

/** Readable interface paragraph text (DM Sans). */
export function BodyText({
  as: Tag = 'p',
  variant = 'default',
  children,
  className,
  ...rest
}: BodyTextProps) {
  return (
    <Tag className={cn(variant === 'muted' ? 'type-body-muted' : 'type-body', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Compact supporting caption text (DM Sans). */
export function CaptionText({
  as: Tag = 'p',
  children,
  className,
  ...rest
}: TypographyProps<'p' | 'span' | 'figcaption'>) {
  return (
    <Tag className={cn('type-caption', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Compact monospace metadata/eyebrow label (IBM Plex Mono, native weight 500). */
export function MetadataText({
  as: Tag = 'span',
  children,
  className,
  ...rest
}: TypographyProps<'span' | 'p' | 'time'>) {
  return (
    <Tag className={cn('type-meta', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Tabular numerical KPI readout (IBM Plex Mono, tabular-nums). */
export function MetricValue({
  as: Tag = 'p',
  children,
  className,
  ...rest
}: TypographyProps<'p' | 'span' | 'div'>) {
  return (
    <Tag className={cn('type-kpi', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Technical identifier, timestamp, or reference code (IBM Plex Mono, tabular-nums). */
export function IdentifierText({
  as: Tag = 'span',
  children,
  className,
  ...rest
}: TypographyProps<'span' | 'code' | 'time'>) {
  return (
    <Tag className={cn('type-id', className)} {...rest}>
      {children}
    </Tag>
  );
}
