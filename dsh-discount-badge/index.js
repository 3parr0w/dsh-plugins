/**
 * dsh-discount-badge — host half.
 *
 * All of the work happens in the browser: `exports["./client"]`
 * (`lib/client.js`) draws a small badge in `conversation.header.leading` that
 * reports whether DeepSeek's off-peak (50% off) pricing window is open and how
 * long it has left. The host half exists because every browser plugin is a
 * Loader entry whose package needs a Node entry point; it registers no service,
 * route or tool and takes no configuration.
 *
 * @see README.md
 */

/** Host plugin body — this package contributes browser presentation only. */
export function apply() {}
