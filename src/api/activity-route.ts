import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { processCommit, processSessionCommand } from '../activity/activity-manager';
import { GitCommit, SessionEvent, SessionCommand } from '../activity/activity-models';

export const activityRouter = Router();

let onCommitProcessed: (() => void) | null = null;

export function setCommitProcessedCallback(
    callback: () => void
): void {
    onCommitProcessed = callback;
}

/**
 * Validates the activity API token.
 * @param {string | undefined} authorization - Authorization header.
 * @returns {boolean} Whether the request is authorized.
 */
function isAuthorized(authorization: string | undefined): boolean {
    const token = process.env.ACTIVITY_API_TOKEN;

    if (!token || !authorization) {
        return false;
    }

    const expected = Buffer.from(`Bearer ${token}`);
    const received = Buffer.from(authorization);

    return expected.length === received.length
        && timingSafeEqual(expected, received);
}

function isRepositoryValid(repository: string): boolean {
    return /^devcontain\/[a-zA-Z0-9._-]+$/.test(repository);
}

function isCommitHashValid(hash: string): boolean {
    return /^[a-f0-9]{40}$/.test(hash);
}

function isCommitMessageValid(message: string): boolean {
    return message.trim().length > 0;
}

function isTimestampValid(timestamp: string): boolean {
    return Number.isFinite(Date.parse(timestamp));
}

function isSessionCommandValid(command?: SessionCommand): boolean {
    return command === undefined ||
        ['start', 'end', 'pause start', 'pause end', 'delete'].includes(command);
}

function isCommitDataValid(
    commit: GitCommit & { command?: SessionCommand }
): boolean {
    return !!commit &&
        typeof commit.repository === 'string' &&
        typeof commit.hash === 'string' &&
        typeof commit.message === 'string' &&
        typeof commit.committedAt === 'string' &&
        isRepositoryValid(commit.repository) &&
        isCommitHashValid(commit.hash) &&
        isCommitMessageValid(commit.message) &&
        isSessionCommandValid(commit.command);
}

/**
 * Receives and processes an authenticated Git commit.
 */
activityRouter.post('/', (req, res) => {
    if (!isAuthorized(req.headers.authorization)) {
        res.status(401).json({
            error: 'Unauthorized'
        });
        return;
    }

    const commit: GitCommit & { command?: SessionCommand } = req.body;

    if (!isCommitDataValid(commit)) {
        res.status(400).json({
            error: 'Invalid commit data'
        });
        return;
    }

    if (!isTimestampValid(commit.committedAt)) {
        res.status(400).json({
            processed: false,
            status: 'invalid_timestamp'
        });
        return;
    }

    const result = commit.command !== undefined
        ? { processed: processSessionCommand(commit as SessionEvent) }
        : processCommit(commit);

    res.status(200).json(result);

    if (result.processed) {
        onCommitProcessed?.();
    }
});