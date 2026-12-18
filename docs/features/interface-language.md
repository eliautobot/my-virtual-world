<!-- My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE). -->

# Interface language

Open **Settings → Display → Interface language**. Display is available even if the account
has no permission to view the installation's General settings. The change applies immediately
in this browser, not to the whole world, a connected provider or an agent. A reload restores
the choice from `mvw.language`. Clearing the browser's local site data resets the preference.

**Automatic** follows the browser's language list, not a location or IP lookup. English is the
source and fallback. The available translations are Spanish, Brazilian Portuguese, Simplified
Chinese, Japanese, Hindi, German, Korean, Russian, French, Indonesian and Thai. A Traditional
Chinese preference skips Simplified Chinese unless the user also requests Simplified Chinese.
The menu always displays each language's own name. An unavailable catalog falls back to
English and displays a retry button. The browser downloads only the requested local JSON,
not the full collection. No message or user content goes to a translation service.

## Scope and contributions

The initial release targets Settings, sign-in, office and world navigation, provider setup
and controls, chat navigation, upload notices and approval labels. Some detailed descriptions,
world features such as minigames, dynamic messages and provider-supplied content may still
show English. Catalogs contain shared provider text from My Virtual Office as well as
world-specific strings; key counts do not measure translated screens. Some additional world
translations used offline machine assistance and need native-speaker review. Identifiers,
provider choices, user names, file names, project names, chat text, credentials and commands
are not localization targets.

- Edit the matching `client/locales/<language>.json` file. Keys are normalized English labels;
  preserve case, punctuation, names, quantities and all `{placeholder}` tokens. Do not add markup.
  Leave a value in English if it cannot be safely translated. Add a key to every catalog.
- Add a new language's BCP 47 code and native name to `client/js/core/i18n.js`, create its JSON
  catalog and extend the desktop and phone checks. Current languages use left-to-right layouts.
- For new UI, mark only fixed text with `data-i18n`. Keep user data in a separate node. Put
  `translate="no"` on subtrees that should stay verbatim. Do not store a setting by its display
  string. Give each option a stable explicit value. The browser never treats translations as HTML.
  The runtime restores original labels in place rather than rebuilding panels and losing edits.
- The server already exposes the catalogs as public static files. No API, database migration,
  provider key, external translation service or administrative permission is required.

## Verification

Run `node --test tests/mvo-language.test.mjs` for region/script matching, catalog key parity,
installation setting labels, built-in provider field labels and placeholders. Run
`node tests/mvo-language-browser.mjs` with the project's test browser to exercise the real
client against the isolated demo server on desktop and phone, with simulated account and
provider responses. It tests all languages, selection, retry, storage, English restoration,
the sign-in and Settings dialogs, provider setup, upload and approval labels and preservation
of drafts and raw values. It does not create or authenticate real provider connections.

Shared provider dictionary material: My Virtual Office, copyright (c) 2026 My Virtual Office,
originally distributed under GNU AGPL-3.0 and included here by separate permission under
PolyForm Noncommercial 1.0.0. See [Licensing](../LICENSING.md#material-from-my-virtual-office).
