import { DatabaseSync } from 'node:sqlite';
import { getStatistics } from '../statistics/statistics-service';
import { getActivityHistory } from '../statistics/activity-history-service';

const SYNC_TIMEOUT_MS = 10_000;

export class SyncService {

    private readonly url: string;
    private readonly token: string;

    private running = false;
    private pending = false;
    private stopping = false;

    constructor(
        private readonly database: DatabaseSync
    ) {
        this.url = process.env.ALL_INKL_SYNC_URL ?? '';
        this.token = process.env.ALL_INKL_SYNC_TOKEN ?? '';
    }

    isConfigured(): boolean {
        return this.url.startsWith('https://')
            && this.token.length > 0;
    }

    async sync(): Promise<void> {
        if (!this.isConfigured() || this.stopping) {
            return;
        }

        this.pending = true;

        if (this.running) {
            return;
        }

        this.running = true;

        try {
            while (this.pending) {
                this.pending = false;
                await this.sendSnapshot();
            }
        } finally {
            this.running = false;
        }
    }

    private async sendSnapshot(): Promise<void> {
        const now = new Date();

        const payload = {
            version: 1,
            heartbeatAt: now.toISOString(),

            statistics: getStatistics(
                this.database,
                now
            ),

            activityHistory: getActivityHistory(
                this.database,
                now
            )
        };

        const response = await fetch(this.url, {
            method: 'POST',

            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.token}`
            },

            body: JSON.stringify(payload),

            signal: AbortSignal.timeout(
                SYNC_TIMEOUT_MS
            ),

            redirect: 'error'
        });

        if (!response.ok) {
            throw new Error(
                `Sync failed: HTTP ${response.status}`
            );
        }

        await response.body?.cancel();
    }

    async shutdown(): Promise<void> {
        this.stopping = true;

        if (!this.isConfigured()) {
            return;
        }

        this.pending = false;

        while (this.running) {
            await new Promise<void>(resolve => {
                setTimeout(resolve, 100);
            });
        }

        await this.sendSnapshot();
    }
}