const HEARTBEAT_INTERVAL_MS = 30_000;

type HeartbeatCallback = () => Promise<void>;

export class HeartbeatService {

    private timer: ReturnType<typeof setInterval> | null = null;
    private running = false;

    constructor(
        private readonly callback: HeartbeatCallback
    ) { }

    start(): void {
        if (this.timer !== null) {
            return;
        }

        void this.sendHeartbeat();

        this.timer = setInterval(() => {
            void this.sendHeartbeat();
        }, HEARTBEAT_INTERVAL_MS);

        console.log('DevNext: Heartbeat service started.');
    }

    stop(): void {
        if (this.timer === null) {
            return;
        }

        clearInterval(this.timer);
        this.timer = null;

        console.log('DevNext: Heartbeat service stopped.');
    }

    private async sendHeartbeat(): Promise<void> {
        if (this.running) {
            return;
        }

        this.running = true;

        try {
            await this.callback();
        } catch (error) {
            console.error('DevNext: Heartbeat failed.', error);
        } finally {
            this.running = false;
        }
    }
}