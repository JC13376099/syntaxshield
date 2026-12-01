// SPDX-License-Identifier: GPL-3.0-or-later
// Issue sinks for the watcher: GitHub REST (CI) and an in-memory dry run (tests/local).

export interface IssueInput {
  key: string;
  title: string;
  body: string;
  labels: string[];
}

export interface IssueSink {
  /** Returns the issue number if an issue with this watcher key already exists. */
  find(key: string): Promise<number | null>;
  create(issue: IssueInput): Promise<number>;
}

export const keyMarker = (key: string) => `<!-- watcher-key: ${key} -->`;

const LABEL_COLORS: Record<string, string> = {
  'relevanz:hoch': 'b60205',
  'relevanz:mittel': 'fbca04',
  'relevanz:niedrig': 'c2e0c6',
};

export class MemorySink implements IssueSink {
  issues: (IssueInput & { number: number })[] = [];
  async find(key: string) {
    return this.issues.find((i) => i.key === key)?.number ?? null;
  }
  async create(issue: IssueInput) {
    const number = this.issues.length + 1;
    this.issues.push({ ...issue, number });
    return number;
  }
}

export class GitHubSink implements IssueSink {
  private knownLabels = new Set<string>();
  constructor(
    private repo: string,
    private token: string,
    private fetchFn: typeof fetch = fetch,
  ) {}

  private async api(path: string, init: RequestInit = {}) {
    const res = await this.fetchFn(`https://api.github.com${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
    });
    return res;
  }

  private async ensureLabel(name: string) {
    if (this.knownLabels.has(name)) return;
    const res = await this.api(`/repos/${this.repo}/labels/${encodeURIComponent(name)}`);
    if (res.status === 404) {
      await this.api(`/repos/${this.repo}/labels`, {
        method: 'POST',
        body: JSON.stringify({ name, color: LABEL_COLORS[name] ?? 'ededed' }),
      });
    }
    this.knownLabels.add(name);
  }

  private index: Map<string, number> | null = null;

  /**
   * Looks up existing watcher issues via the issues list API (label "watcher", open + closed).
   * The search API is not used because its index lags behind new issues (duplicates).
   */
  async find(key: string) {
    if (!this.index) {
      this.index = new Map();
      for (let page = 1; page <= 20; page++) {
        const res = await this.api(`/repos/${this.repo}/issues?labels=watcher&state=all&per_page=100&page=${page}`);
        if (!res.ok) break;
        const list = (await res.json()) as { number: number; body?: string | null }[];
        for (const i of list) {
          const m = /<!-- watcher-key: ([\w-]+) -->/.exec(i.body ?? '');
          if (m) this.index.set(m[1]!, i.number);
        }
        if (list.length < 100) break;
      }
    }
    return this.index.get(key) ?? null;
  }

  async create(issue: IssueInput) {
    for (const l of issue.labels) await this.ensureLabel(l);
    const res = await this.api(`/repos/${this.repo}/issues`, {
      method: 'POST',
      body: JSON.stringify({ title: issue.title, body: `${issue.body}\n\n${keyMarker(issue.key)}`, labels: issue.labels }),
    });
    if (!res.ok) throw new Error(`issue creation failed: HTTP ${res.status}`);
    const number = ((await res.json()) as { number: number }).number;
    this.index?.set(issue.key, number);
    return number;
  }
}
