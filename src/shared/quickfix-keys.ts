// SPDX-License-Identifier: GPL-3.0-or-later
// Public Ed25519 keys for the quick-fix channel (M12). keyId -> base64 raw public key.
//
// Key rotation (docs/quickfix-format.md): add the new key here and ship an extension update,
// keep both keys for the transition period, then sign with the new key and remove the old one.
//
// EMPTY until the maintainer generates the production key pair with `npm run quickfix:keygen`
// and stores the private key ONLY as the CI secret QUICKFIX_PRIVATE_KEY. While empty, the
// channel reports "not configured" and fetches nothing.
export const QUICKFIX_PUBLIC_KEYS: Readonly<Record<string, string>> = {};
