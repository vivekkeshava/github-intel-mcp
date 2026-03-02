# GitHub Intel MCP Server

A production-grade [Model Context Protocol](https://modelcontextprotocol.io) server that connects Claude to GitHub and exposes 3 intelligent engineering tools. Uses SQLite caching to stay well within GitHub API rate limits.

---

## What it does

Ask Claude things like:

- _"Analyze the health of `vercel/next.js`"_
- _"What's the risk score of PR #42 in my repo?"_
- _"Where are the bottlenecks in my team's workflow?"_

---

## Tools

### `analyze_repo`
Returns a full health report for any GitHub repository.

- **Activity score** (0–100) based on recent commits, open PRs, and contributor diversity
- **Top 5 contributors** by commit count
- **Top 10 high-churn files** — the files most frequently changed (highest risk areas)
- **Open PR summary** with count and age of oldest PR

### `risk_score_pr`
Scores the risk of a pull request as `LOW`, `MEDIUM`, `HIGH`, or `CRITICAL`.

Factors considered:
- Lines changed and file count
- Sensitive files touched (auth, config, migrations, secrets)
- Review coverage
- PR age and inactivity
- Author's commit history in the repo

Returns a score, the contributing factors, and a merge recommendation.

### `find_bottlenecks`
Identifies workflow blockers across all open PRs.

- **Stale PRs** — open beyond a configurable threshold with no recent activity
- **Overloaded reviewers** — engineers assigned to more than 3 PRs
- **Longest waiting** — top 5 oldest open PRs
- **Blocked authors** — contributors with more than 2 open PRs queued

---

## Architecture

```
Claude Desktop
     │
     │ MCP (stdio)
     ▼
src/index.ts          ← MCP server entry point
     │
     ├── tools/
     │   ├── analyzeRepo.ts
     │   ├── riskScorePR.ts
     │   └── findBottlenecks.ts
     │
     ├── github/
     │   └── client.ts     ← Octokit wrapper (retry + typed methods)
     │
     └── cache/
         └── db.ts         ← SQLite cache (repo: 10m, PR: 5m, commits: 15m)
```

---

## Setup

### Prerequisites

- Node.js v18+
- A GitHub Personal Access Token with `repo` and `read:user` scopes

### Install

```bash
git clone <this-repo>
cd github-intel-mcp
npm install
```

### Configure environment

```bash
cp .env.example .env
```

Edit `.env` and add your token:

```
GITHUB_TOKEN=ghp_your_token_here
```

### Build

```bash
npm run build
```

### Development mode

```bash
npm run dev
```

---

## Claude Desktop Integration

Add the following to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "github-intel": {
      "command": "node",
      "args": ["/absolute/path/to/github-intel-mcp/dist/index.js"],
      "env": {
        "GITHUB_TOKEN": "ghp_your_token_here"
      }
    }
  }
}
```

Restart Claude Desktop. The 3 tools will appear automatically.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Language | TypeScript (strict, no `any`) |
| MCP SDK | `@modelcontextprotocol/sdk` |
| GitHub API | `@octokit/rest` |
| Cache | `better-sqlite3` (SQLite) |
| Dev server | `tsx` |
| Build | `tsc` |

---

## Caching

Every GitHub API call checks SQLite first. Cache TTLs:

| Data | TTL |
|---|---|
| Repository metadata | 10 minutes |
| Pull request data | 5 minutes |
| Commit history | 15 minutes |

The cache file (`cache.db`) is created automatically at the project root on first run.

---

## Risk Score Reference

| Score | Level |
|---|---|
| 0 – 20 | LOW |
| 21 – 45 | MEDIUM |
| 46 – 70 | HIGH |
| 71+ | CRITICAL |
