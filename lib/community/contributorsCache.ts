export type Contributor = {
  login: string;
  mergedPullRequests: number;
  issuesResolved: number;
};

export type ContributorData = {
  contributors: Contributor[];
};

let contributorsPromise: Promise<ContributorData> | null = null;

export function loadContributors(): Promise<ContributorData> {
  if (!contributorsPromise) {
    contributorsPromise = fetch("/contributors.json").then((response) => {
      if (!response.ok) {
        throw new Error(`Failed to load contributors.json: ${response.status}`);
      }
      return response.json() as Promise<ContributorData>;
    });
    contributorsPromise.catch(() => {
      contributorsPromise = null;
    });
  }
  return contributorsPromise;
}
