export type SessionStatus = 'inactive' | 'active' | 'paused';

export type SessionCommand = 'start' | 'end' | 'pause start' | 'pause end' | 'delete';

export interface GitCommit {
    repository: string;
    hash: string;
    message: string;
    committedAt: string;
}

export interface SessionEvent extends GitCommit {
    command: SessionCommand;
}

export type CommitStatus =
    | 'recorded'
    | 'duplicate'
    | 'no_active_session'
    | 'invalid_timestamp';

export interface CommitResult {
    processed: boolean;
    status: CommitStatus;
}