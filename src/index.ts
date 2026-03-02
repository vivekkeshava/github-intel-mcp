import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { analyzeRepoSchema, analyzeRepo } from "./tools/analyzeRepo.js";
import { riskScorePRSchema, riskScorePR } from "./tools/riskScorePR.js";
import { findBottlenecksSchema, findBottlenecks } from "./tools/findBottlenecks.js";

const server = new Server(
  { name: "github-intel", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [analyzeRepoSchema, riskScorePRSchema, findBottlenecksSchema],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === "analyze_repo") {
      const { owner, repo } = args as { owner: string; repo: string };
      const result = await analyzeRepo(owner, repo);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }

    if (name === "risk_score_pr") {
      const { owner, repo, pr_number } = args as {
        owner: string;
        repo: string;
        pr_number: number;
      };
      const result = await riskScorePR(owner, repo, pr_number);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }

    if (name === "find_bottlenecks") {
      const { owner, repo, stale_days_threshold } = args as {
        owner: string;
        repo: string;
        stale_days_threshold?: number;
      };
      const result = await findBottlenecks(owner, repo, stale_days_threshold);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }

    return {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
