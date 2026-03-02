export interface ContributorData {
  login: string;
  contributions: number;
}

export interface RepoData {
  fullName: string;
  description: string;
  stars: number;
  openPRsCount: number;
  contributors: ContributorData[];
  defaultBranch: string;
}

export interface FileChangeData {
  filename: string;
  changes: number;
  additions: number;
  deletions: number;
}

export interface CommitData {
  sha: string;
  author: string;
  date: string;
  filesChanged: string[];
  message: string;
}

export interface ReviewData {
  reviewer: string;
  state: string;
  submittedAt: string;
}

export interface PRData {
  number: number;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  filesChanged: FileChangeData[];
  reviewers: string[];
  reviewCount: number;
  additions: number;
  deletions: number;
  state: string;
}
