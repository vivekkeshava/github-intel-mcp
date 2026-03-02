import { getPR, getCommits } from "../github/client.js";

export const riskScorePRSchema = {
  name: "risk_score_pr",
  description:
    "Scores the risk level of a pull request (LOW/MEDIUM/HIGH/CRITICAL) based on size, file sensitivity, author history, and review coverage.",
  inputSchema: {
    type: "object",
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      pr_number: { type: "number", description: "PR number" },
    },
    required: ["owner", "repo", "pr_number"],
  },
};

const SENSITIVE_PATTERNS = [
  /auth/i,
  /config/i,
  /\.env/i,
  /secret/i,
  /password/i,
  /migration/i,
  /schema/i,
  /database/i,
  /db\//i,
  /security/i,
  /permission/i,
  /credential/i,
];

function isSensitiveFile(filename: string): boolean {
  return SENSITIVE_PATTERNS.some((p) => p.test(filename));
}

function isTestFile(filename: string): boolean {
  return /\.(test|spec)\.[a-z]+$|__tests__\//i.test(filename);
}

export async function riskScorePR(
  owner: string,
  repo: string,
  prNumber: number
): Promise<object> {
  const [pr, commits] = await Promise.all([
    getPR(owner, repo, prNumber),
    getCommits(owner, repo),
  ]);

  const factors: string[] = [];
  let score = 0;

  // Size: lines changed
  const totalLines = pr.additions + pr.deletions;
  if (totalLines > 500) {
    score += 25;
    factors.push(`${totalLines} lines changed (+25)`);
  } else if (totalLines > 200) {
    score += 15;
    factors.push(`${totalLines} lines changed (+15)`);
  }

  // File count
  const fileCount = pr.filesChanged.length;
  if (fileCount > 10) {
    score += 20;
    factors.push(`${fileCount} files changed (+20)`);
  } else if (fileCount > 5) {
    score += 10;
    factors.push(`${fileCount} files changed (+10)`);
  }

  // Sensitive files
  const sensitiveFiles = pr.filesChanged.filter((f) => isSensitiveFile(f.filename));
  if (sensitiveFiles.length > 0) {
    score += 20;
    factors.push(
      `Touches sensitive files: ${sensitiveFiles.slice(0, 3).map((f) => f.filename).join(", ")} (+20)`
    );
  }

  // Test-only changes
  const nonTestFiles = pr.filesChanged.filter((f) => !isTestFile(f.filename));
  if (nonTestFiles.length === 0 && pr.filesChanged.length > 0) {
    score -= 15;
    factors.push("Touches test files only (-15)");
  }

  // Review coverage
  if (pr.reviewers.length === 0 && pr.reviewCount === 0) {
    score += 20;
    factors.push("0 reviewers assigned (+20)");
  } else if (pr.reviewCount < 2) {
    score += 10;
    factors.push(`Only ${pr.reviewCount} review(s) (+10)`);
  }

  // PR staleness
  const now = Date.now();
  const lastUpdate = new Date(pr.updatedAt).getTime();
  const daysSinceUpdate = (now - lastUpdate) / (1000 * 60 * 60 * 24);
  const ageInDays = (now - new Date(pr.createdAt).getTime()) / (1000 * 60 * 60 * 24);
  if (ageInDays > 5 && daysSinceUpdate > 1) {
    score += 15;
    factors.push(`PR open ${Math.floor(ageInDays)} days with no recent activity (+15)`);
  }

  // Author experience
  const authorCommitCount = commits.filter((c) => c.author === pr.author).length;
  if (authorCommitCount < 10) {
    score += 10;
    factors.push(`Author has ${authorCommitCount} commits in this repo (+10)`);
  }

  score = Math.max(0, score);

  let riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  if (score <= 20) riskLevel = "LOW";
  else if (score <= 45) riskLevel = "MEDIUM";
  else if (score <= 70) riskLevel = "HIGH";
  else riskLevel = "CRITICAL";

  const recommendations: string[] = [];
  if (pr.reviewCount < 2) recommendations.push("Needs at least 2 reviewers before merge.");
  if (sensitiveFiles.length > 0) recommendations.push("High churn on sensitive files — extra scrutiny recommended.");
  if (totalLines > 500) recommendations.push("Consider splitting this PR into smaller changes.");
  if (ageInDays > 5) recommendations.push("PR has been open too long — resolve or close.");

  return {
    pr: prNumber,
    title: pr.title,
    riskScore: score,
    riskLevel,
    factors,
    recommendation:
      recommendations.length > 0
        ? recommendations.join(" ")
        : "This PR looks good to merge.",
  };
}
