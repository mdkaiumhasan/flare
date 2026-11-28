import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALABASTER_PRECISION_DAY,
  FLARE_ICON_REGISTRY,
  OBSIDIAN_CARBON_NIGHT,
  OVERWATCH_TACTICAL_DAY,
  OVERWATCH_TACTICAL_NIGHT,
  resolveFlareIconRenderPlan,
  resolveSemanticTheme,
  themeToCssVariables,
  wcagContrastRatio,
} from './index.js';

test('both Night and Day themes satisfy WCAG AA/AAA text, button, and Showdown contrast', () => {
  assert.ok(
    wcagContrastRatio(OBSIDIAN_CARBON_NIGHT.colors.textPrimary, OBSIDIAN_CARBON_NIGHT.colors.surface0) >= 12.0,
  );
  assert.ok(
    wcagContrastRatio(ALABASTER_PRECISION_DAY.colors.textPrimary, ALABASTER_PRECISION_DAY.colors.surface0) >= 12.0,
  );
  assert.ok(
    wcagContrastRatio(
      ALABASTER_PRECISION_DAY.colors.accentPrimaryForeground,
      ALABASTER_PRECISION_DAY.colors.accentPrimary,
    ) >= 4.5,
  );
  assert.ok(
    wcagContrastRatio(
      ALABASTER_PRECISION_DAY.colors.accentShowdownForeground,
      ALABASTER_PRECISION_DAY.colors.accentShowdown,
    ) >= 4.5,
  );
  assert.ok(
    wcagContrastRatio(OVERWATCH_TACTICAL_NIGHT.colors.textPrimary, OVERWATCH_TACTICAL_NIGHT.colors.surface0) >= 14.0,
  );
  assert.ok(
    wcagContrastRatio(OVERWATCH_TACTICAL_DAY.colors.textPrimary, OVERWATCH_TACTICAL_DAY.colors.surface0) >= 14.0,
  );
});

test('theme resolver and CSS variable serializer include Showdown and surface variables', () => {
  const day = resolveSemanticTheme('day', 'consumer');
  const cssVars = themeToCssVariables(day);
  assert.equal(cssVars['--flare-surface-0'], '#FFFFFF');
  assert.equal(cssVars['--flare-accent-showdown'], '#7E22CE');
});

test('unified icon render planner switches cleanly between Lucide stroke and Phosphor active weights', async () => {
  assert.equal(Object.keys(FLARE_ICON_REGISTRY).length, 29);

  const inactivePlan = resolveFlareIconRenderPlan({ name: 'heartbeat-quorum', active: false });
  assert.equal(inactivePlan.library, 'lucide');
  assert.equal(inactivePlan.componentName, 'HeartPulse');

  const activePlan = resolveFlareIconRenderPlan({ name: 'heartbeat-quorum', active: true, size: 20 });
  assert.equal(activePlan.library, 'phosphor');
  assert.equal(activePlan.componentName, 'Heartbeat');
  assert.equal(activePlan.phosphorWeight, 'fill');
  assert.equal(activePlan.size, 20);

  const { resolveTalksCustomIconTint, FLARE_TALKS_ICON_PATH } = await import('./index.js');
  const inactiveTalks = resolveTalksCustomIconTint({ theme: 'day', active: false });
  const activeTalks = resolveTalksCustomIconTint({ theme: 'day', active: true });
  const primaryBtnTalks = resolveTalksCustomIconTint({ theme: 'day', onPrimaryButton: true });
  assert.equal(inactiveTalks.assetPath, FLARE_TALKS_ICON_PATH);
  assert.equal(inactiveTalks.renderMode, 'template-alpha-mask');
  assert.equal(inactiveTalks.tintColor, '#64748B');
  assert.equal(activeTalks.tintColor, '#EC297B');
  assert.equal(primaryBtnTalks.tintColor, '#FFFFFF');
});

test('official FLARE brand logo SVG renders with precision flame path', async () => {
  const { FLARE_BRAND_LOGO_PATH, renderFlareBrandLogoSvg } = await import('./index.js');
  assert.ok(FLARE_BRAND_LOGO_PATH.startsWith('M12 2C'));
  const svg = renderFlareBrandLogoSvg(24);
  assert.ok(svg.includes('viewBox="0 0 24 24"'));
  assert.ok(svg.includes('fill="currentColor"'));
  assert.ok(svg.includes(FLARE_BRAND_LOGO_PATH));
});
