import { DatabaseSync } from 'node:sqlite';

// ============================================================
// Interfaces
// ============================================================

export interface StatisticCounter {
    week: number;
    total: number;
}

export interface SessionStatistics {
    status: 'active' | 'paused' | 'inactive';
    project: string | null;
    startedAt: string | null;
    durationSeconds: number;
}

export interface DevNextStatistics {
    generatedAt: string;
    session: SessionStatistics;
    commits: StatisticCounter;
    sessions: StatisticCounter;
    hours: StatisticCounter;
    latestSessionSeconds: number;
    latestSessionEndedAt: string | null;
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

interface CommitRow {
    committed_at: string;
}

// ============================================================
// Time calculations
// ============================================================

function getDurationSeconds(
    startedAt: string,
    endedAt: string
): number {
    return Math.max(
        0,
        Math.floor(
            (Date.parse(endedAt) - Date.parse(startedAt)) / 1000
        )
    );
}

function getWeekStart(now: Date): Date {
    const start = new Date(now);
    const day = start.getDay();
    const offset = (day + 6) % 7;

    start.setDate(start.getDate() - offset);
    start.setHours(0, 0, 0, 0);

    return start;
}

function isWithinWeek(
    timestamp: string,
    weekStart: Date,
    now: Date
): boolean {
    const time = Date.parse(timestamp);

    return time >= weekStart.getTime()
        && time <= now.getTime();
}

// ============================================================
// Database queries
// ============================================================

function getSessions(db: DatabaseSync): SessionRow[] {
    return db.prepare(`
        SELECT
            sessions.id,
            projects.name AS project,
            sessions.started_at,
            sessions.ended_at
        FROM sessions
        INNER JOIN projects
            ON projects.id = sessions.project_id
        ORDER BY sessions.id DESC
    `).all() as unknown as SessionRow[];
}

function getPauses(db: DatabaseSync): PauseRow[] {
    return db.prepare(`
        SELECT
            id,
            session_id,
            started_at,
            ended_at
        FROM pauses
    `).all() as unknown as PauseRow[];
}

function getCommits(db: DatabaseSync): CommitRow[] {
    return db.prepare(`
        SELECT committed_at
        FROM commits
    `).all() as unknown as CommitRow[];
}

// ============================================================
// Session duration
// ============================================================

export function getNetSessionSeconds(
    session: SessionRow,
    pauses: PauseRow[],
    now: Date,
    rangeStart?: Date
): number {
    const sessionStart = Date.parse(session.started_at);

    const sessionEnd = Math.min(
        Date.parse(session.ended_at ?? now.toISOString()),
        now.getTime()
    );

    const start = Math.max(
        sessionStart,
        rangeStart?.getTime() ?? sessionStart
    );

    const end = sessionEnd;

    if (end <= start) {
        return 0;
    }

    const grossSeconds = getDurationSeconds(
        new Date(start).toISOString(),
        new Date(end).toISOString()
    );

    const pauseSeconds = pauses
        .filter(pause => pause.session_id === session.id)
        .reduce((total, pause) => {
            const pauseStart = Math.max(
                Date.parse(pause.started_at),
                start
            );

            const pauseEnd = Math.min(
                Date.parse(pause.ended_at ?? now.toISOString()),
                end
            );

            if (pauseEnd <= pauseStart) {
                return total;
            }

            return total + getDurationSeconds(
                new Date(pauseStart).toISOString(),
                new Date(pauseEnd).toISOString()
            );
        }, 0);

    return Math.max(0, grossSeconds - pauseSeconds);
}

// ============================================================
// Commit statistics
// ============================================================

function getCommitStatistics(
    commits: CommitRow[],
    weekStart: Date,
    now: Date
): StatisticCounter {
    return {
        week: commits.filter(commit =>
            isWithinWeek(commit.committed_at, weekStart, now)
        ).length,

        total: commits.length
    };
}

// ============================================================
// Session statistics
// ============================================================

function getSessionStatistics(
    sessions: SessionRow[],
    weekStart: Date,
    now: Date
): StatisticCounter {
    return {
        week: sessions.filter(session =>
            isWithinWeek(session.started_at, weekStart, now)
        ).length,

        total: sessions.length
    };
}

// ============================================================
// Working hours
// ============================================================

function getWorkingHours(
    sessions: SessionRow[],
    pauses: PauseRow[],
    weekStart: Date,
    now: Date
): StatisticCounter {
    const totalSeconds = sessions.reduce(
        (total, session) =>
            total + getNetSessionSeconds(session, pauses, now),
        0
    );

    const weekSeconds = sessions.reduce(
        (total, session) =>
            total + getNetSessionSeconds(
                session,
                pauses,
                now,
                weekStart
            ),
        0
    );

    return {
        week: weekSeconds / 3600,
        total: totalSeconds / 3600
    };
}

// ============================================================
// Current session
// ============================================================

function getCurrentSession(
    sessions: SessionRow[],
    pauses: PauseRow[],
    now: Date
): SessionStatistics {
    const activeSession = sessions.find(
        session => session.ended_at === null
    );

    if (!activeSession) {
        return {
            status: 'inactive',
            project: null,
            startedAt: null,
            durationSeconds: 0
        };
    }

    const isPaused = pauses.some(pause =>
        pause.session_id === activeSession.id
        && pause.ended_at === null
    );

    return {
        status: isPaused ? 'paused' : 'active',
        project: activeSession.project,
        startedAt: activeSession.started_at,
        durationSeconds: getNetSessionSeconds(
            activeSession,
            pauses,
            now
        )
    };
}

// ============================================================
// Latest completed session
// ============================================================

function getLatestSessionSeconds(
    sessions: SessionRow[],
    pauses: PauseRow[],
    now: Date
): number {
    const latestSession = sessions
        .filter(session => session.ended_at !== null)
        .sort((a, b) =>
            Date.parse(b.ended_at!) - Date.parse(a.ended_at!)
        )[0];

    if (!latestSession) {
        return 0;
    }

    return getNetSessionSeconds(
        latestSession,
        pauses,
        now
    );
}

function getLatestSessionEndedAt(
    sessions: SessionRow[]
): string | null {
    return sessions
        .filter(session => session.ended_at !== null)
        .sort((a, b) =>
            Date.parse(b.ended_at!) - Date.parse(a.ended_at!)
        )[0]?.ended_at ?? null;
}

// ============================================================
// Public statistics function
// ============================================================

export function getStatistics(
    db: DatabaseSync,
    now: Date = new Date()
): DevNextStatistics {
    const weekStart = getWeekStart(now);

    const sessions = getSessions(db);
    const pauses = getPauses(db);
    const commits = getCommits(db);

    return {
        generatedAt: now.toISOString(),

        session: getCurrentSession(
            sessions,
            pauses,
            now
        ),

        commits: getCommitStatistics(
            commits,
            weekStart,
            now
        ),

        sessions: getSessionStatistics(
            sessions,
            weekStart,
            now
        ),

        hours: getWorkingHours(
            sessions,
            pauses,
            weekStart,
            now
        ),

        latestSessionSeconds: getLatestSessionSeconds(
            sessions,
            pauses,
            now
        ),

        latestSessionEndedAt: getLatestSessionEndedAt(
            sessions
        )
    };
}