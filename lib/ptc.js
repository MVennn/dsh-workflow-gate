import { createRequire } from "node:module";

/** Default on: Deep PTC sessions get the adaptation without extra setup. */
export const DEFAULT_DEEP_PTC_ADAPTATION = true;
export const DEEP_PTC_PRESET = "deep-ptc";
/** Host built-in Agent Mode preset (Web/Desktop default since DSH 0.4.1-alpha.1). */
export const PTC_PRESET = "ptc";

function loadSchema() {
  try { return createRequire(import.meta.url)("@deepseek-ai/schemastery"); }
  catch { return undefined; }
}

export function buildWorkflowGateConfig(schema) {
  if (!schema || typeof schema.object !== "function" || typeof schema.boolean !== "function") return undefined;
  return schema.object({
    deepPtcAdaptation: schema.boolean().default(DEFAULT_DEEP_PTC_ADAPTATION).volatile(),
  });
}

export const Config = buildWorkflowGateConfig(loadSchema());

function setting(config, key) {
  const value = config && config[key];
  if (value && typeof value.get === "function") return value.get();
  return value;
}

export function deepPtcAdaptationEnabled(config) {
  return setting(config, "deepPtcAdaptation") !== false;
}

// Mirrors deep-ptc-mode's own session check: registry last, stored header as fallback.
function sessionPreset(ctx, session) {
  if (!session) return undefined;
  let preset;
  try {
    const registry = typeof ctx?.get === "function" ? ctx.get("agentPresets") : undefined;
    if (registry && typeof registry.presetForSession === "function") preset = registry.presetForSession(session);
  } catch {}
  if (preset === undefined) preset = session.header?.agentPreset ?? session.agentPreset ?? session.preset;
  return preset;
}

function matchesPreset(preset, name) {
  // 0.4 多 persona 下 preset 可为 "<name>:xxx" 或带尾缀的声明，精确名与前缀都认。
  return typeof preset === 'string' && (preset === name || preset.startsWith(name + ':'));
}

/** Deep PTC preset only: its persona needs the workflow-gate precedence block. */
export function isDeepPtcSession(ctx, session) {
  return matchesPreset(sessionPreset(ctx, session), DEEP_PTC_PRESET);
}

/** Any PTC-shaped session: Deep PTC plus the host built-in Agent Mode ("ptc"). */
export function isPtcSession(ctx, session) {
  const preset = sessionPreset(ctx, session);
  return matchesPreset(preset, DEEP_PTC_PRESET) || matchesPreset(preset, PTC_PRESET);
}
