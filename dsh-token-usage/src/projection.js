/**
 * DSH session projection definition for per-model token accounting.
 *
 * `state.view` is kept inside the fold state so `wire.view` can return the same
 * object reference until recorded usage actually changes. Route-only events
 * update internal state without publishing a new Client value.
 */

import {
  TOKEN_USAGE_PROJECTION_KEY,
  TOKEN_USAGE_STATE_VERSION,
  applyTokenUsageEvent,
  createTokenUsageState,
  tokenUsageStateSchema,
  tokenUsageViewSchema,
} from './usage.js'

export const tokenUsageByModelProjection = {
  key: TOKEN_USAGE_PROJECTION_KEY,
  stateVersion: TOKEN_USAGE_STATE_VERSION,
  stateSchema: tokenUsageStateSchema,
  init: () => createTokenUsageState(),
  apply: applyTokenUsageEvent,
  wire: {
    viewSchema: tokenUsageViewSchema,
    view: state => state.view,
    summary: true,
  },
}
