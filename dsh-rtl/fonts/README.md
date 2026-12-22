# Bundled font

`Vazirmatn-*.woff2` — the variable Vazirmatn webfont (weight axis 100–900),
split into the three unicode subsets fontsource publishes:

| File | Subset | Size |
|---|---|---|
| `Vazirmatn-arabic.woff2` | Arabic script (Persian, Arabic, Urdu, …) | 46 KB |
| `Vazirmatn-latin.woff2` | Latin | 34 KB |
| `Vazirmatn-latin-ext.woff2` | Latin extended | 22 KB |

Source: [`@fontsource-variable/vazirmatn`](https://www.npmjs.com/package/@fontsource-variable/vazirmatn)
5.2.8 (which republishes the upstream [Vazirmatn](https://github.com/rastikerdar/vazirmatn)
project, v33.003), SIL Open Font License 1.1 — see [`OFL.txt`](OFL.txt).

`scripts/build-client.mjs` base64-encodes these files into the generated
`lib/client.js` as `@font-face` data URIs, so the running plugin needs no
external files or network access.
