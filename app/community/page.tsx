import { useEffect, useState } from "react";
import { DripsWidget } from "@/components/community/DripsWidget";

type Contributor = {
  login: string;
  mergedPullRequests: number;
  issuesResolved: number;
};

type ContributorData = {
  contributors: Contributor[];
};

let contributorsPromise: Promise<ContributorData> | null = null;

function loadContributors(): Promise<ContributorData> {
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

export default function CommunityPage() {
  const [contributorData, setContributorData] = useState<ContributorData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    loadContributors()
      .then((data) => {
        if (!cancelled) {
          setContributorData(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load contributors.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "3rem 1.5rem" }}>
      <h1>Community</h1>
      <p>Recognition is scoped to merged pull requests carrying the configured Drips Wave label.</p>
      {error && <p role="alert">{error}</p>}
      {contributorData && (
        <>
          <ol>
            {contributorData.contributors.map((contributor) => (
              <li key={contributor.login}>
                <a href={`https://github.com/${contributor.login}`}>{contributor.login}</a>{" — "}
                {contributor.mergedPullRequests} merged PRs, {contributor.issuesResolved} issues resolved
              </li>
            ))}
          </ol>
          {contributorData.contributors.length === 0 && <p>No qualifying contributions recorded yet.</p>}
        </>
      )}
      <DripsWidget />
    </main>
  );
}