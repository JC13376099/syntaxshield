// SPDX-License-Identifier: GPL-3.0-or-later
// Public Ed25519 keys for the quick-fix channel (M12). keyId -> base64 raw public key.
//
// Key rotation (docs/quickfix-format.md): add the new key here and ship an extension update,
// keep both keys for the transition period, then sign with the new key and remove the old one.
//
// Production key generated 2026-12-01 with `npm run quickfix:keygen`. The private key exists ONLY
// as the GitHub secret QUICKFIX_PRIVATE_KEY (keyId in QUICKFIX_KEY_ID); no other copy is kept.
export const QUICKFIX_PUBLIC_KEYS: Readonly<Record<string, string>> = {
  k20261201: 'JXuCdffO6RNQ/oSQJPLhO9lDfYSOy27hQVD7h5ymxqg=',
};
