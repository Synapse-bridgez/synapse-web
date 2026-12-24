import { useEffect, useState } from 'react';
import {
  getCachedContributors,
  loadContributors,
  type Contributor,
} from '@/lib/community/contributorsCache';

export type { Contributor };

export default function DripsWidget() {
  const [contributors, setContributors] = useState<Contributor[]>(getCachedContributors() ?? []);
  const [loading, setLoading] = useState(!getCachedContributors());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    loadContributors()
      .then((data) => {
        if (!active) return;
        setContributors(data);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        setError('Unable to load contributors.');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="drips-widget">Loading contributors…</div>;
  }

  if (error) {
    return <div className="drips-widget">{error}</div>;
  }

  return (
    <div className="drips-widget">
      <h2>Contributors</h2>
      <ul>
        {contributors.map((contributor) => (
          <li key={contributor.login}>
            <img src={contributor.avatar_url} alt={contributor.login} width={24} height={24} />
            <span>{contributor.login}</span>
            <span>{contributor.contributions}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
