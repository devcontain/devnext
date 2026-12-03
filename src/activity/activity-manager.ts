import { database } from '../database/database';
import { SessionStatus, GitCommit, SessionEvent } from './activity-models';

/**
 * Determines the current session status.
 * @returns {SessionStatus} The current activity state.
 */
export function getSessionStatus(): SessionStatus {
    const session = database.prepare(`
        SELECT id FROM sessions
        WHERE ended_at IS NULL
    `).get();

    if (!session) {
        return 'inactive';
    }

    const pause = database.prepare(`
        SELECT id FROM pauses
        WHERE session_id = ?
        AND ended_at IS NULL
    `).get(session.id);

    return pause ? 'paused' : 'active';
}

/**
 * Starts a new development session.
 * @param {GitCommit} commit - The session start commit.
 * @returns {boolean} Whether the session was started.
 */
export function startSession(commit: GitCommit): boolean {
    if (getSessionStatus() !== 'inactive') {
        return false;
    }

    try {
        database.prepare(`
            INSERT INTO projects (name, repository)
            VALUES (?, ?)
            ON CONFLICT(repository) DO NOTHING
        `).run(commit.repository.split('/').pop()!, commit.repository);

        database.prepare(`
            INSERT INTO sessions (project_id, started_at, start_commit)
            VALUES (
                (SELECT id FROM projects WHERE repository = ?),
                ?, ?
            )
        `).run(commit.repository, commit.committedAt, commit.hash);

        return true;
    } catch (error) {
        throw error;
    }
}

/**
 * Ends the current development session.
 * @param {GitCommit} commit - The session end commit.
 * @returns {boolean} Whether the session was ended.
 */
export function endSession(commit: GitCommit): boolean {
    const session = database.prepare(`
        SELECT sessions.id FROM sessions
        JOIN projects ON projects.id = sessions.project_id
        WHERE sessions.ended_at IS NULL
        AND projects.repository = ?
    `).get(commit.repository);

    if (!session) {
        return false;
    }

    try {
        database.prepare(`
            UPDATE pauses
            SET ended_at = ?
            WHERE session_id = ?
            AND ended_at IS NULL
        `).run(commit.committedAt, session.id);

        database.prepare(`
            UPDATE sessions
            SET ended_at = ?, end_commit = ?
            WHERE id = ?
        `).run(commit.committedAt, commit.hash, session.id);

        return true;
    } catch (error) {
        throw error;
    }
}

/**
 * Starts a pause within the current session.
 * @param {GitCommit} commit - The pause start commit.
 * @returns {boolean} Whether the pause was started.
 */
export function startPause(commit: GitCommit): boolean {
    const result = database.prepare(`
        INSERT INTO pauses (session_id, started_at)
        SELECT sessions.id, ?
        FROM sessions
        JOIN projects ON projects.id = sessions.project_id
        WHERE sessions.ended_at IS NULL
        AND projects.repository = ?
        AND NOT EXISTS (
            SELECT 1 FROM pauses
            WHERE pauses.session_id = sessions.id
            AND pauses.ended_at IS NULL
        )
    `).run(commit.committedAt, commit.repository);

    return result.changes > 0;
}

/**
 * Ends the current session pause.
 * @param {GitCommit} commit - The pause end commit.
 * @returns {boolean} Whether the pause was ended.
 */
export function endPause(commit: GitCommit): boolean {
    const result = database.prepare(`
        UPDATE pauses
        SET ended_at = ?
        WHERE ended_at IS NULL
        AND session_id IN (
            SELECT sessions.id FROM sessions
            JOIN projects ON projects.id = sessions.project_id
            WHERE sessions.ended_at IS NULL
            AND projects.repository = ?
        )
    `).run(commit.committedAt, commit.repository);

    return result.changes > 0;
}

/**
 * Records a Git commit within the current session.
 * @param {GitCommit} commit - The commit to record.
 * @returns {boolean} Whether the commit was recorded.
 */
export function recordCommit(commit: GitCommit): boolean {
    const result = database.prepare(`
        INSERT INTO commits (
            session_id,
            commit_hash,
            message,
            committed_at
        )
        SELECT sessions.id, ?, ?, ?
        FROM sessions
        JOIN projects ON projects.id = sessions.project_id
        WHERE sessions.ended_at IS NULL
        AND projects.repository = ?
        ON CONFLICT(commit_hash) DO NOTHING
    `).run(
        commit.hash,
        commit.message,
        commit.committedAt,
        commit.repository
    );

    return result.changes > 0;
}

/**
 * Validates the timestamp of an incoming commit.
 * @param {GitCommit} commit - The incoming commit.
 * @returns {boolean} Whether the timestamp is valid.
 */
function isTimestampValid(commit: GitCommit): boolean {
    const timestamp = Date.parse(commit.committedAt);

    if (!Number.isFinite(timestamp)) {
        return false;
    }

    const latestCommit = database.prepare(`
        SELECT commits.committed_at
        FROM commits
        JOIN sessions ON sessions.id = commits.session_id
        JOIN projects ON projects.id = sessions.project_id
        WHERE projects.repository = ?
        ORDER BY commits.id DESC
        LIMIT 1
    `).get(commit.repository);

    if (!latestCommit) {
        return true;
    }

    return timestamp >= Date.parse(String(latestCommit.committed_at));
}

/**
 * Processes an incoming Git commit within a transaction.
 * @param {GitCommit} commit - The incoming commit.
 * @returns {boolean} Whether the commit was processed.
 */
export function processCommit(commit: GitCommit): boolean {
    database.exec('BEGIN IMMEDIATE');

    try {
        const existingCommit = database.prepare(`
            SELECT id FROM commits
            WHERE commit_hash = ?
        `).get(commit.hash);

        let processed = false;

        if (!existingCommit && isTimestampValid(commit)) {
            processed = recordCommit(commit);
        }

        database.exec(processed ? 'COMMIT' : 'ROLLBACK');

        return processed;
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}

export function processSessionCommand(event: SessionEvent): boolean {
    const timestamp = Date.parse(event.committedAt);

    if (
        !Number.isFinite(timestamp) ||
        Math.abs(Date.now() - timestamp) > 60_000
    ) {
        return false;
    }

    database.exec('BEGIN IMMEDIATE');

    try {
        const latestEvent = database.prepare(`
            SELECT timestamp FROM (
                SELECT started_at AS timestamp FROM sessions
                UNION ALL
                SELECT ended_at FROM sessions
                UNION ALL
                SELECT started_at FROM pauses
                UNION ALL
                SELECT ended_at FROM pauses
            )
            WHERE timestamp IS NOT NULL
            ORDER BY julianday(timestamp) DESC
            LIMIT 1
        `).get();

        if (
            latestEvent &&
            timestamp <= Date.parse(String(latestEvent.timestamp))
        ) {
            database.exec('ROLLBACK');
            return false;
        }

        let processed = false;

        switch (event.command) {
            case 'start':
                processed = startSession(event);
                break;

            case 'end':
                processed = endSession(event);
                break;

            case 'pause start':
                processed = startPause(event);
                break;

            case 'pause end':
                processed = endPause(event);
                break;
        }

        database.exec(processed ? 'COMMIT' : 'ROLLBACK');

        return processed;
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}