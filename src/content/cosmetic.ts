// SPDX-License-Identifier: GPL-3.0-or-later
// Isolated-world content script, registered at document_start on granted origins (M4).
// It only announces the frame; the background injects user-origin CSS and dynamic scriptlets.
// Kept minimal so it costs almost nothing per frame.

import { ext } from '../platform/browser';

void ext.runtime.sendMessage({ type: 'cosmetic:ready' }).catch(() => undefined);
