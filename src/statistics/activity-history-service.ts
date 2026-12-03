import { DatabaseSync } from 'node:sqlite';
import { getNetSessionSeconds } from './statistics-service';

export interface GitLogEntry {
    hash: string;
    message: string;
    project: string;
    committedAt: string;
    type: 'session' | 'commit';
}

export interface ContributionDay {
    date: string;
    developmentSeconds: number;
    sessions: number;
    count: number;
    projects: string[];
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

interface SessionRow {
    id: number;
    project: string;
    started_at: string;
    ended_at: string | null;
}

interface PauseRow {
    id: number;
    session_id: number;
    started_at: string;
    ended_at: string | null;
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

function getSessionRows(db: DatabaseSync): SessionRow[] {
    return db.prepare(`
        SELECT
            sessions.id,
            projects.name AS project,
            sessions.started_at,
            sessions.ended_at
        FROM sessions
        INNER JOIN projects
            ON projects.id = sessions.project_id
    `).all() as unknown as SessionRow[];
}

function getPauseRows(db: DatabaseSync): PauseRow[] {
    return db.prepare(`
        SELECT
            id,
            session_id,
            started_at,
            ended_at
        FROM pauses
    `).all() as unknown as PauseRow[];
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

function getContributionLevel(seconds: number): number {
    if (seconds === 0) return 0;
    if (seconds < 3600) return 1;
    if (seconds < 10800) return 2;
    if (seconds < 21600) return 3;

    return 4;
}

// ============================================================
// Contribution Heatmap
// ============================================================

function getContributions(
    commits: CommitRow[],
    sessions: SessionRow[],
    pauses: PauseRow[],
    now: Date
): ContributionDay[] {
    const contributions: ContributionDay[] = [];

    const currentDay = new Date(now);
    currentDay.setHours(0, 0, 0, 0);
    currentDay.setDate(currentDay.getDate() - 364);

    while (currentDay.getTime() <= now.getTime()) {

        const dayStart = new Date(currentDay);

        const dayEnd = new Date(currentDay);
        dayEnd.setDate(dayEnd.getDate() + 1);

        const effectiveEnd = new Date(
            Math.min(dayEnd.getTime(), now.getTime())
        );

        const projects = new Set<string>();

        let developmentSeconds = 0;
        let sessionCount = 0;
        let commitCount = 0;

        if (effectiveEnd.getTime() >= dayStart.getTime()) {

            for (const session of sessions) {

                const startedAt = Date.parse(
                    session.started_at
                );

                const seconds = getNetSessionSeconds(
                    session,
                    pauses,
                    effectiveEnd,
                    dayStart
                );

                const startedToday =
                    startedAt >= dayStart.getTime() &&
                    startedAt < dayEnd.getTime() &&
                    startedAt <= now.getTime();

                developmentSeconds += seconds;

                if (startedToday) {
                    sessionCount++;
                }

                if (seconds > 0 || startedToday) {
                    projects.add(session.project);
                }
            }

            for (const commit of commits) {

                const committedAt = Date.parse(
                    commit.committed_at
                );

                if (
                    committedAt >= dayStart.getTime() &&
                    committedAt < dayEnd.getTime() &&
                    committedAt <= now.getTime()
                ) {
                    commitCount++;
                    projects.add(commit.project);
                }
            }
        }

        contributions.push({
            date: getLocalDate(currentDay),
            developmentSeconds,
            sessions: sessionCount,
            count: commitCount,
            projects: [...projects].sort(),
            level: getContributionLevel(
                developmentSeconds
            )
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
    const sessions = getSessionRows(db);
    const pauses = getPauseRows(db);

    commits.sort((a, b) =>
        Date.parse(b.committed_at) -
        Date.parse(a.committed_at)
    );

    return {
        latestProject: commits[0]?.project ?? null,
        latestCommitAt: commits[0]?.committed_at ?? null,

        gitLog: getGitLog(commits),

        contributions: getContributions(
            commits,
            sessions,
            pauses,
            now
        )
    };
}