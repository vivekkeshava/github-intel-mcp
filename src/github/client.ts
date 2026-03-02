import { Octokit } from "@octokit/rest";
import type { RepoData, CommitData, PRData, ReviewData, ContributorData } from "../types.js";
import { getCached, setCache } from "../cache/db.js";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const error = err as { status?: number };
      if (error.status === 429 && attempt < retries - 1) {
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (error.status === 404) {
        throw new Error("Repo not found. Check owner/repo name.");
      }
      if (error.status === 429) {
        throw new Error("GitHub API rate limit hit. Try again in a few minutes.");
      }
      throw err;
    }
  }
  throw new Error("GitHub API rate limit hit. Try again in a few minutes.");
}

export async function getRepo(owner: string, repo: string): Promise<RepoData> {
  const cacheKey = `${owner}/${repo}`;
  const cached = getCached<RepoData>("repo_cache", cacheKey);
  if (cached) return cached;

  const [repoRes, contributorsRes, pullsRes] = await Promise.all([
    withRetry(() => octokit.repos.get({ owner, repo })),
    withRetry(() =>
      octokit.repos.listContributors({ owner, repo, per_page: 20 })
    ),
    withRetry(() =>
      octokit.pulls.list({ owner, repo, state: "open", per_page: 1 })
    ),
  ]);

  // Get open PR count via Link header
  let openPRsCount = pullsRes.data.length;
  const linkHeader = (pullsRes.headers as Record<string, string | undefined>)["link"];
  if (linkHeader) {
    const match = linkHeader.match(/page=(\d+)>; rel="last"/);
    if (match) openPRsCount = parseInt(match[1], 10);
  }

  const contributors: ContributorData[] = (contributorsRes.data as Array<{ login?: string; contributions: number }>).map((c) => ({
    login: c.login ?? "unknown",
    contributions: c.contributions,
  }));

  const data: RepoData = {
    fullName: repoRes.data.full_name,
    description: repoRes.data.description ?? "",
    stars: repoRes.data.stargazers_count,
    openPRsCount,
    contributors,
    defaultBranch: repoRes.data.default_branch,
  };

  setCache("repo_cache", cacheKey, data);
  return data;
}

export async function getCommits(
  owner: string,
  repo: string
): Promise<CommitData[]> {
  const cacheKey = `${owner}/${repo}`;
  const cached = getCached<CommitData[]>("commits_cache", cacheKey);
  if (cached) return cached;

  const commitsRes = await withRetry(() =>
    octokit.repos.listCommits({ owner, repo, per_page: 100 })
  );

  const commits: CommitData[] = await Promise.all(
    commitsRes.data.map(async (c) => {
      const detail = await withRetry(() =>
        octokit.repos.getCommit({ owner, repo, ref: c.sha })
      );
      return {
        sha: c.sha,
        author: c.commit.author?.name ?? c.author?.login ?? "unknown",
        date: c.commit.author?.date ?? "",
        message: c.commit.message,
        filesChanged: (detail.data.files ?? []).map((f) => f.filename ?? ""),
      };
    })
  );

  setCache("commits_cache", cacheKey, commits);
  return commits;
}

export async function getPR(
  owner: string,
  repo: string,
  prNumber: number
): Promise<PRData> {
  const cacheKey = `${owner}/${repo}:${prNumber}`;
  const cached = getCached<PRData>("pr_cache", cacheKey);
  if (cached) return cached;

  const [prRes, filesRes, reviewsRes] = await Promise.all([
    withRetry(() => octokit.pulls.get({ owner, repo, pull_number: prNumber })),
    withRetry(() =>
      octokit.pulls.listFiles({ owner, repo, pull_number: prNumber, per_page: 100 })
    ),
    withRetry(() =>
      octokit.pulls.listReviews({ owner, repo, pull_number: prNumber })
    ),
  ]);

  const data: PRData = {
    number: prRes.data.number,
    title: prRes.data.title,
    author: prRes.data.user?.login ?? "unknown",
    createdAt: prRes.data.created_at,
    updatedAt: prRes.data.updated_at,
    filesChanged: filesRes.data.map((f) => ({
      filename: f.filename,
      changes: f.changes,
      additions: f.additions,
      deletions: f.deletions,
    })),
    reviewers: (prRes.data.requested_reviewers ?? []).map((r) => r.login),
    reviewCount: reviewsRes.data.length,
    additions: prRes.data.additions,
    deletions: prRes.data.deletions,
    state: prRes.data.state,
  };

  setCache("pr_cache", cacheKey, data);
  return data;
}

export async function getOpenPRs(
  owner: string,
  repo: string
): Promise<PRData[]> {
  const pullsRes = await withRetry(() =>
    octokit.pulls.list({ owner, repo, state: "open", per_page: 100 })
  );

  return Promise.all(
    pullsRes.data.map((pr) => getPR(owner, repo, pr.number))
  );
}

export async function getPRReviews(
  owner: string,
  repo: string,
  prNumber: number
): Promise<ReviewData[]> {
  const reviewsRes = await withRetry(() =>
    octokit.pulls.listReviews({ owner, repo, pull_number: prNumber })
  );

  return reviewsRes.data.map((r) => ({
    reviewer: r.user?.login ?? "unknown",
    state: r.state,
    submittedAt: r.submitted_at ?? "",
  }));
}
