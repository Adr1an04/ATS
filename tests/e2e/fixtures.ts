export interface JobScenario {
  name: string;
  title: string;
  jobDescription: string;
  extraKeywords?: string;
  expectedKeywords: string[];
  minimumJobMatchScore?: number;
}

export const MADE_UP_JOBS = {
  frontendPlatform: {
    name: "frontend-platform",
    title: "Senior Full Stack Platform Engineer",
    jobDescription: `
About the role
We are hiring a Senior Full Stack Platform Engineer to ship internal web applications for engineering teams.

Requirements & qualifications
- Build React and Next.js frontends in TypeScript.
- Ship Node.js services and REST API endpoints that support internal tooling.
- Work with Tailwind, Docker, AWS, PostgreSQL, SQLite, and CI/CD pipelines.
- Partner with engineers to improve release quality and developer experience.
    `.trim(),
    expectedKeywords: [
      "react",
      "next.js",
      "typescript",
      "node.js",
      "rest api",
      "tailwind",
      "docker",
    ],
    minimumJobMatchScore: 60,
  },
  aiOps: {
    name: "ai-ops",
    title: "AI Infrastructure Engineer",
    jobDescription: `
About the role
We need an AI Infrastructure Engineer to build internal Python services for model workflows.

Requirements & qualifications
- Build Python and FastAPI services with Redis-backed caching.
- Own Docker-based deployment, AWS infrastructure, SQL data access, and CI/CD.
- Support machine learning pipelines, Git integrations, and internal observability tooling.
    `.trim(),
    extraKeywords: "mcp, datadog, plantuml",
    expectedKeywords: [
      "python",
      "fastapi",
      "redis",
      "docker",
      "mcp",
      "datadog",
      "plantuml",
    ],
    minimumJobMatchScore: 55,
  },
  roboticsResearch: {
    name: "robotics-research",
    title: "Humanoid Robotics Research Engineer",
    jobDescription: `
About the role
We are building a humanoid robotics stack for loco-manipulation research.

Requirements & qualifications
- Experience with humanoid robotics, whole-body control, and learning from demonstration.
- Work on sim-to-real transfer, robot hardware integration, proprioception, and ROS2 tooling.
- Build evaluation loops for loco-manipulation policies and robot learning experiments.
    `.trim(),
    expectedKeywords: [
      "humanoid robotics",
      "whole-body control",
      "learning from demonstration",
      "sim-to-real",
    ],
  },
} satisfies Record<string, JobScenario>;
