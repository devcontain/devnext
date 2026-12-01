import { DatabaseSync } from 'node:sqlite';

export interface GitLogEntry {
    hash: string;
    message: string;
    project: string;
    committedAt: string;
    type: 'session' | 'commit';
}

export interface ContributionDay {
    date: string;
    count: number;
    level: number;
}

export interface ActivityHistory {
    latestProject: string | null;
    latestCommitAt: string | null;
    gitLog: GitLogEntry[];
    contributions: ContributionDay[];
}

interface CommitRow {
    commit_hash: string;
    message: string;
    project: string;
    committed_at: string;
}

const sessionCommands = [
    'start',
    'pause start',
    'pause end',
    'end'
];

// ============================================================
// Database queries
// ============================================================

function getCommitRows(db: DatabaseSync): CommitRow[] {
    return db.prepare(`
        SELECT
            commits.commit_hash,
            commits.message,
            commits.committed_at,
            projects.name AS project
        FROM commits
        INNER JOIN sessions
            ON sessions.id = commits.session_id
        INNER JOIN projects
            ON projects.id = sessions.project_id
        ORDER BY commits.id DESC
    `).all() as unknown as CommitRow[];
}

// ============================================================
// Git Log
// ============================================================

function getGitLog(
    commits: CommitRow[],
    limit: number = 50
): GitLogEntry[] {
    return commits.slice(0, limit).map(commit => ({
        hash: commit.commit_hash,
        message: commit.message,
        project: commit.project,
        committedAt: commit.committed_at,
        type: sessionCommands.includes(commit.message.trim())
            ? 'session'
            : 'commit'
    }));
}

// ============================================================
// Date formatting
// ============================================================

function getLocalDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

// ============================================================
// Contribution levels
// ============================================================

function getContributionLevel(count: number): number {
    if (count === 0) return 0;
    if (count <= 2) return 1;
    if (count <= 5) return 2;
    if (count <= 10) return 3;

    return 4;
}

// ============================================================
// Contribution Heatmap
// ============================================================

function getContributions(
    commits: CommitRow[],
    now: Date
): ContributionDay[] {
    const year = now.getFullYear();
    const counts = new Map<string, number>();
    const contributions: ContributionDay[] = [];

    for (const commit of commits) {
        const date = new Date(commit.committed_at);

        if (date.getFullYear() !== year) {
            continue;
        }

        const key = getLocalDate(date);

        counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const currentDay = new Date(year, 0, 1);

    while (currentDay.getFullYear() === year) {
        const date = getLocalDate(currentDay);
        const count = counts.get(date) ?? 0;

        contributions.push({
            date,
            count,
            level: getContributionLevel(count)
        });

        currentDay.setDate(currentDay.getDate() + 1);
    }

    return contributions;
}

// ============================================================
// Public activity history function
// ============================================================

export function getActivityHistory(
    db: DatabaseSync,
    now: Date = new Date()
): ActivityHistory {
    const commits = getCommitRows(db);

    commits.sort((a, b) =>
        Date.parse(b.committed_at) - Date.parse(a.committed_at)
    );

    return {
        latestProject: commits[0]?.project ?? null,
        latestCommitAt: commits[0]?.committed_at ?? null,
        gitLog: getGitLog(commits),
        contributions: getContributions(commits, now)
    };
}