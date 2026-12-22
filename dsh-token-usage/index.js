/**
 * Host half of the per-model session token usage bundle.
 *
 * The plugin registers one pure Session projection unit. DSH's own projection
 * registry folds committed Session events, checkpoints the resulting state in
 * its existing cache, sends the wire value through Session summaries and the
 * live control stream, and removes it on unload.
 */

import { tokenUsageByModelProjection } from './src/projection.js'

export const name = 'token-usage-by-model'
export const inject = ['sessionProjections']

/**
 * Register the projection on this plugin's fiber.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @returns {Promise<void>}
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register(tokenUsageByModelProjection)
}
