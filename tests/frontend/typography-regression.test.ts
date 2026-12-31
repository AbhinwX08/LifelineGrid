import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('Typography governance & regression safeguards (Issue 6 / Prompt 6.4)', () => {
  it('uses AnimatedText breathing animation and removes HyperText reload scramble from hero headings', () => {
    const landing = read('frontend/src/pages/LandingPage.tsx');
    const story = read('frontend/src/components/public/LifelineScrollStory.tsx');
    const anim = read('frontend/src/components/ui/animated-text.tsx');
    expect(landing).not.toContain('HyperText');
    expect(story).not.toContain('HyperText');
    expect(landing).toContain('<AnimatedText');
    expect(story).toContain('<AnimatedText');
    expect(anim).not.toContain('onMouseEnter');
    expect(anim).not.toContain('setInterval');
  });

  it('preserves exact approved hero and section headings in source', () => {
    const landing = read('frontend/src/pages/LandingPage.tsx');
    expect(landing).toContain('text="EVERY SECOND"');
    expect(landing).toContain('text="CONNECTS A LIFE"');
    expect(landing).toContain('text="TO CARE."');
    expect(landing).toContain('Lifeline Grid connects patients, emergency dispatchers, ambulance crews, hospitals');
    expect(landing).toContain('emergency healthcare ecosystem');

    const story = read('frontend/src/components/public/LifelineScrollStory.tsx');
    expect(story).toContain('text="One Emergency."');
    expect(story).toContain('text="Every Critical Connection"');
  });

  it('keeps Spanik as the signature display slot with approved Manrope fallback', () => {
    const tokens = read('frontend/src/styles/tokens.css');
    expect(tokens).toContain("--font-display-signature: 'Spanik', var(--font-display);");
    expect(tokens).toContain("--font-display: 'Manrope'");
    expect(tokens).toContain("--font-sans: 'DM Sans'");
    expect(tokens).toContain("--font-mono: 'IBM Plex Mono'");
    expect(tokens).toContain("--font-form: 'Inter Variable'");
  });

  it('avoids faux-bold 700 synthesis on IBM Plex Mono footer headings', () => {
    const footer = read('frontend/src/components/public/PublicFooter.tsx');
    expect(footer).not.toContain('font-mono text-[11px] font-bold');
    expect(footer).toContain('font-mono text-[11px] font-semibold');
  });

  it('restricts signature display class strictly away from chatbots and Future Scope labels', () => {
    const futureScope = read('frontend/src/components/public/FutureScopeSection.tsx');
    const chatbotCss = read('frontend/src/components/chatbot/chatbot-widget.css');
    expect(futureScope).not.toContain('type-display-signature');
    expect(chatbotCss).not.toContain('type-display-signature');
    expect(chatbotCss).not.toContain('--font-display-signature');
  });

  it('provides reusable Typography components consumed by the landing page', () => {
    const typoLib = read('frontend/src/components/ui/Typography.tsx');
    for (const sym of [
      'DisplayHeading',
      'HeroHeading',
      'SectionHeading',
      'CardTitle',
      'BodyText',
      'CaptionText',
      'MetadataText',
      'MetricValue',
      'IdentifierText',
    ]) {
      expect(typoLib).toContain(`export function ${sym}`);
    }
    expect(read('frontend/src/pages/LandingPage.tsx')).toContain('<DisplayHeading');
    expect(read('frontend/src/components/public/about/AboutLifelineSection.tsx')).toContain('<DisplayHeading');
  });

  it('eliminates duplicate hardcoded font-family fallback literals in consolidated CSS', () => {
    for (const file of [
      'frontend/src/styles/lifeline-scroll-story.css',
      'frontend/src/styles/frosted-clinical-folder.css',
      'frontend/src/styles/dispatcher-gis-map.css',
    ]) {
      const css = read(file);
      expect(css).not.toContain("var(--font-sans, '");
      expect(css).not.toContain("var(--font-display, '");
      expect(css).not.toContain("var(--font-mono, '");
    }
  });
});
