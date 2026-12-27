export type ClassValue = string | number | null | undefined | false;

export function cn(...inputs: ClassValue[]): string {
  return inputs.filter((value): value is string | number => Boolean(value)).join(' ');
}
