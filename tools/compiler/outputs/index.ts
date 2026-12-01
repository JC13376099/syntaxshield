// SPDX-License-Identifier: GPL-3.0-or-later
import { chromiumOutput } from './chromium';
import { firefoxOutput } from './firefox';
import { safariOutput } from './safari';
import type { OutputModule, TargetName } from './types';

export const OUTPUT_MODULES: Record<TargetName, OutputModule> = {
  chromium: chromiumOutput,
  firefox: firefoxOutput,
  safari: safariOutput,
};
