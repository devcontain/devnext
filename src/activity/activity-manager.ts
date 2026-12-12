import { database } from '../database/database';
import { SessionStatus, GitCommit, SessionEvent, CommitResult } from './activity-models';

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

export function deleteSession(repository: string): boolean {
    const session = database.prepare(`
        SELECT sessions.id
        FROM sessions
        JOIN projects ON projects.id = sessions.project_id
        WHERE projects.repository = ?
        AND sessions.ended_at IS NOT NULL
        ORDER BY julianday(sessions.ended_at) DESC, sessions.id DESC
        LIMIT 1
    `).get(repository);

    if (!session) {
        return false;
    }

    database.prepare(`
        DELETE FROM pauses
        WHERE session_id = ?
    `).run(session.id);

    database.prepare(`
        DELETE FROM commits
        WHERE session_id = ?
    `).run(session.id);

    const result = database.prepare(`
        DELETE FROM sessions
        WHERE id = ?
    `).run(session.id);

    return result.changes > 0;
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

function isCommitProcessed(hash: string): boolean {
    return !!database.prepare(`
        SELECT id FROM commits
        WHERE commit_hash = ?
    `).get(hash);
}

/**
 * Processes an incoming Git commit within a transaction.
 * @param {GitCommit} commit - The incoming commit.
 * @returns {CommitResult} The result of the commit processing.
 */
export function processCommit(commit: GitCommit): CommitResult {
    database.exec('BEGIN IMMEDIATE');

    try {
        if (isCommitProcessed(commit.hash)) {
            database.exec('ROLLBACK');

            return {
                processed: false,
                status: 'duplicate'
            };
        }

        if (!isTimestampValid(commit)) {
            database.exec('ROLLBACK');

            return {
                processed: false,
                status: 'invalid_timestamp'
            };
        }

        const processed = recordCommit(commit);

        database.exec(processed ? 'COMMIT' : 'ROLLBACK');

        return {
            processed,
            status: processed ? 'recorded' : 'no_active_session'
        };
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}


function isCommandTimestampValid(event: SessionEvent): boolean {
    const timestamp = Date.parse(event.committedAt);

    return Number.isFinite(timestamp)
        && Math.abs(Date.now() - timestamp) <= 60_000;
}

function isCommandProcessed(hash: string): boolean {
    return !!database.prepare(`
        SELECT hash FROM processed_commands
        WHERE hash = ?
    `).get(hash);
}

function isCommandChronological(event: SessionEvent): boolean {
    const latestEvent = database.prepare(`
        SELECT timestamp FROM (
            SELECT started_at AS timestamp FROM sessions
            UNION ALL
            SELECT ended_at FROM sessions
            UNION ALL
            SELECT started_at FROM pauses
            UNION ALL
            SELECT ended_at FROM pauses
            UNION ALL
            SELECT processed_at FROM processed_commands
        )
        WHERE timestamp IS NOT NULL
        ORDER BY julianday(timestamp) DESC
        LIMIT 1
    `).get();

    return !latestEvent ||
        Date.parse(event.committedAt) >
        Date.parse(String(latestEvent.timestamp));
}

function executeSessionCommand(event: SessionEvent): boolean {
    switch (event.command) {
        case 'start':
            return startSession(event);

        case 'end':
            return endSession(event);

        case 'pause start':
            return startPause(event);

        case 'pause end':
            return endPause(event);

        case 'delete':
            return deleteSession(event.repository);
    }
}

function recordProcessedCommand(event: SessionEvent): void {
    database.prepare(`
        INSERT INTO processed_commands (hash, processed_at)
        VALUES (?, ?)
    `).run(event.hash, event.committedAt);
}

export function processSessionCommand(event: SessionEvent): boolean {
    if (!isCommandTimestampValid(event)) {
        return false;
    }

    database.exec('BEGIN IMMEDIATE');

    try {
        if (
            isCommandProcessed(event.hash) ||
            !isCommandChronological(event)
        ) {
            database.exec('ROLLBACK');
            return false;
        }

        const processed = executeSessionCommand(event);

        if (processed) {
            recordProcessedCommand(event);
        }

        database.exec(processed ? 'COMMIT' : 'ROLLBACK');

        return processed;
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}