import { getRepo, getCommits, getOpenPRs } from "../github/client.js";

export const analyzeRepoSchema = {
  name: "analyze_repo",
  description:
    "Analyzes a GitHub repository and returns health metrics including top contributors, most changed files (churn), open PR summary, and overall activity score.",
  inputSchema: {
    type: "object",
    properties: {
      owner: { type: "string", description: "GitHub repo owner or org" },
      repo: { type: "string", description: "Repository name" },
    },
    required: ["owner", "repo"],
  },
};

export async function analyzeRepo(
  owner: string,
  repo: string
): Promise<object> {
  const [repoData, commits, openPRs] = await Promise.all([
    getRepo(owner, repo),
    getCommits(owner, repo),
    getOpenPRs(owner, repo),
  ]);

  // Churn map: file -> commit count
  const churnMap = new Map<string, number>();
  for (const commit of commits) {
    for (const file of commit.filesChanged) {
      churnMap.set(file, (churnMap.get(file) ?? 0) + 1);
    }
  }
  const highChurnFiles = [...churnMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([file, count]) => ({ file, commitCount: count }));

  // Contributor summary: top 5 by commit count
  const contributorCommits = new Map<string, number>();
  for (const commit of commits) {
    contributorCommits.set(
      commit.author,
      (contributorCommits.get(commit.author) ?? 0) + 1
    );
  }
  const topContributors = [...contributorCommits.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([author, commitCount]) => ({ author, commitCount }));

  // Activity score
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
  const recentCommits = commits.filter(
    (c) => new Date(c.date).getTime() > thirtyDaysAgo
  ).length;
  const uniqueContributors = contributorCommits.size;

  const maxCommits = 100;
  const maxPRs = 20;
  const maxContributors = 15;

  const commitScore = Math.min(recentCommits / maxCommits, 1) * 40;
  const prScore = Math.min(repoData.openPRsCount / maxPRs, 1) * 30;
  const contributorScore = Math.min(uniqueContributors / maxContributors, 1) * 30;
  const activityScore = Math.round(commitScore + prScore + contributorScore);

  // Oldest open PR age
  let oldestOpenDays = 0;
  if (openPRs.length > 0) {
    const oldest = openPRs.reduce((a, b) =>
      new Date(a.createdAt) < new Date(b.createdAt) ? a : b
    );
    oldestOpenDays = Math.floor(
      (now - new Date(oldest.createdAt).getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  return {
    repo: `${owner}/${repo}`,
    activityScore,
    topContributors,
    highChurnFiles,
    openPRsSummary: {
      total: repoData.openPRsCount,
      oldestOpenDays,
    },
  };
}
