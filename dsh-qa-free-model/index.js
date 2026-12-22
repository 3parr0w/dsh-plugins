/**
 * dsh-qa-free-model — start every QA-preset Session on a free OpenRouter model.
 *
 * A preset declares tools, skills and a persona, but it cannot declare a
 * model: the model is a per-Session choice (`agent.model`) and its fallback is
 * the one process-wide default owned by `agent-default-model`. A preset
 * therefore inherits whatever the deployment default happens to be.
 *
 * This Host plugin closes that gap for exactly one preset. When an Agent is
 * created under the configured preset (default `qa`) and its Session records
 * no model choice yet, the plugin selects the first configured free OpenRouter
 * model that the provider catalog actually advertises. The choice is logged as
 * an ordinary `model/selection` Session event, so it is durable, visible in the
 * model seat, and freely overridable by the user afterwards.
 *
 * What it deliberately does not do:
 *   - override a Session that already recorded a model choice (a resumed
 *     Session, or one where the user picked a model);
 *   - touch a Session on another preset;
 *   - guess: when the catalog has been read successfully and holds none of the
 *     configured models, the Session keeps its default instead of routing to a
 *     model that would fail on the first request.
 *
 * Config (all optional):
 *   presetId        preset id whose Sessions get the free model   ('qa')
 *   provider        provider route to select from               ('openrouter')
 *   models          candidate model ids, first available wins   (five :free ids)
 *   reasoningEffort effort id to record, or '' for adapter Auto (unset)
 *   enabled         false turns the plugin into a no-op         (true)
 *   log             write one line per decision to the Host log  (true)
 */

export const name = 'qa-free-model'

/** The free model QA Sessions start on. Extra ids here become ordered fallbacks. */
const DEFAULT_MODELS = ['google/gemma-4-26b-a4b-it:free']

const DEFAULTS = {
  presetId: 'qa',
  provider: 'openrouter',
  models: DEFAULT_MODELS,
  reasoningEffort: undefined,
  enabled: true,
  log: true,
}

/** Read one non-empty string, falling back to a default. */
function stringOr(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

/** Normalize the row's raw config; a malformed field falls back instead of failing activation. */
function normalizeConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {}
  const models = Array.isArray(config.models)
    ? config.models.filter((model) => typeof model === 'string' && model.trim()).map((model) => model.trim())
    : []
  return {
    presetId: stringOr(config.presetId, DEFAULTS.presetId),
    provider: stringOr(config.provider, DEFAULTS.provider),
    models: models.length > 0 ? models : DEFAULT_MODELS,
    reasoningEffort: stringOr(config.reasoningEffort, undefined),
    enabled: config.enabled !== false,
    log: config.log !== false,
  }
}

/** Short message for a caught value. */
function messageOf(error) {
  if (error && typeof error === 'object' && typeof error.message === 'string') return error.message
  return String(error)
}

/** Run work outside the emitting listener so creation and preset switches are never blocked. */
function detach(log, work) {
  Promise.resolve()
    .then(work)
    .catch((error) => log(`failed: ${messageOf(error)}`))
}

/** Wait one bounded moment without blocking the caller's fiber. */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const log = (...parts) => {
    if (config.log) console.log('[qa-free-model]', ...parts)
  }
  if (!config.enabled) {
    log('disabled by config')
    return
  }

  /** Resolved target; `settled` also caches a negative catalog answer, for five minutes. */
  let target
  let settledAt
  /** In-flight resolution, shared by concurrent Sessions. */
  let pending

  /** How long a "none of the candidates is in the catalog" answer stays cached. */
  const NEGATIVE_TTL_MS = 5 * 60 * 1000

  /**
   * Resolve the model to select.
   * @returns {Promise<undefined | { provider: string, model: string }>}
   */
  function resolveTarget() {
    if (target) return Promise.resolve(target)
    if (settledAt !== undefined && Date.now() - settledAt < NEGATIVE_TTL_MS) return Promise.resolve(undefined)
    if (pending) return pending
    pending = (async () => {
      const llm = ctx.get('llm')
      if (llm && typeof llm.isModelInCatalog === 'function') {
        let catalogRead = true
        for (const model of config.models) {
          try {
            if (await llm.isModelInCatalog(config.provider, model)) {
              target = { provider: config.provider, model }
              return target
            }
          } catch (error) {
            // The provider refused or failed the catalog read; it may still route.
            catalogRead = false
            log(`catalog check failed for ${model}: ${messageOf(error)}`)
            break
          }
        }
        if (catalogRead) {
          log(`none of the configured models is in the ${config.provider} catalog; leaving the Session default`)
          return undefined
        }
      }
      target = { provider: config.provider, model: config.models[0] }
      return target
    })()
    return pending.finally(() => {
      pending = undefined
      settledAt = Date.now()
    })
  }

  /** The Session a live Agent runs, when the store still holds it. */
  function sessionOf(agent) {
    const sessions = ctx.get('sessions')
    if (!sessions || typeof sessions.get !== 'function') return undefined
    try {
      return sessions.get(agent.id)
    } catch {
      return undefined
    }
  }

  /** The preset id this Agent composes under, read from the composition first and the log second. */
  function presetOf(agent) {
    const presets = ctx.get('agentPresets')
    if (!presets) return undefined
    try {
      if (typeof presets.composedPreset === 'function') {
        const composed = presets.composedPreset(agent.ctx)
        if (composed) return composed
      }
    } catch (error) {
      log(`composed preset read failed: ${messageOf(error)}`)
    }
    try {
      const session = sessionOf(agent)
      if (session && typeof presets.presetForSession === 'function') {
        return presets.presetForSession(session) ?? undefined
      }
    } catch (error) {
      log(`recorded preset read failed: ${messageOf(error)}`)
    }
    return undefined
  }

  /**
   * The model choice this Session already records, if any.
   * @returns {{ known: boolean, choice?: { provider: string, model: string } }}
   */
  function recordedChoice(agent) {
    const projections = ctx.get('sessionProjections')
    const session = sessionOf(agent)
    if (!projections || !session || typeof projections.getProjections !== 'function') return { known: false }
    try {
      const snapshot = projections.getProjections(session, ['modelSelection'])
      const selection = snapshot && snapshot.modelSelection
      if (!selection) return { known: true, choice: undefined }
      const choice = selection.pending ?? selection.lastUsed
      if (choice && choice.provider && choice.model) return { known: true, choice }
      return { known: true, choice: undefined }
    } catch (error) {
      log(`model selection read failed: ${messageOf(error)}`)
      return { known: false }
    }
  }

  /**
   * Read the Agent's preset, retrying briefly while the composition is still landing.
   * The retry only runs when neither source named a preset, so a Session created under
   * another preset costs one synchronous read and nothing more.
   */
  async function presetWithRetry(agent) {
    const preset = presetOf(agent)
    if (preset) return preset
    for (const delay of [250, 500, 1000]) {
      await sleep(delay)
      const later = presetOf(agent)
      if (later) return later
    }
    return undefined
  }

  /** Select the free model for one Agent unless its Session already records a choice. */
  async function chooseFor(agent, reason, requireFresh, settle) {
    if (!agent || !agent.model || typeof agent.model.select !== 'function') return
    const preset = settle ? await presetWithRetry(agent) : presetOf(agent)
    if (preset !== config.presetId) return

    const structured = recordedChoice(agent)
    if (structured.choice) {
      log(`session ${agent.id} already records ${structured.choice.provider}/${structured.choice.model}; leaving it`)
      return
    }
    if (!structured.known && requireFresh) {
      log(`session ${agent.id} has no readable model selection and is not fresh; leaving it`)
      return
    }

    const resolved = await resolveTarget()
    if (!resolved) return

    let previous
    try {
      previous = typeof agent.model.current === 'function' ? agent.model.current() : undefined
    } catch {
      previous = undefined
    }
    if (previous && previous.provider === resolved.provider && previous.model === resolved.model) return

    const selection = { provider: resolved.provider, model: resolved.model }
    if (config.reasoningEffort) selection.reasoningEffort = config.reasoningEffort
    await agent.model.select(selection)
    log(`selected ${resolved.provider}/${resolved.model} for session ${agent.id} (${reason})`)
  }

  // Warm the target at activation, so a QA Session created later selects without
  // waiting on catalog I/O. Skipped while the llm seam is still missing, because an
  // unverified first candidate must not be cached as the answer.
  if (ctx.get('llm')) {
    void resolveTarget().catch(() => {})
  }

  // A new Agent under the QA preset starts on a free model. This listener is awaited
  // before creation resolves, and the loop holds queued input until it finishes, so
  // the selection lands before the first request is prepared.
  ctx.on('agent/created', async ({ agent, source }) => {
    try {
      const preset = presetOf(agent)
      if (preset !== config.presetId) {
        // The composition may still be landing; retry once creation is over, which
        // means outside this awaited listener.
        if (!preset) detach(log, () => chooseFor(agent, `created:${source ?? 'startup'}`, false, true))
        return
      }
      await chooseFor(agent, `created:${source ?? 'startup'}`, source !== 'startup', false)
    } catch (error) {
      log(`creation check failed: ${messageOf(error)}`)
    }
  })

  // A Session that commits the preset before its first turn gets the same treatment.
  ctx.on('agent-preset/selected', (sessionId, agentPreset) => {
    if (agentPreset !== config.presetId) return
    detach(log, async () => {
      const agents = ctx.get('agents')
      const agent = agents && typeof agents.get === 'function' ? agents.get(sessionId) : undefined
      if (!agent) return
      await chooseFor(agent, 'preset-selected', false, false)
    })
  })
}
