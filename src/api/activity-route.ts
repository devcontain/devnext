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

    if (
        !commit ||
        typeof commit.repository !== 'string' ||
        typeof commit.hash !== 'string' ||
        typeof commit.message !== 'string' ||
        typeof commit.committedAt !== 'string' ||
        !/^devcontain\/[a-zA-Z0-9._-]+$/.test(commit.repository) ||
        !/^[a-f0-9]{40}$/.test(commit.hash) ||
        !commit.message.trim() ||
        !Number.isFinite(Date.parse(commit.committedAt)) ||
        (
            commit.command !== undefined &&
            !['start', 'end', 'pause start', 'pause end', 'delete'].includes(commit.command)
        )
    ) {
        res.status(400).json({
            error: 'Invalid commit data'
        });
        return;
    }

    const processed = commit.command !== undefined
        ? processSessionCommand(commit as SessionEvent)
        : processCommit(commit);

    res.status(200).json({
        processed
    });

    if (processed) {
        onCommitProcessed?.();
    }
});