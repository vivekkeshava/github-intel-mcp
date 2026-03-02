import { getOpenPRs } from "../github/client.js";
import type { PRData } from "../types.js";

export const findBottlenecksSchema = {
  name: "find_bottlenecks",
  description:
    "Identifies workflow bottlenecks in a repo: stale PRs, review overload on specific engineers, and PRs waiting longest for attention.",
  inputSchema: {
    type: "object",
    properties: {
      owner: { type: "string" },
      repo: { type: "string" },
      stale_days_threshold: {
        type: "number",
        description:
          "PRs open longer than this many days are considered stale. Default: 3",
        default: 3,
      },
    },
    required: ["owner", "repo"],
  },
};

export async function findBottlenecks(
  owner: string,
  repo: string,
  staleDaysThreshold = 3
): Promise<object> {
  const openPRs = await getOpenPRs(owner, repo);
  const now = Date.now();
  const staleMs = staleDaysThreshold * 24 * 60 * 60 * 1000;
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;

  // Stale PRs: open longer than threshold AND no update in last 48h
  const stalePRs = openPRs
    .filter((pr) => {
      const age = now - new Date(pr.createdAt).getTime();
      const sinceUpdate = now - new Date(pr.updatedAt).getTime();
      return age > staleMs && sinceUpdate > fortyEightHoursMs;
    })
    .map((pr) => ({
      number: pr.number,
      title: pr.title,
      author: pr.author,
      openDays: Math.floor(
        (now - new Date(pr.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      ),
    }));

  // Review load map
  const reviewLoadMap = new Map<string, number>();
  for (const pr of openPRs) {
    for (const reviewer of pr.reviewers) {
      reviewLoadMap.set(reviewer, (reviewLoadMap.get(reviewer) ?? 0) + 1);
    }
  }
  const overloadedReviewers = [...reviewLoadMap.entries()]
    .filter(([, count]) => count > 3)
    .sort((a, b) => b[1] - a[1])
    .map(([reviewer, assignedPRs]) => ({ reviewer, assignedPRs }));

  // Longest waiting: top 5 oldest open PRs
  const longestWaiting = [...openPRs]
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
    .slice(0, 5)
    .map((pr: PRData) => ({
      number: pr.number,
      title: pr.title,
      author: pr.author,
      openDays: Math.floor(
        (now - new Date(pr.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      ),
    }));

  // Authors with > 2 open PRs
  const authorPRCount = new Map<string, number>();
  for (const pr of openPRs) {
    authorPRCount.set(pr.author, (authorPRCount.get(pr.author) ?? 0) + 1);
  }
  const authorsBlocked = [...authorPRCount.entries()]
    .filter(([, count]) => count > 2)
    .sort((a, b) => b[1] - a[1])
    .map(([author, openPRCount]) => ({ author, openPRCount }));

  const oldestDays =
    longestWaiting.length > 0 ? longestWaiting[0].openDays : 0;

  const summaryParts: string[] = [];
  if (stalePRs.length > 0)
    summaryParts.push(`${stalePRs.length} stale PR${stalePRs.length > 1 ? "s" : ""}`);
  if (overloadedReviewers.length > 0)
    summaryParts.push(
      `${overloadedReviewers.length} reviewer${overloadedReviewers.length > 1 ? "s" : ""} overloaded`
    );
  if (oldestDays > 0)
    summaryParts.push(`oldest PR is ${oldestDays} day${oldestDays > 1 ? "s" : ""} old`);

  const summary =
    summaryParts.length > 0
      ? summaryParts.join(", ")
      : "No significant bottlenecks detected.";

  return {
    summary,
    stalePRs,
    overloadedReviewers,
    longestWaiting,
    authorsBlocked,
  };
}
