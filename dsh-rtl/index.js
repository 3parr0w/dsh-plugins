/**
 * dsh-rtl — host half.
 *
 * The presentation layer lives entirely in the browser: this package's
 * `exports["./client"]` (`lib/client.js`) is loaded into the Web page, and the
 * Host half exists only because every browser plugin is a Loader entry whose
 * package needs a Node entry point. It registers no Host service, route or
 * tool and takes no configuration.
 *
 * @see README.md for what the browser half does.
 */

/** Host plugin body — this package contributes browser presentation only. */
export function apply() {}
