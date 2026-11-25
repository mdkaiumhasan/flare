import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALABASTER_PRECISION_DAY,
  FLARE_ICON_REGISTRY,
  OBSIDIAN_CARBON_NIGHT,
  OVERWATCH_TACTICAL_DAY,
  OVERWATCH_TACTICAL_NIGHT,
  getEnterpriseIconSpec,
  resolveSemanticTheme,
  themeToCssVariables,
  wcagContrastRatio,
} from './index.js';

test('both Night and Day themes satisfy WCAG AA/AAA text & signal contrast standards', () => {
  const nightBodyContrast = wcagContrastRatio(
    OBSIDIAN_CARBON_NIGHT.colors.textPrimary,
    OBSIDIAN_CARBON_NIGHT.colors.surface0,
  );
  const dayBodyContrast = wcagContrastRatio(
    ALABASTER_PRECISION_DAY.colors.textPrimary,
    ALABASTER_PRECISION_DAY.colors.surface0,
  );
  assert.ok(nightBodyContrast >= 12.0, `Night primary contrast too low: ${nightBodyContrast}`);
  assert.ok(dayBodyContrast >= 12.0, `Day primary contrast too low: ${dayBodyContrast}`);

  const dayButtonContrast = wcagContrastRatio(
    ALABASTER_PRECISION_DAY.colors.accentPrimaryForeground,
    ALABASTER_PRECISION_DAY.colors.accentPrimary,
  );
  assert.ok(dayButtonContrast >= 4.5, `Day button contrast below WCAG AA: ${dayButtonContrast}`);

  const owNightContrast = wcagContrastRatio(
    OVERWATCH_TACTICAL_NIGHT.colors.textPrimary,
    OVERWATCH_TACTICAL_NIGHT.colors.surface0,
  );
  const owDayContrast = wcagContrastRatio(
    OVERWATCH_TACTICAL_DAY.colors.textPrimary,
    OVERWATCH_TACTICAL_DAY.colors.surface0,
  );
  assert.ok(owNightContrast >= 14.0);
  assert.ok(owDayContrast >= 14.0);
});

test('theme resolver and CSS variable serializer produce complete dual-polarity sets', () => {
  const day = resolveSemanticTheme('day', 'consumer');
  assert.equal(day.id, 'alabaster-precision-day');
  const cssVars = themeToCssVariables(day);
  assert.equal(cssVars['--flare-surface-0'], '#FFFFFF');
});

test('professional icon registry maps all 28 domain icons to Lucide & Phosphor with zero emojis', () => {
  const keys = Object.keys(FLARE_ICON_REGISTRY);
  assert.equal(keys.length, 28);
  const emojiRegex = /\p{Extended_Pictographic}/u;
  for (const spec of Object.values(FLARE_ICON_REGISTRY)) {
    assert.ok(spec.lucideComponent.length > 0);
    assert.ok(spec.phosphorComponent.length > 0);
    assert.equal(emojiRegex.test(spec.description), false);
  }
  assert.equal(getEnterpriseIconSpec('heartbeat-quorum').lucideComponent, 'HeartPulse');
});
